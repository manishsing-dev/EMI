package `in`.emiguard.portal

import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import org.json.JSONObject

/**
 * Collects non-personal device health and security compliance telemetry using only
 * documented public Android APIs. Never reads contacts, SMS, call logs, files,
 * photos, browsing history, or continuous location.
 */
internal object DeviceHealthCollector {
    fun collect(context: Context, appliedPolicyVersion: Int? = null): JSONObject {
        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val batteryIntent = runCatching {
            context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()

        val batteryPct = runCatching {
            val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf { it in 0..100 }
        }.getOrNull()

        val charging = batteryIntent?.let {
            val status = it.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        }

        val stat = runCatching { StatFs(Environment.getDataDirectory().path) }.getOrNull()
        val totalMb = stat?.let { (it.blockCountLong * it.blockSizeLong) / (1024L * 1024L) }
        val availMb = stat?.let { (it.availableBlocksLong * it.blockSizeLong) / (1024L * 1024L) }

        val encryptionStatus = runCatching { dpm?.storageEncryptionStatus }.getOrNull()
        val encrypted = encryptionStatus == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE ||
            encryptionStatus == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_PER_USER

        val isOwner = DeviceControlManager.isDeviceOwner(context)
        val screenLockCompliant = runCatching { keyguard?.isDeviceSecure == true }.getOrDefault(false)
        val integrityHint = Build.TAGS?.contains("test-keys") == true

        val capabilities = JSONObject()
            .put("device_owner", isOwner)
            .put("android_14_dlc_api", Build.VERSION.SDK_INT >= 34)
            .put("lost_mode_requires_amapi", true)
            .put("managed_play_requires_enterprise", true)

        return JSONObject()
            .put("manufacturer", Build.MANUFACTURER.orEmpty())
            .put("model", Build.MODEL.orEmpty())
            .put("android_version", Build.VERSION.RELEASE.orEmpty())
            .put("security_patch", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Build.VERSION.SECURITY_PATCH.orEmpty() else "")
            .put("battery_pct", batteryPct ?: JSONObject.NULL)
            .put("charging", charging ?: JSONObject.NULL)
            .put("storage_total_mb", totalMb ?: JSONObject.NULL)
            .put("storage_available_mb", availMb ?: JSONObject.NULL)
            .put("screen_lock_compliant", screenLockCompliant)
            .put("encryption_compliant", encrypted)
            .put("integrity_compromised", integrityHint)
            .put("app_version", BuildConfig.VERSION_NAME)
            .put("applied_policy_version", appliedPolicyVersion ?: JSONObject.NULL)
            .put("confirmed_policy_status", if (isOwner) "device_owner_active" else "unmanaged")
            .put("update_available", JSONObject.NULL)
            .put("capabilities", capabilities)
    }
}
