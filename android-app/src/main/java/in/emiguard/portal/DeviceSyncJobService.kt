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
    private var activeJob: Job? = null

    override fun onStartJob(params: JobParameters?): Boolean {
        val prefs = getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val loanId = prefs.getString("loan_id", null)
        val token = SecureDpcStore.from(this).readEnrollmentToken()
        val apiBase = prefs.getString("api_base_url", null)
        if (loanId.isNullOrBlank() || token.isNullOrBlank()) return false

        val scope = serviceScope ?: CoroutineScope(SupervisorJob() + Dispatchers.IO).also {
            serviceScope = it
        }
        activeJob?.cancel()
        activeJob = scope.launch {
            var needsReschedule = false
            try {
                val repo = PortalRepository(apiBase)
                val battery = batteryPercent(this@DeviceSyncJobService)
                val network = networkType(this@DeviceSyncJobService)
                var appliedState = prefs.getString("applied_state", "ACTIVE_UNRESTRICTED") ?: "ACTIVE_UNRESTRICTED"
                val isOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)

                // Flush any deferred release ACK ONLY if OS truly cleared Device Owner!
                val deferredReleaseId = prefs.getString("pending_release_ack_cmd_id", null)
                if (!deferredReleaseId.isNullOrBlank() && !isOwner) {
                    repo.ackCommand(loanId, deferredReleaseId, "ACKED", null, token)
                    prefs.edit().clear().apply()
                    jobFinished(params, false)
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
                val balancePaise = liveStatus.optLong("balance", 0L)
                val dpd = liveStatus.optInt("dpd", 0)
                val onHold = liveStatus.optBoolean("on_hold", false)

                repo.sendHeartbeat(loanId, appliedState, battery, network, token)
                val commands = repo.pollCommands(loanId, token)
                for (i in 0 until commands.length()) {
                    val cmd = commands.getJSONObject(i)
                    val id = cmd.getString("id")
                    val type = cmd.getString("command_type")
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
                        repo.ackCommand(loanId, id, "FAILED", "Unsupported command type", token)
                        continue
                    }

                    if (plan.clearDeviceOwner) {
                        // Store command ID before relinquishing ownership; ACK ONLY after verifying !isDeviceOwner.
                        prefs.edit().putString("pending_release_ack_cmd_id", id).apply()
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
                            appliedState = "RELEASED_COMPLETED"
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
                prefs.edit()
                    .putLong("last_bg_sync_at", System.currentTimeMillis())
                    .remove("last_bg_sync_error")
                    .apply()
            } catch (err: Exception) {
                needsReschedule = true
                prefs.edit()
                    .putLong("last_bg_sync_at", System.currentTimeMillis())
                    .putString(
                        "last_bg_sync_error",
                        (err.javaClass.simpleName + ": " + (err.message ?: "Sync failed")).take(160),
                    )
                    .apply()
            } finally {
                jobFinished(params, needsReschedule)
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        activeJob?.cancel()
        activeJob = null
        return true
    }

    override fun onDestroy() {
        serviceScope?.cancel()
        serviceScope = null
        super.onDestroy()
    }

    companion object {
        private const val JOB_ID = 202609

        fun schedule(context: Context) {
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
