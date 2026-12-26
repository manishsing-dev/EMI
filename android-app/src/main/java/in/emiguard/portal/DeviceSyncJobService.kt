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
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Periodic and push-triggered background heartbeat & command-poll engine.
 * - Schedules work on FCM wakes and falls back to ordinary jobs when expedited work is unavailable.
 * - Routes every command through central DevicePolicyEngine safety checks (no bypass).
 * - Reports authoritative command lifecycle states (EXECUTING -> VERIFIED / UNSUPPORTED / FAILED).
 * - Verifies OS post-conditions before ACKing UNLOCK / RELEASE_DEVICE.
 */
class DeviceSyncJobService : JobService() {
    private var serviceScope: CoroutineScope? = null
    private val jobs = java.util.concurrent.ConcurrentHashMap<Int, Job>()

    override fun onStartJob(params: JobParameters?): Boolean {
        val key = params?.jobId ?: return false
        if (EmiguardDeviceAdminReceiver.enrolledAgreement(this) == null) return false
        val scope = serviceScope ?: CoroutineScope(SupervisorJob() + Dispatchers.IO).also {
            serviceScope = it
        }
        val delivery = params.extras.getString("delivery")
        val job = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) {
            var needsReschedule = false
            try {
                needsReschedule = runSyncPass(this@DeviceSyncJobService, delivery)
            } finally {
                if (jobs.remove(key, coroutineContext[Job])) {
                    jobFinished(params, needsReschedule && (delivery == null || System.currentTimeMillis() - params.extras.getLong("created") < 3600000L))
                }
            }
        }
        jobs.put(key, job)?.cancel()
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
        private val sharedSyncLock = kotlinx.coroutines.sync.Mutex()

        internal suspend fun runSyncPass(context: Context, delivery: String? = null): Boolean {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val (loanId, token) = EmiguardDeviceAdminReceiver.enrolledAgreement(context) ?: return false
            val apiBase = prefs.getString("api_base_url", null)

            sharedSyncLock.lock()
            var needsReschedule = false
            var currentStep = "init"
            try {
                if (BuildConfig.PUSH_CONFIGURED) {
                    runCatching {
                        com.google.firebase.messaging.FirebaseMessaging.getInstance().isAutoInitEnabled =
                            prefs.getBoolean("push_enabled", true)
                    }
                }
                if (SecureDpcStore.from(context).readEnrolledAgreement() != (loanId to token)) return false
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
                val battery = batteryPercent(context)
                val network = networkType(context)
                val isOwner = DeviceControlManager.isDeviceOwner(context)
                var appliedState = prefs.getString("applied_state", null)
                    ?: if (isOwner && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) "ACTIVE_UNRESTRICTED" else "SIMULATED_UNRESTRICTED"
                var stateChangedByCommand = false

                // Flush any deferred release ACK ONLY if OS truly cleared Device Owner!
                val deferredReleaseId = prefs.getString("pending_release_ack_cmd_id", null)
                if (!deferredReleaseId.isNullOrBlank() && !isOwner) {
                    currentStep = "ack_command"
                    repo.reportCommandState(loanId, deferredReleaseId, "VERIFIED", "Device Owner cleared by OS", activeToken)
                    retireManagement(context)
                    return false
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
                        context,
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
                val companyManaged = BuildConfig.IS_CORPORATE_MDM && liveStatus.optString("management_mode") == "corporate_mdm"
                var credentialKind = liveStatus.optString("credential_kind")
                var credentialExpiresAt = liveStatus.optString("credential_expires_at")

                if (shouldExchangePairingToken(credentialKind)) {
                    currentStep = "exchange_credential"
                    try {
                        val exchanged = repo.exchangeEnrollmentToken(loanId, activeToken)
                        val promoted = exchanged.optString("device_credential").trim()
                        if (promoted.isNotEmpty()) {
                            SecureDpcStore.from(context).saveEnrolledAgreement(loanId, promoted)
                            activeToken = promoted
                            credentialKind = exchanged.optString("credential_kind", "enrolled_device")
                            credentialExpiresAt = exchanged.optString("expires_at", credentialExpiresAt)
                        }
                    } catch (exchangeErr: Exception) {
                        if (exchangeErr is PortalRequestFailed &&
                            (exchangeErr.code == "PGRST202" || exchangeErr.code == "42883")
                        ) {
                            // Pre-migration backend; continue with current credential.
                        } else if (shouldPauseBackgroundRetries(classifyThrowable(exchangeErr))) {
                            throw exchangeErr
                        } else {
                            needsReschedule = true
                        }
                    }
                }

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
                            SecureDpcStore.from(context).saveEnrolledAgreement(loanId, rotated)
                            activeToken = rotated
                            credentialExpiresAt = renewed.optString("expires_at", credentialExpiresAt)
                        }
                    } catch (renewErr: Exception) {
                        if (renewErr is PortalRequestFailed &&
                            (renewErr.code == "PGRST202" || renewErr.code == "42883")
                        ) {
                            // Pre-migration backend; keep current credential.
                        } else if (shouldPauseBackgroundRetries(classifyThrowable(renewErr))) {
                            throw renewErr
                        } else {
                            needsReschedule = true
                        }
                    }
                }

