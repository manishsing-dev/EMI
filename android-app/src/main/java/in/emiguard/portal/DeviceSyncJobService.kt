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
        val enrolled = SecureDpcStore.from(this).readEnrolledAgreement()
        val loanId = prefs.getString("loan_id", null)?.takeIf { it.isNotBlank() } ?: enrolled?.first
        val token = SecureDpcStore.from(this).readEnrollmentToken()?.takeIf { it.isNotBlank() } ?: enrolled?.second
        val apiBase = prefs.getString("api_base_url", null)
        if (loanId.isNullOrBlank() || token.isNullOrBlank()) return false

        val scope = serviceScope ?: CoroutineScope(SupervisorJob() + Dispatchers.IO).also {
            serviceScope = it
        }
        val key = params?.jobId ?: return false
        val delivery = params.extras.getString("delivery")
        val job = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) {
            syncLock.lock()
            var needsReschedule = false
            try {
                val freshEnrolled = SecureDpcStore.from(this@DeviceSyncJobService).readEnrolledAgreement()
                val freshToken = SecureDpcStore.from(this@DeviceSyncJobService).readEnrollmentToken()?.takeIf { it.isNotBlank() } ?: freshEnrolled?.second
                val freshLoan = prefs.getString("loan_id", null)?.takeIf { it.isNotBlank() } ?: freshEnrolled?.first
                if (freshToken != token || freshLoan != loanId) return@launch
                val repo = PortalRepository(apiBase)
                for (report in prefs.getStringSet("restoration_reports", emptySet()).orEmpty().toList()) {
                    runCatching {
                        repo.reportRestoration(loanId, token, report.toLong())
                        val remaining = prefs.getStringSet("restoration_reports", emptySet()).orEmpty() - report
                        prefs.edit().putStringSet("restoration_reports", remaining).apply()
                    }.onFailure { needsReschedule = true }
                }
                val battery = batteryPercent(this@DeviceSyncJobService)
                val network = networkType(this@DeviceSyncJobService)
                var appliedState = prefs.getString("applied_state", null) ?: "SIMULATED_UNRESTRICTED"
                val isOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)

                // Flush any deferred release ACK ONLY if OS truly cleared Device Owner!
                val deferredReleaseId = prefs.getString("pending_release_ack_cmd_id", null)
                if (!deferredReleaseId.isNullOrBlank() && !isOwner) {
                    repo.ackCommand(loanId, deferredReleaseId, "ACKED", null, token)
                    prefs.edit().clear().apply()
                    return@launch
                }

                // Dead-man's switch: auto-unlock if lock lease lapsed > 72 hrs without backend refresh.
                val lastVerified = prefs.getLong("last_verified_lock_at", 0L)
                val leaseExpired = DevicePolicyEngine.isLockLeaseExpired(lastVerified, System.currentTimeMillis())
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
                            realRestrictionsEnabled = BuildConfig.ENABLE_REAL_RESTRICTIONS,
                        ),
                    )
                    if (unlockRes.ok) {
                        appliedState = unlockRes.verifiedState
                        prefs.edit()
                            .remove("last_verified_lock_at")
                            .putString("applied_state", appliedState)
                            .apply()
                    }
                }

                // Fetch live server state so background commands NEVER bypass 30/60 DPD, hold, or balance checks.
                val liveStatus = repo.borrowerStatusByToken(loanId, token)
                val balancePaise = liveStatus.getLong("balance")
                val dpd = liveStatus.optInt("dpd", 0)
                val onHold = liveStatus.optBoolean("on_hold", false)

                repo.sendHeartbeat(loanId, appliedState, battery, network, token)
                val commands = repo.pollCommands(loanId, token)
                // Confirm only a completed authenticated read. Execution has a separate ACK.
                if (delivery != null) runCatching {
                    repo.pushRegistration(loanId, token, ack = delivery)
                }.onFailure { needsReschedule = true }
                for (i in 0 until commands.length()) {
                    val cmd = commands.getJSONObject(i)
                    val id = cmd.getString("id")
                    val type = cmd.getString("command_type")

                    // Ring/stop-ring work on ANY enrolled device even without Device Owner.
                    if (DevicePolicyEngine.isRingCommand(type)) {
                        if (type == "RING_PHONE") {
                            val note = cmd.optJSONObject("payload")?.optString("reason")
                                ?.takeIf { it.isNotBlank() }
                                ?: "EMIGuard phone ring alert from your shop"
                            val started = DeviceRingManager.start(this@DeviceSyncJobService, note)
                            repo.ackCommand(
                                loanId,
                                id,
                                if (started) "ACKED" else "FAILED",
                                if (started) null else "Unable to play ringtone on this device",
                                token,
                            )
                        } else {
                            DeviceRingManager.stop(this@DeviceSyncJobService)
                            repo.ackCommand(loanId, id, "ACKED", null, token)
                        }
                        continue
                    }

                    // Live location recovery works on ANY enrolled device with location permission granted.
                    if (DevicePolicyEngine.isLocateCommand(type)) {
                        if (!DeviceLocationHelper.hasPermission(this@DeviceSyncJobService)) {
                            repo.ackCommand(loanId, id, "FAILED", "Location permission not granted on device", token)
                            continue
                        }
                        val fix = DeviceLocationHelper.getCurrentFix(this@DeviceSyncJobService)
                        if (fix != null) {
                            repo.reportLocation(loanId, fix.lat, fix.lng, fix.accuracyM, fix.source, token)
                            repo.ackCommand(loanId, id, "ACKED", null, token)
                        } else {
                            repo.ackCommand(loanId, id, "FAILED", "GPS/Network location unavailable (turn on Location)", token)
                        }
                        continue
                    }

                    val plan = DevicePolicyEngine.evaluateCommandPlan(
                        commandType = type,
                        isDeviceOwner = isOwner,
                        onHold = onHold,
                        balancePaise = balancePaise,
                        dpd = dpd,
                        lockLeaseExpired = false,
                        realRestrictionsEnabled = BuildConfig.ENABLE_REAL_RESTRICTIONS,
                    )
                    if (plan == null) {
                        repo.ackCommand(loanId, id, "FAILED", "Command unavailable for current enrollment or balance", token)
                        continue
                    }
                    if (!isOwner) {
                        repo.ackCommand(loanId, id, "FAILED", "Device Owner mode is not active on this phone", token)
                        continue
                    }
                    if (plan.clearDeviceOwner) {
                        // Store command ID before relinquishing ownership; ACK ONLY after verifying !isDeviceOwner.
                        check(prefs.edit().putString("pending_release_ack_cmd_id", id).commit())
                        val res = DeviceControlManager.applyPlanVerified(this@DeviceSyncJobService, null, plan)
                        val stillOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)
                        if (DevicePolicyEngine.shouldAckReleaseCompleted(res.ok, stillOwner)) {
                            val ackOk = runCatching {
                                repo.ackCommand(loanId, id, "ACKED", null, token)
                            }.isSuccess
                            if (ackOk) {
                                prefs.edit().clear().apply()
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
                                token,
                            )
                        }
                    } else {
                        val res = DeviceControlManager.applyPlanVerified(this@DeviceSyncJobService, null, plan)
                        if (res.ok) {
                            appliedState = res.verifiedState
                            val editor = prefs.edit().putString("applied_state", appliedState)
                            if (plan.effectiveTier == PolicyTier.PARTIAL || plan.effectiveTier == PolicyTier.FULL) {
                                if (!plan.simulatedOnly) {
                                    editor.putLong("last_verified_lock_at", System.currentTimeMillis())
                                }
                            } else {
                                editor.remove("last_verified_lock_at")
                            }
                            editor.apply()
                            repo.ackCommand(loanId, id, "ACKED", null, token)
                        } else {
                            repo.ackCommand(
                                loanId,
                                id,
                                "FAILED",
                                res.detail.ifBlank { "Policy verification failed" },
                                token,
                            )
                        }
                    }
                }
                if (BuildConfig.PUSH_CONFIGURED) runCatching {
                    SyncWake.registrationToken(this@DeviceSyncJobService)?.let {
                        repo.pushRegistration(loanId, token, registration = it)
                    }
                }.onFailure { needsReschedule = true }
                val finishedAt = System.currentTimeMillis()
                val outcome = prefs.edit().putLong("last_bg_sync_at", finishedAt)
                if (needsReschedule) {
                    outcome.putString("last_bg_sync_error", "PendingRetry")
                } else {
                    outcome.putLong("last_successful_sync", finishedAt).remove("last_bg_sync_error")
                }
                outcome.apply()
            } catch (err: Exception) {
                needsReschedule = true
                prefs.edit()
                    .putLong("last_bg_sync_at", System.currentTimeMillis())
                    .putString(
                        "last_bg_sync_error",
                        err.javaClass.simpleName,
                    )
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

        fun wake(context: Context, delivery: String? = null): Boolean {
            val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val enrolledId = prefs.getString("loan_id", null)?.takeIf { it.isNotBlank() }
                ?: SecureDpcStore.from(context).readEnrolledAgreement()?.first
            if (enrolledId.isNullOrBlank()) return false
            val extras = android.os.PersistableBundle().apply { putLong("created", System.currentTimeMillis()) }
            delivery?.let { extras.putString("delivery", it) }
            val id = delivery?.hashCode()?.or(0x40000000) ?: JOB_ID + 1
            val info = JobInfo.Builder(id, ComponentName(context, DeviceSyncJobService::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setExtras(extras)
                .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build()
            return context.getSystemService(JobScheduler::class.java).schedule(info) == JobScheduler.RESULT_SUCCESS
        }

        fun schedule(context: Context) {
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
