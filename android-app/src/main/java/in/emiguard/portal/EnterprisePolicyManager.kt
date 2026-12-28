package `in`.emiguard.portal

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.UserManager
import org.json.JSONObject

/** Scoped, reversible company policy controls. No emergency dialer, power,
 *  network connectivity, kiosk, wipe, password, system update or FRP mutation here.
 */
internal object EnterprisePolicyManager {
    private val restrictions = linkedMapOf(
        "usb_file_transfer_disabled" to UserManager.DISALLOW_USB_FILE_TRANSFER,
        "external_storage_disabled" to UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA,
        "bluetooth_sharing_disabled" to UserManager.DISALLOW_BLUETOOTH_SHARING,
        "printing_disabled" to UserManager.DISALLOW_PRINTING,
        "unknown_sources_disabled" to UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
        "hotspot_disabled" to UserManager.DISALLOW_CONFIG_TETHERING,
        "factory_reset_disabled" to UserManager.DISALLOW_FACTORY_RESET,
        "safe_boot_disabled" to UserManager.DISALLOW_SAFE_BOOT,
        "debugging_features_disabled" to UserManager.DISALLOW_DEBUGGING_FEATURES,
        "add_user_disabled" to UserManager.DISALLOW_ADD_USER,
        "modify_accounts_disabled" to UserManager.DISALLOW_MODIFY_ACCOUNTS,
        "apps_control_disabled" to UserManager.DISALLOW_APPS_CONTROL,
        "uninstall_apps_disabled" to UserManager.DISALLOW_UNINSTALL_APPS,
        "config_date_time_disabled" to UserManager.DISALLOW_CONFIG_DATE_TIME,
    )
    private val keys = restrictions.keys + setOf("camera_disabled", "screenshots_disabled")
    private const val PREFS = "corporate_dynamic_policy"

    fun permitted(corporate: Boolean, verified: Boolean, owner: Boolean, enabled: Boolean, debug: Boolean): Boolean =
        corporate && verified && owner && enabled && !debug

    fun plannedValues(enforce: Boolean, supplied: Map<String, Boolean>, previouslyManaged: Set<String>): Map<String, Boolean> {
        if (!enforce) return previouslyManaged.filter { it in keys }.associateWith { false }
        return supplied.filterKeys { it in keys }
    }

    private fun setAndVerify(manager: DevicePolicyManager, admin: ComponentName, key: String, value: Boolean): Boolean =
        when (key) {
            "camera_disabled" -> { manager.setCameraDisabled(admin, value); manager.getCameraDisabled(admin) == value }
            "screenshots_disabled" -> { manager.setScreenCaptureDisabled(admin, value); manager.getScreenCaptureDisabled(admin) == value }
            else -> {
                val restriction = checkNotNull(restrictions[key])
                if (value) manager.addUserRestriction(admin, restriction)
                else manager.clearUserRestriction(admin, restriction)
                manager.getUserRestrictions(admin).getBoolean(restriction) == value
            }
        }

    fun reconcile(context: Context, verifiedAssignment: Boolean, response: JSONObject): JSONObject {
        val manager = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        if (!permitted(BuildConfig.IS_CORPORATE_MDM, verifiedAssignment,
                runCatching { manager.isDeviceOwnerApp(context.packageName) }.getOrDefault(false),
                EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED, BuildConfig.DEBUG))
            return JSONObject().put("status", "NOT_AUTHORIZED")
        val admin = ComponentName(context, EmiguardDeviceAdminReceiver::class.java)
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val managed = prefs.getStringSet("managed", emptySet()).orEmpty().toMutableSet()
        val enforce = response.optBoolean("enforce", false)
        val supplied = response.optJSONObject("policies") ?: JSONObject()
        val values = keys.mapNotNull { key -> (supplied.opt(key) as? Boolean)?.let { key to it } }.toMap()
        val revision = response.optString("revision")
        if (enforce && (values.keys != keys || runCatching { java.util.UUID.fromString(revision) }.isFailure))
            return JSONObject().put("status", "INVALID_CONFIGURATION")
        // On explicitly disabled policy clear only previously applied controls and
        // the older app's corporate baseline, not another administrator's policy.
        val legacy = if (!enforce && response.optBoolean("configured", false))
            setOf("factory_reset_disabled", "safe_boot_disabled", "apps_control_disabled") else emptySet()
        val plan = plannedValues(enforce, values, managed + legacy)
        if (response.optBoolean("configured", false)) {
            // Older corporate builds used an app-specific uninstall block.
            // Clear that legacy block when moving to the explicit toggle model.
            runCatching { manager.setUninstallBlocked(admin, context.packageName, false) }
        }
        val evidence = JSONObject()
        for ((key, value) in plan) {
            try {
                if (value) {
                    managed.add(key)
                    check(prefs.edit().putStringSet("managed", managed.toSet()).commit())
                }
                val verified = setAndVerify(manager, admin, key, value)
                if (verified && !value) managed.remove(key)
                check(prefs.edit().putStringSet("managed", managed.toSet()).commit())
                evidence.put(key, if (verified) if (value) "REPORTED_ACTIVE" else "CLEARED" else "UNVERIFIED")
            } catch (_: UnsupportedOperationException) {
                evidence.put(key, "UNSUPPORTED")
            } catch (_: Exception) {
                evidence.put(key, "UNVERIFIED")
            }
        }
        val verified = plan.keys.all { evidence.optString(it) in setOf("REPORTED_ACTIVE", "CLEARED") }
        return JSONObject().put("status", if (!verified) "PARTIAL_OR_UNVERIFIED" else if (enforce) "RECONCILED" else "DISABLED")
            .put("requested_revision", response.optString("revision", ""))
            .put("verified_revision", if (verified) response.optString("revision", "") else JSONObject.NULL)
            .put("controls", evidence)
    }

    /** Release must clear only controls this manager actually attempted to apply. */
    fun clearBeforeRelease(context: Context, manager: DevicePolicyManager, admin: ComponentName) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val pending = prefs.getStringSet("managed", emptySet()).orEmpty().filter { it in keys }.toMutableSet()
        for (key in pending.toList()) {
            check(setAndVerify(manager, admin, key, false)) { "Corporate policy cleanup unverified" }
            pending.remove(key)
            check(prefs.edit().putStringSet("managed", pending.toSet()).commit())
        }
    }
}