                val recoveryActive = companyManaged && liveStatus.optBoolean("recovery_active", false)
                val recoveryIncident = liveStatus.optJSONObject("recovery_incident")
                val editor = prefs.edit()
                    .putString("credential_kind", credentialKind)
                    .putString("credential_expires_at", credentialExpiresAt)
                    .putBoolean("recovery_active", recoveryActive)
                    .putString("asset_ref", liveStatus.optString("asset_ref", loanId.take(8).uppercase()))
                    .putString("recovery_message", recoveryIncident?.optString("recovery_message").orEmpty())
                    .putString("recovery_support_contact", recoveryIncident?.optString("support_contact").orEmpty())

                // Authoritative assignment profile fields replace previous content, including cleared values.
                val shopName = liveStatus.optString("shop_name").ifBlank { liveStatus.optString("company_name") }
                val shopAddress = liveStatus.optString("shop_address").ifBlank { liveStatus.optString("company_address") }
                val shopPhone = liveStatus.optString("shop_phone").ifBlank { liveStatus.optString("support_phone") }
                val deviceLabel = listOfNotNull(
                    liveStatus.optString("device_brand").takeIf { it.isNotBlank() && it != "null" },
                    liveStatus.optString("device_model").takeIf { it.isNotBlank() && it != "null" },
                ).joinToString(" ").ifBlank {
                    liveStatus.optString("device").ifBlank { liveStatus.optString("model") }
                }
                val deviceUser = liveStatus.optString("customer_name")
                    .ifBlank { liveStatus.optString("customer").ifBlank { liveStatus.optString("employee_name") } }
                val employeeCode = liveStatus.optString("employee_code").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val department = liveStatus.optString("department").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val upiVpa = liveStatus.optString("upi_vpa").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val logoUrl = liveStatus.optString("logo_url").ifBlank { liveStatus.optString("company_logo_url") }
                editor.putString("cached_profile_loan_id", loanId)
                editor.putString("cached_shop_name", shopName.takeUnless { it.equals("null", true) }.orEmpty())
                editor.putString("cached_shop_address", shopAddress.takeUnless { it.equals("null", true) }.orEmpty())
                editor.putString("cached_shop_phone", shopPhone.takeUnless { it.equals("null", true) }.orEmpty())
                editor.putString("cached_device_label", deviceLabel.takeUnless { it.equals("null", true) }.orEmpty())
                editor.putString("cached_device_user", deviceUser.takeUnless { it == "null" }.orEmpty())
                editor.putString("cached_employee_code", employeeCode.takeUnless { it == "null" }.orEmpty())
                editor.putString("cached_department", department.takeUnless { it == "null" }.orEmpty())
                editor.putString("cached_upi_vpa", upiVpa)
                editor.putString("cached_logo_url", logoUrl.takeUnless { it.equals("null", true) }.orEmpty())
                if (logoUrl.isBlank() || logoUrl.equals("null", true)) editor.remove("cached_logo_file_url")
                // Download company logo image strictly once per URL.
                if (logoUrl.startsWith("https://")) {
                    runCatching {
                        val target = java.io.File(context.filesDir, "company_logo.img")
                        if (!target.exists() || prefs.getString("cached_logo_file_url", null) != logoUrl) {
                            val conn = java.net.URL(logoUrl).openConnection() as java.net.HttpURLConnection
                            conn.connectTimeout = 5000
                            conn.readTimeout = 5000
                            if (conn.responseCode == 200) {
                                conn.inputStream.use { input ->
                                    target.outputStream().use { output -> input.copyTo(output) }
                                }
                                editor.putString("cached_logo_file_url", logoUrl)
                            }
                            conn.disconnect()
                        }
                    }
                }
                if (EmiguardDeviceAdminReceiver.enrolledAgreement(context)?.first?.equals(loanId, ignoreCase = true) == true) {
                    editor.apply()
                }
                val balancePaise = liveStatus.getLong("balance")
                val dpd = liveStatus.optInt("dpd", 0)
                val onHold = liveStatus.optBoolean("on_hold", false)

