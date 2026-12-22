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
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Periodic background heartbeat & command-poll job using Android's built-in JobScheduler
 * (zero third-party background libraries required).
 * Reports ONLY applied state, app version, battery %, and network type — ZERO location/PII.
 */
class DeviceSyncJobService : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onStartJob(params: JobParameters?): Boolean {
        val prefs = getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val loanId = prefs.getString("loan_id", null)
        val token = prefs.getString("enrollment_token", null)
        val apiBase = prefs.getString("api_base_url", null)
        if (loanId.isNullOrBlank() || token.isNullOrBlank()) return false

        scope.launch {
            runCatching {
                val repo = PortalRepository(apiBase)
                val battery = batteryPercent(this@DeviceSyncJobService)
                val network = networkType(this@DeviceSyncJobService)
                var appliedState = prefs.getString("applied_state", "ACTIVE_UNRESTRICTED") ?: "ACTIVE_UNRESTRICTED"
                val isOwner = DeviceControlManager.isDeviceOwner(this@DeviceSyncJobService)

                // Dead-man's switch: auto-unlock if a lock lease lapsed > 72 hrs without backend refresh.
                val lastVerified = prefs.getLong("last_verified_lock_at", 0L)
                if (isOwner && DevicePolicyEngine.isLockLeaseExpired(lastVerified, System.currentTimeMillis())) {
                    DeviceControlManager.forceEmergencyUnlock(this@DeviceSyncJobService, null)
                    prefs.edit()
                        .remove("last_verified_lock_at")
                        .putString("applied_state", "ACTIVE_UNRESTRICTED")
                        .apply()
                    appliedState = "ACTIVE_UNRESTRICTED"
                }

                // Autonomous token-backed heartbeat (works before any customer signs in).
                repo.sendHeartbeat(loanId, appliedState, battery, network, token)
                val commands = repo.pollCommands(loanId, token)
                for (i in 0 until commands.length()) {
                    val cmd = commands.getJSONObject(i)
                    val id = cmd.getString("id")
                    val type = cmd.getString("command_type")
                    val plan = when (type) {
                        "PARTIAL_RESTRICT" -> PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.PARTIAL,
                            lockTaskEnabled = false,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                        )
                        "FULL_RESTRICT" -> PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.FULL,
                            lockTaskEnabled = true,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                        )
                        "UNLOCK" -> PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.UNRESTRICTED,
                            lockTaskEnabled = false,
                            disallowFactoryReset = false,
                            disallowSafeBoot = false,
                            disallowAppsControl = false,
                            clearDeviceOwner = false,
                        )
                        "RELEASE_DEVICE" -> PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.RELEASED,
                            lockTaskEnabled = false,
                            disallowFactoryReset = false,
                            disallowSafeBoot = false,
                            disallowAppsControl = false,
                            clearDeviceOwner = true,
                        )
                        else -> null
                    }
                    if (plan != null && isOwner) {
                        if (plan.clearDeviceOwner) {
                            // ACK before releasing ownership so SLA timestamp is recorded reliably.
                            runCatching { repo.ackCommand(loanId, id, "ACKED", null, token) }
                            DeviceControlManager.applyPlan(this@DeviceSyncJobService, null, plan)
                            appliedState = "RELEASED_COMPLETED"
                        } else {
                            val ok = DeviceControlManager.applyPlan(this@DeviceSyncJobService, null, plan)
                            if (ok) {
                                val nextState = when (plan.effectiveTier) {
                                    PolicyTier.PARTIAL -> "PARTIAL_RESTRICTED"
                                    PolicyTier.FULL -> "FULL_RESTRICTED"
                                    PolicyTier.RELEASED -> "RELEASED_COMPLETED"
                                    PolicyTier.UNRESTRICTED -> "ACTIVE_UNRESTRICTED"
                                }
                                appliedState = nextState
                                val editor = prefs.edit().putString("applied_state", nextState)
                                if (plan.effectiveTier == PolicyTier.PARTIAL || plan.effectiveTier == PolicyTier.FULL) {
                                    editor.putLong("last_verified_lock_at", System.currentTimeMillis())
                                } else {
                                    editor.remove("last_verified_lock_at")
                                }
                                editor.apply()
                            }
                            repo.ackCommand(
                                loanId,
                                id,
                                if (ok) "ACKED" else "FAILED",
                                if (ok) null else "Policy application failed",
                                token,
                            )
                        }
                    }
                }
            }
            jobFinished(params, false)
        }
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        scope.cancel()
        return true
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
