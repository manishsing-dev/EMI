package `in`.emiguard.portal

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Periodic background heartbeat & command-poll job using Android's built-in JobScheduler.
 * - Routes every command through central DevicePolicyEngine safety checks (no bypass).
 * - Verifies OS post-conditions before ACKing UNLOCK / RELEASE_DEVICE.
 * - Retries transient failures and records last sync status instead of swallowing errors.
 * - Uses per-execution Job handle so cancellation never permanently kills subsequent runs.
 */
class DeviceSyncJobService : JobService() {
    private var serviceScope: CoroutineScope? = null
    private val jobs = java.util.concurrent.ConcurrentHashMap<Int, Job>()
    private val syncLock = kotlinx.coroutines.sync.Mutex()

    override fun onStartJob(params: JobParameters?): Boolean {
        val prefs = getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val (loanId, token) = EmiguardDeviceAdminReceiver.enrolledAgreement(this) ?: return false
        val apiBase = prefs.getString("api_base_url", null)

        val scope = serviceScope ?: CoroutineScope(SupervisorJob() + Dispatchers.IO).also {
            serviceScope = it
        }
        val key = params?.jobId ?: return false
        val delivery = params.extras.getString("delivery")
        val job = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) {
            syncLock.lock()
            var needsReschedule = false
            var currentStep = "init"
            try {
                if (SecureDpcStore.from(this@DeviceSyncJobService).readEnrolledAgreement() != (loanId to token)) return@launch
                if (!apiBase.isNullOrBlank() && apiBase.trim().trimEnd('/') != BuildConfig.BACKEND_URL) {
                    throw IllegalArgumentException("ENV_MISMATCH")
                }
                val repo = PortalRepository(apiBase)
                var activeToken = token
                for (report in prefs.getStringSet("restoration_reports", emptySet()).orEmpty().toList()) {
                    runCatching {
                        repo.reportRestoration(loanId, activeToken, report.toLong())
                        val remaining = prefs.getStringSet("restoration_reports", emptySet()).orEmpty() - report
                        prefs.edit().putStringSet("restoration_reports", remaining).apply()
                    }.onFailure { needsReschedule = true }
                }
                val battery = batteryPercent(this@DeviceSyncJobService)
                val network = networkType(this@DeviceSyncJobService)
                val isOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)
                var appliedState = prefs.getString("applied_state", null)
                    ?: if (isOwner && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) "ACTIVE_UNRESTRICTED" else "SIMULATED_UNRESTRICTED"
                var stateChangedByCommand = false

                // Flush any deferred release ACK ONLY if OS truly cleared Device Owner!
                val deferredReleaseId = prefs.getString("pending_release_ack_cmd_id", null)
                if (!deferredReleaseId.isNullOrBlank() && !isOwner) {
                    currentStep = "ack_command"
                    repo.ackCommand(loanId, deferredReleaseId, "ACKED", null, activeToken)
                    retireManagement(this@DeviceSyncJobService)
                    return@launch
                }

                // Dead-man's switch: monotonic elapsed time prevents wall-clock rollback from unlocking.
                val lastVerified = prefs.getLong("last_verified_lock_at", 0L)
                val lastVerifiedElapsed = prefs.getLong("last_verified_lock_elapsed", 0L)
                val nowElapsed = android.os.SystemClock.elapsedRealtime()
                val leaseExpired = DevicePolicyEngine.isLockLeaseExpiredMonotonic(
                    lastVerifiedElapsedMs = lastVerifiedElapsed,
                    currentElapsedMs = nowElapsed,
                    lastVerifiedWallMs = lastVerified,
                    currentWallMs = System.currentTimeMillis(),
                )
                if (isOwner && leaseExpired) {
                    val unlockRes = DeviceControlManager.applyPlanVerified(
                        this@DeviceSyncJobService,
                        null,
                        DevicePolicyEngine.buildEnforcementPlan(
                            requestedTier = PolicyTier.UNRESTRICTED,
                            isDeviceOwner = true,
                            onHold = false,
                            balancePaise = 1L,
                            dpd = 0,
                            lockLeaseExpired = true,
                            realRestrictionsEnabled = EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
                        ),
                    )
                    if (unlockRes.ok) {
                        appliedState = unlockRes.verifiedState
                        prefs.edit()
                            .remove("last_verified_lock_at")
                            .remove("last_verified_lock_elapsed")
                            .putString("applied_state", appliedState)
                            .commit()
                    }
                }

                // Fetch live server state so background commands NEVER bypass 30/60 DPD, hold, or balance checks.
                currentStep = "borrower_status"
                val liveStatus = repo.borrowerStatusByToken(loanId, activeToken)
                var credentialKind = liveStatus.optString("credential_kind")
                var credentialExpiresAt = liveStatus.optString("credential_expires_at")

                // P0-02: Auto-promote single-use pairing_qr credentials (7-day) into renewable enrolled_device credentials (90-day).
                if (shouldExchangePairingToken(credentialKind)) {
                    currentStep = "exchange_credential"
                    try {
                        val exchanged = repo.exchangeEnrollmentToken(loanId, activeToken)
                        val promoted = exchanged.optString("device_credential").trim()
                        if (promoted.isNotEmpty()) {
                            SecureDpcStore.from(this@DeviceSyncJobService).saveEnrolledAgreement(loanId, promoted)
                            activeToken = promoted
                            credentialKind = exchanged.optString("credential_kind", "enrolled_device")
                            credentialExpiresAt = exchanged.optString("expires_at", credentialExpiresAt)
                        }
                    } catch (exchangeErr: Exception) {
                        if (exchangeErr is PortalRequestFailed &&
                            (exchangeErr.code == "PGRST202" || exchangeErr.code == "42883")
                        ) {
                            // Backend has not applied migration 20261223001900 yet; continue with current credential.
                        } else if (shouldPauseBackgroundRetries(classifyThrowable(exchangeErr))) {
                            throw exchangeErr
                        } else {
                            needsReschedule = true
                        }
                    }
                }

                // Proactively rotate active enrolled_device credential under syncLock when < 14 days remain.
                if (shouldRenewCredential(
                        credentialKind = credentialKind,
                        expiresAtIso = credentialExpiresAt,
                        nowMs = System.currentTimeMillis(),
                    )
                ) {
                    currentStep = "renew_credential"
                    try {
                        val renewed = repo.renewDeviceCredential(loanId, activeToken)
                        val rotated = renewed.optString("device_credential").trim()
                        if (rotated.isNotEmpty()) {
                            SecureDpcStore.from(this@DeviceSyncJobService).saveEnrolledAgreement(loanId, rotated)
                            activeToken = rotated
                            credentialExpiresAt = renewed.optString("expires_at", credentialExpiresAt)
                        }
                    } catch (renewErr: Exception) {
                        if (renewErr is PortalRequestFailed &&
                            (renewErr.code == "PGRST202" || renewErr.code == "42883")
                        ) {
                            // Backend has not applied migration 20261223001900 yet; keep using current credential.
                        } else if (shouldPauseBackgroundRetries(classifyThrowable(renewErr))) {
                            throw renewErr
                        } else {
                            needsReschedule = true
                        }
                    }
                }
                prefs.edit()
                    .putString("credential_kind", credentialKind)
                    .putString("credential_expires_at", credentialExpiresAt)
                    .apply()
                val balancePaise = liveStatus.getLong("balance")
                val dpd = liveStatus.optInt("dpd", 0)
                val onHold = liveStatus.optBoolean("on_hold", false)

                if (EmiguardFeatureFlags.ENFORCE_PROTECTION_ON_SYNC && isOwner && (BuildConfig.IS_CORPORATE_MDM || (balancePaise > 0L && !onHold)) && !leaseExpired) {
                    DeviceControlManager.applyActiveEmiProtection(this@DeviceSyncJobService)
                }

                currentStep = "heartbeat"
                repo.sendHeartbeat(loanId, appliedState, battery, network, activeToken)
                // Report non-sensitive device health & compliance snapshot (DEV-01..20, SEC-01..12)
                runCatching {
                    val health = DeviceHealthCollector.collect(this@DeviceSyncJobService)
                    val baseUrl = prefs.getString("api_base_url", null) ?: BuildConfig.SUPABASE_URL
                    val key = BuildConfig.SUPABASE_ANON_KEY
                    if (baseUrl.isNotBlank() && key.isNotBlank()) {
                        val url = java.net.URL("${baseUrl.trimEnd('/')}/rest/v1/rpc/device_report_health_by_token")
                        val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                            requestMethod = "POST"
                            doOutput = true
                            connectTimeout = 5_000
                            readTimeout = 5_000
                            setRequestProperty("Content-Type", "application/json")
                            setRequestProperty("apikey", key)
                            setRequestProperty("Authorization", "Bearer $key")
                        }
                        val body = org.json.JSONObject()
                            .put("p_agreement", loanId)
                            .put("p_enrollment_token", activeToken)
                            .put("p_health", health)
                            .toString()
                        conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                        conn.responseCode
                        conn.disconnect()
                    }
                }
                currentStep = "poll_commands"
                val commands = repo.pollCommands(loanId, activeToken)
                // Confirm only a completed authenticated read. Execution has a separate ACK.
                if (delivery != null) runCatching {
                    repo.pushRegistration(loanId, activeToken, ack = delivery)
                }.onFailure { needsReschedule = true }
                for (i in 0 until commands.length()) {
                    val cmd = commands.getJSONObject(i)
                    val id = cmd.getString("id")
                    val type = cmd.getString("command_type")

                    if (DevicePolicyEngine.isRingCommand(type)) {
                        currentStep = "ack_command"
                        if (type == "RING_PHONE") {
                            DeviceRingManager.start(this@DeviceSyncJobService)
                            repo.ackCommand(loanId, id, "ACKED", null, activeToken)
                        } else {
                            DeviceRingManager.stop(this@DeviceSyncJobService)
                            repo.ackCommand(loanId, id, "ACKED", null, activeToken)
                        }
                        continue
                    }

                    // Location sharing is foreground + customer-consent only: show a visible request notification.
                    if (DevicePolicyEngine.isLocateCommand(type)) {
                        currentStep = "ack_command"
                        SyncWake.notifyLocationRequest(this@DeviceSyncJobService)
                        repo.ackCommand(loanId, id, "ACKED", "Customer consent notification shown", activeToken)
                        continue
                    }

                    // Corporate-MDM remote wipe: ACK first so the server records confirmation before OS resets.
                    if (DevicePolicyEngine.isWipeCommand(type)) {
                        currentStep = "ack_command"
                        if (!BuildConfig.IS_CORPORATE_MDM || !isOwner) {
                            repo.ackCommand(loanId, id, "FAILED", "Remote wipe requires corporate_mdm Device Owner", activeToken)
                            continue
                        }
                        repo.ackCommand(loanId, id, "ACKED", "Remote wipe initiated", activeToken)
                        val wipeRes = DeviceControlManager.wipeCorporateDevice(this@DeviceSyncJobService)
                        if (!wipeRes.ok) {
                            runCatching { repo.ackCommand(loanId, id, "FAILED", wipeRes.detail, activeToken) }
                        }
                        return@launch
                    }

                    // Deduplicate and drop stale/out-of-order policy commands by monotonic seq.
                    val cmdSeq = cmd.optLong("seq", 0L)
                    val lastAppliedSeq = prefs.getLong("last_applied_cmd_seq", 0L)
                    if (DevicePolicyEngine.shouldSkipStaleCommand(cmdSeq, lastAppliedSeq)) {
                        repo.ackCommand(loanId, id, "FAILED", "Superseded by newer command", activeToken)
                        continue
                    }

                    // Do not infer a void from free text or a local balance. A missing RPC
                    // leaves the delivery pending for retry, never a false release ACK.
                    currentStep = "void_release_check"
                    val verifiedVoid = type == "RELEASE_DEVICE" && isOwner && balancePaise != 0L &&
                        repo.voidReleaseEligible(loanId, id, activeToken)
                    val allowRestriction = if (type == "PARTIAL_RESTRICT" || type == "FULL_RESTRICT") {
                        EmiguardFeatureFlags.ALLOW_REMOTE_LOCK_COMMANDS
                    } else {
                        true // UNLOCK and RELEASE_DEVICE are never blocked by flags
                    }
                    val plan = DevicePolicyEngine.evaluateCommandPlan(
                        verifiedVoidRelease = verifiedVoid,
                        commandType = type,
                        isDeviceOwner = isOwner,
                        onHold = onHold,
                        balancePaise = balancePaise,
                        dpd = dpd,
                        lockLeaseExpired = false,
                        realRestrictionsEnabled = allowRestriction,
                        corporateMdmMode = BuildConfig.IS_CORPORATE_MDM,
                    )
                    currentStep = "ack_command"
                    if (plan == null) {
                        repo.ackCommand(loanId, id, "FAILED", "Command unavailable for current enrollment or balance", activeToken)
                        continue
                    }
                    if (!isOwner) {
                        repo.ackCommand(loanId, id, "FAILED", "Device Owner mode is not active on this phone", activeToken)
                        continue
                    }
                    if (plan.clearDeviceOwner) {
                        // Store command ID before relinquishing ownership; ACK ONLY after verifying !isDeviceOwner.
                        check(prefs.edit().putString("pending_release_ack_cmd_id", id).commit())
                        val res = DeviceControlManager.applyPlanVerified(this@DeviceSyncJobService, null, plan)
                        val stillOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)
                        if (DevicePolicyEngine.shouldAckReleaseCompleted(res.ok, stillOwner)) {
                            val ackOk = runCatching {
                                repo.ackCommand(loanId, id, "ACKED", null, activeToken)
                            }.isSuccess
                            if (ackOk) {
                                retireManagement(this@DeviceSyncJobService)
                            } else {
                                needsReschedule = true
                            }
                            return@launch
                        } else {
                            prefs.edit().remove("pending_release_ack_cmd_id").apply()
                            repo.ackCommand(
                                loanId,
                                id,
                                "FAILED",
                                res.detail.ifBlank { "Release verification failed" },
                                activeToken,
                            )
                        }
                    } else {
                        val res = DeviceControlManager.applyPlanVerified(this@DeviceSyncJobService, null, plan)
                        if (res.ok) {
                            appliedState = res.verifiedState
                            stateChangedByCommand = true
                            val editor = prefs.edit().putString("applied_state", appliedState)
                            if (cmdSeq > 0L) editor.putLong("last_applied_cmd_seq", cmdSeq)
                            if (plan.effectiveTier == PolicyTier.PARTIAL || plan.effectiveTier == PolicyTier.FULL) {
                                if (!plan.simulatedOnly) {
                                    editor.putLong("last_verified_lock_at", System.currentTimeMillis())
                                    editor.putLong("last_verified_lock_elapsed", android.os.SystemClock.elapsedRealtime())
                                }
                            } else {
                                editor.remove("last_verified_lock_at")
                                editor.remove("last_verified_lock_elapsed")
                            }
                            editor.commit()
                            repo.ackCommand(loanId, id, "ACKED", null, activeToken)
                            if (plan.effectiveTier == PolicyTier.FULL && !plan.simulatedOnly) {
                                runCatching {
                                    startActivity(
                                        android.content.Intent(this@DeviceSyncJobService, CustomerActivity::class.java).apply {
                                            addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP)
                                        },
                                    )
                                }
                            }
                        } else {
                            repo.ackCommand(
                                loanId,
                                id,
                                "FAILED",
                                res.detail.ifBlank { "Policy verification failed" },
                                activeToken,
                            )
                        }
                    }
                }
                if (stateChangedByCommand) {
                    runCatching {
                        repo.sendHeartbeat(loanId, appliedState, battery, network, activeToken)
                    }
                }
                runCatching { AccountAlerts.update(this@DeviceSyncJobService, liveStatus) }
                var pushRegError: String? = null
                if (BuildConfig.PUSH_CONFIGURED) runCatching {
                    SyncWake.registrationToken(this@DeviceSyncJobService)?.let {
                        repo.pushRegistration(loanId, activeToken, registration = it)
                    }
                }.onFailure { err ->
                    needsReschedule = true
                    pushRegError = errorTag(err)
                }
                val finishedAt = System.currentTimeMillis()
                val outcome = prefs.edit().putLong("last_bg_sync_at", finishedAt)
                if (pushRegError != null) {
                    outcome.putString("last_push_reg_error", pushRegError)
                } else {
                    outcome.remove("last_push_reg_error")
                }
                if (needsReschedule) {
                    outcome.putString("last_bg_sync_error", "PendingRetry")
                        .remove("last_bg_sync_reason")
                        .remove("last_bg_sync_step")
                        .putBoolean("bg_sync_auth_rejected", false)
                } else {
                    outcome.putLong("last_successful_sync", finishedAt)
                        .remove("last_bg_sync_error")
                        .remove("last_bg_sync_reason")
                        .remove("last_bg_sync_step")
                        .putBoolean("bg_sync_auth_rejected", false)
                }
                outcome.apply()
            } catch (err: Exception) {
                val reason = classifyThrowable(err)
                val authRejected = shouldPauseBackgroundRetries(reason) || isCredentialRejected(err)
                // Do not hammer PostgreSQL with expired/rotated/revoked/released device credentials
                // or mismatched environments; manual Sync now or fresh enrollment resets bg_sync_auth_rejected.
                needsReschedule = !authRejected
                prefs.edit()
                    .putLong("last_bg_sync_at", System.currentTimeMillis())
                    .putString("last_bg_sync_error", if (reason == SyncFailureReason.ENV_MISMATCH) "ENV_MISMATCH" else errorTag(err))
                    .putString("last_bg_sync_reason", reason.name)
                    .putString("last_bg_sync_step", currentStep)
                    .putBoolean("bg_sync_auth_rejected", authRejected)
                    .apply()
            } finally {
                syncLock.unlock()
                if (jobs.remove(key, coroutineContext[Job])) jobFinished(params, needsReschedule && (delivery == null || System.currentTimeMillis() - params.extras.getLong("created") < 3600000L))
            }
        }
        jobs.put(key,job)?.cancel()
        job.start()
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        params?.let { jobs.remove(it.jobId)?.cancel() }
        return true
    }

    override fun onDestroy() {
        serviceScope?.cancel()
        serviceScope = null
        super.onDestroy()
    }

    companion object {
        private const val JOB_ID = 202609

        fun cancelAll(context: Context) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            val component = ComponentName(context, DeviceSyncJobService::class.java)
            scheduler.allPendingJobs.filter { it.service == component }.forEach { scheduler.cancel(it.id) }
        }

        private fun retireManagement(context: Context) {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            // One commit retires management and deferred ACK state together. Never erase the customer session.
            val edit = prefs.edit()
            prefs.all.keys.filter(SecureDpcStore::isManagementKey).forEach { edit.remove(it) }
            check(edit.commit())
            DeviceIdentity.deleteKeyPair()
            runCatching { AccountAlerts.released(context) }
            cancelAll(context)
        }

        fun wake(context: Context, delivery: String? = null): Boolean {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val enrolledId = prefs.getString("loan_id", null)?.takeIf { it.isNotBlank() }
                ?: SecureDpcStore.from(context).readEnrolledAgreement()?.first
            if (enrolledId.isNullOrBlank()) return false
            val extras = android.os.PersistableBundle().apply { putLong("created", System.currentTimeMillis()) }
            delivery?.let { extras.putString("delivery", it) }
            val slot = if (delivery != null) (delivery.hashCode() and 0x0FFFFFFF) % 10000 + 2 else 1
            val id = JOB_ID + slot
            val info = JobInfo.Builder(id, ComponentName(context, DeviceSyncJobService::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setExtras(extras)
                .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build()
            return context.getSystemService(JobScheduler::class.java).schedule(info) == JobScheduler.RESULT_SUCCESS
        }

        fun schedule(context: Context) {
            if (EmiguardDeviceAdminReceiver.enrolledAgreement(context) == null) return
            wake(context)
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            val info = JobInfo.Builder(
                JOB_ID,
                ComponentName(context, DeviceSyncJobService::class.java),
            )
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build()
            scheduler.schedule(info)
        }

        private const val RENEWAL_WINDOW_MS = 14L * 24L * 60L * 60L * 1000L

        internal fun errorTag(err: Throwable): String =
            if (err is PortalRequestFailed) "HTTP_${err.status}_${err.code.ifBlank { "ERR" }}"
            else err.javaClass.simpleName

        internal fun classifyThrowable(err: Throwable): SyncFailureReason = when (err) {
            is PortalRequestFailed -> err.reason
            is SessionExpired -> SyncFailureReason.SESSION_EXPIRED
            is IllegalArgumentException ->
                if (err.message?.contains("ENV_MISMATCH") == true) SyncFailureReason.ENV_MISMATCH
                else SyncFailureReason.UNKNOWN
            is java.io.IOException -> SyncFailureReason.NETWORK_ERROR
            else -> SyncFailureReason.UNKNOWN
        }

        internal fun shouldPauseBackgroundRetries(reason: SyncFailureReason): Boolean = when (reason) {
            SyncFailureReason.INVITATION_EXPIRED,
            SyncFailureReason.CREDENTIAL_EXPIRED,
            SyncFailureReason.CREDENTIAL_REVOKED,
            SyncFailureReason.DEVICE_RELEASED,
            SyncFailureReason.AGREEMENT_MISMATCH,
            SyncFailureReason.ENV_MISMATCH,
            SyncFailureReason.PERMISSION_DENIED,
            -> true
            SyncFailureReason.SESSION_EXPIRED,
            SyncFailureReason.ENDPOINT_UNAVAILABLE,
            SyncFailureReason.NETWORK_ERROR,
            SyncFailureReason.SERVER_ERROR,
            SyncFailureReason.UNKNOWN,
            -> false
        }

        internal fun shouldExchangePairingToken(credentialKind: String?): Boolean =
            credentialKind?.trim() == "pairing_qr"

        internal fun shouldRenewCredential(
            credentialKind: String?,
            expiresAtIso: String?,
            nowMs: Long,
        ): Boolean {
            if (credentialKind != "enrolled_device" || expiresAtIso.isNullOrBlank()) return false
            val expiresMs = runCatching {
                java.time.OffsetDateTime.parse(expiresAtIso.trim()).toInstant().toEpochMilli()
            }.getOrElse { return false }
            val remainingMs = expiresMs - nowMs
            return remainingMs in 1L..RENEWAL_WINDOW_MS
        }

        internal fun isCredentialRejected(err: Throwable): Boolean =
            err is PortalRequestFailed &&
                (err.status == 401 || err.status == 403 || err.code == "42501") &&
                err.code != "PGRST202" && err.code != "42883"

        internal fun clearSyncErrorPrefs(prefs: android.content.SharedPreferences) {
            prefs.edit()
                .remove("last_bg_sync_error")
                .remove("last_bg_sync_reason")
                .remove("last_bg_sync_step")
                .putBoolean("bg_sync_auth_rejected", false)
                .apply()
        }

        internal fun syncStepLabel(step: String?): String = when (step) {
            "provisioning" -> "provisioning setup"
            "borrower_status" -> "account status check"
            "exchange_credential" -> "device credential pairing exchange"
            "renew_credential" -> "credential renewal"
            "heartbeat" -> "device check-in"
            "poll_commands" -> "command check"
            "void_release_check" -> "release eligibility check"
            "ack_command" -> "command confirmation"
            else -> "device sync"
        }

        internal fun batteryPercent(context: Context): Int? = runCatching {
            val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf { it in 0..100 }
        }.getOrNull()

        internal fun networkType(context: Context): String = runCatching {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return "offline"
            when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                else -> "unknown"
            }
        }.getOrDefault("unknown")
    }
}