                if (EmiguardFeatureFlags.ENFORCE_PROTECTION_ON_SYNC && isOwner &&
                    (companyManaged || (!BuildConfig.IS_CORPORATE_MDM && balancePaise > 0L && !onHold)) && !leaseExpired) {
                    DeviceControlManager.applyActiveEmiProtection(context)
                }

                currentStep = "heartbeat"
                repo.sendHeartbeat(loanId, appliedState, battery, network, activeToken)
                runCatching {
                    val health = DeviceHealthCollector.collect(context)
                    repo.reportHealth(loanId, health, activeToken)
                    val verifiedCompanyAssignment = companyManaged && credentialKind == "enrolled_device"
                    val realCompany = EnterprisePolicyManager.permitted(BuildConfig.IS_CORPORATE_MDM,
                        verifiedCompanyAssignment, isOwner, EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED, BuildConfig.DEBUG)
                    val releasePending = prefs.contains("pending_release_ack_cmd_id") ||
                        liveStatus.optString("policy_tier").contains("RELEASE", ignoreCase = true)
                    val result = org.json.JSONObject()
                    // On a verified mode exit, only clear enterprise policies applied
                    // by this admin. Never activate corporate policies on retail devices.
                    if (BuildConfig.IS_CORPORATE_MDM && !companyManaged && isOwner &&
                        liveStatus.optString("management_mode").isNotBlank()) {
                        runCatching {
                            val manager = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as android.app.admin.DevicePolicyManager
                            val admin = android.content.ComponentName(context, EmiguardDeviceAdminReceiver::class.java)
                            EnterprisePolicyManager.clearBeforeRelease(context, manager, admin)
                            CorporateRecoveryPolicy.clearOnVerifiedModeExit(context, loanId, manager, admin)
                        }.onFailure { result.put("corporate_policy_cleanup", "UNVERIFIED") }
                    }
                    if (realCompany && !releasePending &&
                        appliedState !in listOf("PARTIAL_RESTRICTED", "FULL_RESTRICTED") && !recoveryActive) {
                        // Existing recovery/lock command states are not overridden by organization defaults.
                        val policyEvidence = runCatching {
                            EnterprisePolicyManager.reconcile(context, verifiedCompanyAssignment,
                                repo.corporateEffectivePolicy(loanId, activeToken))
                        }.getOrElse { org.json.JSONObject().put("status", "CONFIGURATION_UNVERIFIED") }
                        result.put("dynamic_policy", policyEvidence)
                    }
                    if (realCompany && !releasePending &&
                        CorporateRecoveryPolicy.activationAllowed(BuildConfig.IS_CORPORATE_MDM, verifiedCompanyAssignment,
                            EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED, isOwner,
                            android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R)) {
                        val recoveryResult = runCatching {
                            val approved = repo.corporateEnterpriseRecovery(loanId, activeToken)
                            CorporateRecoveryPolicy.reconcileApprovedPolicy(context, loanId, true, approved)
                        }.getOrElse { "CONFIGURATION_UNVERIFIED" }
                        result.put("corporate_recovery_result", recoveryResult)
                    }
                    val observed = DeviceControlManager.probeCapabilities(context, verifiedCompanyAssignment)
                    result.keys().forEach { key -> observed.put(key, result.get(key)) }
                    repo.reportCapabilities(loanId, observed, activeToken)
                }

