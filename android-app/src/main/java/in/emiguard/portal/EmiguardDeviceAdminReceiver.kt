package `in`.emiguard.portal

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PersistableBundle

/**
 * Self-managed Android Enterprise Device Owner receiver for EMIGuard.
 * Reads EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE (loan_id, enrollment_token, api_base_url)
 * during factory-reset QR provisioning, schedules periodic sync, and launches CustomerActivity.
 */
class EmiguardDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        super.onProfileProvisioningComplete(context, intent)
        saveProvisioningExtras(context, intent)
        if (EmiguardFeatureFlags.APPLY_PROTECTION_ON_PROVISIONING) {
            DeviceControlManager.applyActiveEmiProtection(context)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                val dpm = context.getSystemService(DevicePolicyManager::class.java)
                val admin = android.content.ComponentName(context, EmiguardDeviceAdminReceiver::class.java)
                if (dpm?.isDeviceOwnerApp(context.packageName) == true) {
                    dpm.setPermissionGrantState(
                        admin,
                        context.packageName,
                        android.Manifest.permission.POST_NOTIFICATIONS,
                        DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED,
                    )
                }
            }
        }
        DeviceSyncJobService.schedule(context)
        val launch = Intent(context, CustomerActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        context.startActivity(launch)
    }

    companion object {
        internal const val PREFS_NAME = "emiguard_dpc"

        internal fun enrolledAgreement(context: Context): Pair<String, String>? {
            val store = SecureDpcStore.from(context)
            store.readEnrolledAgreement()?.let { return it }
            // Recover the pair saved by older provisioning builds for an existing managed device.
            if (!DeviceControlManager.isDeviceOwner(context)) return null
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val origin = prefs.getString("api_base_url", null)
            if (!origin.isNullOrBlank() && origin.trimEnd('/') != BuildConfig.BACKEND_URL) return null
            val id = prefs.getString("loan_id", null) ?: return null
            if (runCatching { java.util.UUID.fromString(id).toString().equals(id, ignoreCase = true) }.getOrDefault(false).not()) return null
            val token = store.readEnrollmentToken()?.takeIf(String::isNotBlank) ?: return null
            store.saveEnrolledAgreement(id, token)
            return id to token
        }

        internal fun saveProvisioningExtras(context: Context, intent: Intent) {
            val extras: PersistableBundle? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(
                    DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE,
                    PersistableBundle::class.java,
                )
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
            }
            if (extras != null) {
                val loanId = extras.getString("loan_id")?.trim().orEmpty()
                val token = extras.getString("enrollment_token")?.trim().orEmpty()
                val apiBase = extras.getString("api_base_url")?.trim().orEmpty()
                if (apiBase.isNotEmpty() && apiBase.trimEnd('/') != BuildConfig.BACKEND_URL) {
                    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    prefs.edit()
                        .putLong("last_bg_sync_at", System.currentTimeMillis())
                        .putString("last_bg_sync_error", "ENV_MISMATCH")
                        .putString("last_bg_sync_reason", SyncFailureReason.ENV_MISMATCH.name)
                        .putString("last_bg_sync_step", "provisioning")
                        .putBoolean("bg_sync_auth_rejected", true)
                        .apply()
                    return
                }
                if (loanId.isNotEmpty() && token.isNotEmpty() && !token.startsWith("view_")) {
                    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    prefs.edit().apply {
                        if (loanId.isNotEmpty()) putString("loan_id", loanId)
                        if (apiBase.matches(Regex("https://[A-Za-z0-9.-]+(:[0-9]+)?/?"))) {
                            putString("api_base_url", apiBase.trimEnd('/'))
                        }
                    }.apply()
                    if (token.isNotEmpty()) {
                        SecureDpcStore.from(context).saveEnrolledAgreement(loanId, token)
                        DeviceSyncJobService.clearSyncErrorPrefs(prefs)
                    }
                }
            }
        }
    }
}

/**
 * Re-schedules sync and re-applies active corporate MDM protections after device restart.
 */
class BootCompletedReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (EmiguardDeviceAdminReceiver.enrolledAgreement(context) == null) return
        if (EmiguardFeatureFlags.ENFORCE_PROTECTION_ON_SYNC && DeviceControlManager.isDeviceOwner(context)) {
            DeviceControlManager.applyActiveEmiProtection(context)
        }
        DeviceSyncJobService.schedule(context)
        val bootPrefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val applied = bootPrefs.getString("applied_state", null)
        val recoveryActive = bootPrefs.getBoolean("recovery_active", false)
        if (BuildConfig.IS_CORPORATE_MDM && (applied == "FULL_RESTRICTED" || recoveryActive) && EmiguardFeatureFlags.AUTO_ENTER_LOCK_TASK_ON_RESUME) {
            runCatching {
                context.startActivity(
                    Intent(context, CustomerActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    },
                )
            }
        }
    }
}