                currentStep = "poll_commands"
                val commands = repo.pollCommands(loanId, activeToken)
                if (delivery != null) runCatching {
                    repo.pushRegistration(loanId, activeToken, ack = delivery)
                }.onFailure { needsReschedule = true }

                for (i in 0 until commands.length()) {
                    val cmd = commands.getJSONObject(i)
                    val id = cmd.getString("id")
                    val type = cmd.getString("command_type")

                    try {
                        repo.reportCommandState(loanId, id, "EXECUTING", "Processing $type", activeToken)
                    } catch (err: PortalRequestFailed) {
                        if (err.code == "22023" && err.serverMessage == "Command not in executable state") continue
                        throw err
                    }

                    if (DevicePolicyEngine.isRingCommand(type)) {
                        currentStep = "ack_command"
                        if (type == "RING_PHONE") {
                            val resultDeferred = CompletableDeferred<Pair<Boolean, String?>>()
                            val outcome = DeviceRingManager.start(context) { ok, detail ->
                                if (!resultDeferred.isCompleted) resultDeferred.complete(ok to detail)
                            }
                            when (outcome) {
                                RingStartOutcome.BLOCKED_NOTIFICATIONS ->
                                    repo.reportCommandState(loanId, id, "UNSUPPORTED", "Alert notifications disabled on device", activeToken)
                                RingStartOutcome.COOLDOWN_ACTIVE ->
                                    repo.reportCommandState(loanId, id, "FAILED", "1-minute ring cooldown active", activeToken)
                                RingStartOutcome.PREPARE_FAILED ->
                                    repo.reportCommandState(loanId, id, "FAILED", "Unable to start alarm audio player", activeToken)
                                RingStartOutcome.ALREADY_RINGING -> {
                                    val playing = resultDeferred.await().first
                                    repo.reportCommandState(loanId, id, if (playing) "VERIFIED" else "FAILED",
                                        if (playing) "Alarm playback already active" else "Existing alarm has not started playback", activeToken)
                                }
                                RingStartOutcome.STARTED -> {
                                    val verified = withTimeoutOrNull(3_500L) { resultDeferred.await() }
                                    if (verified?.first == true) {
                                        repo.reportCommandState(loanId, id, "VERIFIED", verified.second ?: "Alarm playback confirmed", activeToken)
                                    } else {
                                        DeviceRingManager.stop(context)
                                        repo.reportCommandState(loanId, id, "FAILED", verified?.second ?: "Alarm playback timed out", activeToken)
                                    }
                                }
                            }
                        } else {
                            DeviceRingManager.stop(context)
                            repo.reportCommandState(loanId, id, "VERIFIED", "Alarm ringer stopped", activeToken)
                        }
                        continue
                    }

                    if (DevicePolicyEngine.isLocateCommand(type)) {
                        currentStep = "ack_command"
                        if (BuildConfig.IS_CORPORATE_MDM) {
                            DeviceControlManager.enableLocationIfDeviceOwner(context)
                        }
                        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? android.location.LocationManager
                        val providersEnabled = runCatching {
                            (lm?.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER) == true) ||
                                (lm?.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER) == true)
                        }.getOrDefault(false)
                        if (!BuildConfig.IS_CORPORATE_MDM) {
                            SyncWake.notifyLocationRequest(context)
                            repo.reportCommandState(
                                loanId, id, "UNSUPPORTED",
                                "Consumer agreements require manual foreground share via Support tab",
                                activeToken,
                            )
                        } else if (!isOwner || !companyManaged) {
                            repo.reportCommandState(loanId, id, "UNSUPPORTED", "Location recovery requires a company-managed Device Owner asset", activeToken)
                        } else if (!DeviceLocationHelper.hasPermission(context)) {
                            repo.reportCommandState(
                                loanId, id, "UNSUPPORTED",
                                "Location permission not granted on corporate asset",
                                activeToken,
                            )
                        } else if (!providersEnabled) {
                            repo.reportCommandState(
                                loanId, id, "FAILED",
                                "Location providers (GPS/Network) are disabled on device",
                                activeToken,
                            )
                        } else {
                            repo.reportCommandState(
                                loanId, id, "USER_INTERACTION_REQUIRED",
                                "Open the Safety Guard notification and approve the location share before the request expires",
                                activeToken,
                            )
                            if (!SyncWake.notifyLocationRequest(context, id)) {
                                repo.reportCommandState(loanId, id, "UNSUPPORTED", "Location request notifications are disabled", activeToken)
                            }
                        }
                        continue
                    }

                    if (DevicePolicyEngine.isWipeCommand(type)) {
                        currentStep = "ack_command"
                        if (!companyManaged || !isOwner || !EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) {
                            repo.reportCommandState(loanId, id, "UNSUPPORTED", "Remote wipe requires enabled corporate Device Owner management", activeToken)
                            continue
                        }
                        val wipeRes = DeviceControlManager.wipeCorporateDevice(context)
                        repo.reportCommandState(loanId, id, if (wipeRes.ok) "EXECUTED" else "FAILED", wipeRes.detail, activeToken)
                        return false
                    }

                    val cmdSeq = cmd.optLong("seq", 0L)
                    val lastAppliedSeq = prefs.getLong("last_applied_cmd_seq", 0L)
                    if (DevicePolicyEngine.shouldSkipStaleCommand(cmdSeq, lastAppliedSeq)) {
                        repo.reportCommandState(loanId, id, "FAILED", "Superseded by newer command", activeToken)
                        continue
                    }

                    currentStep = "void_release_check"
                    val verifiedVoid = type == "RELEASE_DEVICE" && isOwner && balancePaise != 0L &&
                        repo.voidReleaseEligible(loanId, id, activeToken)
                    val allowRestriction = if (type == "PARTIAL_RESTRICT" || type == "FULL_RESTRICT") {
                        EmiguardFeatureFlags.ALLOW_REMOTE_LOCK_COMMANDS &&
                            EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED && (!BuildConfig.IS_CORPORATE_MDM || companyManaged)
                    } else {
                        true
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
                        corporateMdmMode = companyManaged,
                    )
                    if (plan == null) {
                        currentStep = "ack_command"
                        repo.reportCommandState(loanId, id, "UNSUPPORTED", "Command blocked by compliance or enrollment rules", activeToken)
                        continue
                    }
                    if (!isOwner) {
                        repo.reportCommandState(loanId, id, "UNSUPPORTED", "Device Owner mode is not active on this phone", activeToken)
                        continue
                    }
                    if (plan.clearDeviceOwner) {
                        check(prefs.edit().putString("pending_release_ack_cmd_id", id).commit())
                        val res = DeviceControlManager.applyPlanVerified(context, null, plan)
                        val stillOwner = DeviceControlManager.isDeviceOwner(context)
                        if (DevicePolicyEngine.shouldAckReleaseCompleted(res.ok, stillOwner)) {
                            val ackOk = runCatching {
                                repo.reportCommandState(loanId, id, "VERIFIED", "Device Owner cleared by OS", activeToken)
                            }.isSuccess
                            if (ackOk) {
                                retireManagement(context)
                            } else {
                                needsReschedule = true
                            }
                            return false
                        } else {
                            prefs.edit().remove("pending_release_ack_cmd_id").apply()
                            repo.reportCommandState(
                                loanId, id, "FAILED",
                                res.detail.ifBlank { "Release verification failed" },
                                activeToken,
                            )
                        }
                    } else {
                        val res = DeviceControlManager.applyPlanVerified(context, null, plan)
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
                            val activeLockTask = context.getSystemService(android.app.ActivityManager::class.java)
                                ?.lockTaskModeState == android.app.ActivityManager.LOCK_TASK_MODE_LOCKED
                            val reportedState = when {
                                plan.simulatedOnly -> "EXECUTED"
                                plan.effectiveTier == PolicyTier.FULL && !activeLockTask -> "EXECUTED"
                                plan.effectiveTier == PolicyTier.PARTIAL && res.detail.isNotEmpty() -> "EXECUTED"
                                else -> "VERIFIED"
                            }
                            val detail = if (plan.effectiveTier == PolicyTier.FULL && !activeLockTask && !plan.simulatedOnly) {
                                "Lock Task allowed by Android. Active kiosk state is unconfirmed."
                            } else if (res.detail.isNotBlank()) res.detail else res.verifiedState
                            repo.reportCommandState(loanId, id, reportedState, detail, activeToken)
                            if (plan.effectiveTier == PolicyTier.FULL && !plan.simulatedOnly) {
                                runCatching {
                                    context.startActivity(
                                        android.content.Intent(context, CustomerActivity::class.java).apply {
                                            addFlags(
                                                android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                                                    android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or
                                                    android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP
                                            )
                                        },
                                    )
                                }
                            }
                        } else {
                            repo.reportCommandState(
                                loanId, id, "FAILED",
                                res.detail.ifBlank { "Policy verification failed" },
                                activeToken,
                            )
                        }
                    }
                }

                if (recoveryActive && BuildConfig.IS_CORPORATE_MDM) {
                    runCatching {
                        context.startActivity(
                            android.content.Intent(context, CustomerActivity::class.java).apply {
                                addFlags(
                                    android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                                        android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or
                                        android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP
                                )
                            },
                        )
                    }
                }

                if (stateChangedByCommand) {
                    runCatching {
                        repo.sendHeartbeat(loanId, appliedState, battery, network, activeToken)
                    }
                }
                runCatching { AccountAlerts.update(context, liveStatus) }
                var pushRegError: String? = null
                if (BuildConfig.PUSH_CONFIGURED) runCatching {
                    SyncWake.registrationToken(context)?.let {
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
            } catch (err: kotlinx.coroutines.CancellationException) {
                throw err
            } catch (err: Exception) {
                val reason = classifyThrowable(err)
                val authRejected = shouldPauseBackgroundRetries(reason) || isCredentialRejected(err)
                needsReschedule = !authRejected
                prefs.edit()
                    .putLong("last_bg_sync_at", System.currentTimeMillis())
                    .putString("last_bg_sync_error", if (reason == SyncFailureReason.ENV_MISMATCH) "ENV_MISMATCH" else errorTag(err))
                    .putString("last_bg_sync_reason", reason.name)
                    .putString("last_bg_sync_step", currentStep)
                    .putBoolean("bg_sync_auth_rejected", authRejected)
                    .apply()
            } finally {
                sharedSyncLock.unlock()
            }
            return needsReschedule
        }

        fun cancelAll(context: Context) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            val component = ComponentName(context, DeviceSyncJobService::class.java)
            scheduler.allPendingJobs.filter { it.service == component }.forEach { scheduler.cancel(it.id) }
        }

        private fun retireManagement(context: Context) {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val edit = prefs.edit()
            prefs.all.keys.filter(SecureDpcStore::isManagementKey).forEach { edit.remove(it) }
            check(edit.commit())
            DeviceIdentity.deleteKeyPair()
            runCatching { AccountAlerts.released(context) }
            cancelAll(context)
        }

        fun wake(context: Context, delivery: String? = null, expedited: Boolean = false): Boolean {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val enrolledId = prefs.getString("loan_id", null)?.takeIf { it.isNotBlank() }
                ?: SecureDpcStore.from(context).readEnrolledAgreement()?.first
            if (enrolledId.isNullOrBlank()) return false
            val extras = android.os.PersistableBundle().apply { putLong("created", System.currentTimeMillis()) }
            delivery?.let { extras.putString("delivery", it) }
            val slot = if (delivery != null) (delivery.hashCode() and 0x0FFFFFFF) % 10000 + 2 else 1
            val id = JOB_ID + slot
            fun builder() = JobInfo.Builder(id, ComponentName(context, DeviceSyncJobService::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setExtras(extras)
            val scheduler = context.getSystemService(JobScheduler::class.java)
            if (expedited && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                val accepted = runCatching { scheduler.schedule(builder().setExpedited(true).build()) }
                    .getOrDefault(JobScheduler.RESULT_FAILURE) == JobScheduler.RESULT_SUCCESS
                if (accepted) return true
            }
            val info = builder()
                .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build()
            return scheduler.schedule(info) == JobScheduler.RESULT_SUCCESS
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
