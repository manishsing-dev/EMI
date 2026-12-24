package `in`.emiguard.portal

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.os.UserManager
import android.provider.Settings
import android.provider.Telephony

/**
 * Applies RBI-2026 compliant Device Owner policies on enrolled handsets and verifies
 * post-condition OS state before reporting success.
 * Never requests or reads contacts, photos, SMS contents, call logs, or GPS location.
 */
internal object DeviceControlManager {
    private const val CHANNEL_ID = "emiguard_emi_reminders"
    private const val NOTIFICATION_ID = 202601

    private fun dpm(context: Context): DevicePolicyManager =
        context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    private fun admin(context: Context): ComponentName =
        ComponentName(context, EmiguardDeviceAdminReceiver::class.java)

    fun isDeviceOwner(context: Context): Boolean =
        runCatching { dpm(context).isDeviceOwnerApp(context.packageName) }.getOrDefault(false)

    /** Reads actual Android OS policy state directly from DevicePolicyManager (never simulated). */
    fun readActualOsState(context: Context): Map<String, String> {
        val manager = dpm(context)
        val owner = runCatching { manager.isDeviceOwnerApp(context.packageName) }.getOrDefault(false)
        if (!owner) {
            return linkedMapOf(
                "Device Owner" to "NO (unmanaged)",
                "Uninstall blocked" to "N/A",
                "Factory reset blocked" to "N/A",
                "Safe boot blocked" to "N/A",
                "Apps control blocked" to "N/A",
                "Lock task permitted" to "N/A",
                "Lock task packages" to "0",
            )
        }
        val component = admin(context)
        val restrictions = runCatching { manager.getUserRestrictions(component) }.getOrNull()
        val uninstallBlocked = runCatching { manager.isUninstallBlocked(component, context.packageName) }.getOrDefault(false)
        val lockTaskPermitted = runCatching { manager.isLockTaskPermitted(context.packageName) }.getOrDefault(false)
        val lockTaskCount = runCatching { manager.getLockTaskPackages(component).size }.getOrDefault(0)
        return linkedMapOf(
            "Device Owner" to "YES (active)",
            "Uninstall blocked" to if (uninstallBlocked) "YES" else "NO",
            "Factory reset blocked" to if (restrictions?.getBoolean(UserManager.DISALLOW_FACTORY_RESET) == true) "YES" else "NO",
            "Safe boot blocked" to if (restrictions?.getBoolean(UserManager.DISALLOW_SAFE_BOOT) == true) "YES" else "NO",
            "Apps control blocked" to if (restrictions?.getBoolean(UserManager.DISALLOW_APPS_CONTROL) == true) "YES" else "NO",
            "Lock task permitted" to if (lockTaskPermitted) "YES" else "NO",
            "Lock task packages" to lockTaskCount.toString(),
        )
    }

    fun enrollmentMode(context: Context, appliedTier: PolicyTier): String = when {
        appliedTier == PolicyTier.RELEASED && !isDeviceOwner(context) -> "released"
        isDeviceOwner(context) -> "device_owner_dpc"
        else -> "unmanaged"
    }

    internal fun essentialPackages(context: Context): Set<String> {
        val pm = context.packageManager
        val packages = linkedSetOf(context.packageName)
        pm.resolveActivity(Intent(Intent.ACTION_DIAL), 0)?.activityInfo?.packageName?.let(packages::add)
        pm.resolveActivity(Intent(Settings.ACTION_SETTINGS), 0)?.activityInfo?.packageName?.let(packages::add)
        pm.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
            ?.activityInfo?.packageName?.let(packages::add)
        runCatching { Telephony.Sms.getDefaultSmsPackage(context) }.getOrNull()?.let(packages::add)
        runCatching {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
                ?.substringBefore("/")
                ?.takeIf { it.isNotBlank() }
        }.getOrNull()?.let(packages::add)
        val upiIntent = Intent(Intent.ACTION_VIEW, Uri.parse("upi://pay"))
        pm.queryIntentActivities(upiIntent, 0).forEach { info ->
            info.activityInfo?.packageName?.let(packages::add)
        }
        return packages
    }

    private fun suspendableUserPackages(context: Context): Array<String> {
        val keep = essentialPackages(context)
        val pm = context.packageManager
        return runCatching {
            pm.getInstalledApplications(0)
                .filter { app ->
                    (app.flags and ApplicationInfo.FLAG_SYSTEM) == 0 &&
                        !keep.contains(app.packageName) &&
                        pm.getLaunchIntentForPackage(app.packageName) != null
                }
                .map { it.packageName }
                .toTypedArray()
        }.getOrDefault(emptyArray())
    }

    private fun setRestriction(
        manager: DevicePolicyManager,
        component: ComponentName,
        key: String,
        blocked: Boolean,
    ) {
        if (blocked) manager.addUserRestriction(component, key)
        else manager.clearUserRestriction(component, key)
    }

    private fun updateReminderNotification(context: Context, show: Boolean, message: String) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!show) {
            nm.cancel(NOTIFICATION_ID)
            return
        }
        runCatching {
            val channel = NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.dpc_status_title),
                NotificationManager.IMPORTANCE_HIGH,
            )
            nm.createNotificationChannel(channel)
            val openIntent = PendingIntent.getActivity(
                context,
                0,
                Intent(context, CustomerActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = android.app.Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_emiguard)
                .setContentTitle(context.getString(R.string.dpc_status_title))
                .setContentText(message)
                .setOngoing(true)
                .setContentIntent(openIntent)
                .build()
            nm.notify(NOTIFICATION_ID, notification)
        }
    }

    /**
     * Applies baseline Device Owner tamper-protection restrictions controlled by EmiguardFeatureFlags
     * during an active, unpaid, non-disputed EMI enrollment. Always cleared on RELEASE_DEVICE / ₹0 balance.
     */
    fun applyActiveEmiProtection(context: Context): Boolean {
        if (!EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return false
        val manager = dpm(context)
        if (!manager.isDeviceOwnerApp(context.packageName)) return false
        val component = admin(context)
        return runCatching {
            setRestriction(manager, component, UserManager.DISALLOW_FACTORY_RESET, EmiguardFeatureFlags.BLOCK_FACTORY_RESET_DURING_EMI)
            setRestriction(manager, component, UserManager.DISALLOW_SAFE_BOOT, EmiguardFeatureFlags.BLOCK_SAFE_BOOT_DURING_EMI)
            setRestriction(manager, component, UserManager.DISALLOW_APPS_CONTROL, EmiguardFeatureFlags.BLOCK_APPS_CONTROL_DURING_EMI)
            manager.setUninstallBlocked(component, context.packageName, EmiguardFeatureFlags.BLOCK_UNINSTALL_DURING_EMI)
            true
        }.getOrDefault(false)
    }

    fun forceEmergencyUnlock(context: Context, activity: Activity?): Boolean = applyPlanVerified(
        context,
        activity,
        PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
        ),
    ).ok

    /**
     * Executes a corporate-MDM remote factory wipe via DevicePolicyManager.wipeData(0).
     * Strictly requires active Device Owner mode. Never clears owner or fakes success on unmanaged phones.
     */
    fun wipeCorporateDevice(context: Context): PolicyApplyResult {
        val manager = dpm(context)
        if (!manager.isDeviceOwnerApp(context.packageName)) {
            return PolicyApplyResult(
                ok = false,
                verifiedState = "UNMANAGED",
                detail = "Cannot wipe: app is not Device Owner",
            )
        }
        return try {
            manager.wipeData(0)
            PolicyApplyResult(ok = true, verifiedState = "WIPE_INITIATED")
        } catch (err: Exception) {
            PolicyApplyResult(
                ok = false,
                verifiedState = "WIPE_FAILED",
                detail = err.javaClass.simpleName + ": " + (err.message?.take(120) ?: "wipeData failed"),
            )
        }
    }

    fun applyPlan(
        context: Context,
        activity: Activity?,
        plan: PolicyEnforcementPlan,
    ): Boolean = applyPlanVerified(context, activity, plan).ok

    @Suppress("DEPRECATION")
    fun applyPlanVerified(
        context: Context,
        activity: Activity?,
        plan: PolicyEnforcementPlan,
    ): PolicyApplyResult {
        if (plan.simulatedOnly) {
            return PolicyApplyResult(
                ok = true,
                verifiedState = "SIMULATED_UNRESTRICTED",
                detail = "Real device restrictions disabled by build configuration",
            )
        }
        val manager = dpm(context)
        if (!manager.isDeviceOwnerApp(context.packageName)) {
            return PolicyApplyResult(
                ok = false,
                verifiedState = "UNMANAGED",
                detail = "App is not Device Owner",
            )
        }
        val component = admin(context)

        return try {
            val userPkgs = suspendableUserPackages(context)
            if (plan.clearDeviceOwner) {
                val unsuspendFailures = if (userPkgs.isNotEmpty()) {
                    manager.setPackagesSuspended(component, userPkgs, false)
                } else emptyArray()
                setRestriction(manager, component, UserManager.DISALLOW_FACTORY_RESET, false)
                setRestriction(manager, component, UserManager.DISALLOW_SAFE_BOOT, false)
                setRestriction(manager, component, UserManager.DISALLOW_APPS_CONTROL, false)
                manager.setUninstallBlocked(component, context.packageName, false)
                manager.setLockTaskPackages(component, emptyArray())
                activity?.runCatching { stopLockTask() }
                updateReminderNotification(context, false, "")
                manager.clearDeviceOwnerApp(context.packageName)

                // Post-condition verification: confirm OS actually relinquished ownership.
                val stillOwner = manager.isDeviceOwnerApp(context.packageName)
                return if (!stillOwner) {
                    PolicyApplyResult(
                        ok = true,
                        verifiedState = "RELEASED_COMPLETED",
                        detail = if (unsuspendFailures.isNotEmpty()) {
                            "Released (unsuspend skipped for ${unsuspendFailures.size} pkg(s))"
                        } else "",
                    )
                } else {
                    PolicyApplyResult(
                        ok = false,
                        verifiedState = "RELEASE_FAILED",
                        detail = "Device Owner remained active after clearDeviceOwnerApp()",
                    )
                }
            }

            setRestriction(manager, component, UserManager.DISALLOW_FACTORY_RESET, plan.disallowFactoryReset)
            setRestriction(manager, component, UserManager.DISALLOW_SAFE_BOOT, plan.disallowSafeBoot)
            setRestriction(manager, component, UserManager.DISALLOW_APPS_CONTROL, plan.disallowAppsControl)
            manager.setUninstallBlocked(component, context.packageName, plan.disallowAppsControl)

            when (plan.effectiveTier) {
                PolicyTier.PARTIAL -> {
                    val failedPkgs = if (userPkgs.isNotEmpty()) {
                        manager.setPackagesSuspended(component, userPkgs, true)
                    } else emptyArray()
                    activity?.runCatching { stopLockTask() }
                    manager.setLockTaskPackages(component, emptyArray())
                    updateReminderNotification(context, true, context.getString(R.string.dpc_tier_partial))
                    val uninstallBlocked = manager.isUninstallBlocked(component, context.packageName)
                    val ok = uninstallBlocked && (userPkgs.isEmpty() || failedPkgs.size < userPkgs.size)
                    PolicyApplyResult(
                        ok = ok,
                        verifiedState = if (ok) "PARTIAL_RESTRICTED" else "PARTIAL_FAILED",
                        detail = if (failedPkgs.isNotEmpty()) "Suspend skipped for ${failedPkgs.size} pkg(s)" else "",
                    )
                }
                PolicyTier.FULL -> {
                    val allowed = essentialPackages(context)
                    val dialerPkg = context.packageManager
                        .resolveActivity(Intent(Intent.ACTION_DIAL), 0)?.activityInfo?.packageName
                    val settingsPkg = context.packageManager
                        .resolveActivity(Intent(Settings.ACTION_SETTINGS), 0)?.activityInfo?.packageName
                    // Pre-lock safety check: abort FULL Lock Task if Dialer or Settings cannot be whitelisted.
                    if (dialerPkg == null || !allowed.contains(dialerPkg) || settingsPkg == null || !allowed.contains(settingsPkg)) {
                        return PolicyApplyResult(
                            ok = false,
                            verifiedState = "ACTIVE_UNRESTRICTED",
                            detail = "Missing essential Dialer/Settings whitelist; full restriction aborted",
                        )
                    }
                    if (userPkgs.isNotEmpty()) manager.setPackagesSuspended(component, userPkgs, false)
                    manager.setLockTaskPackages(component, allowed.toTypedArray())
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        manager.setLockTaskFeatures(
                            component,
                            DevicePolicyManager.LOCK_TASK_FEATURE_HOME or
                                DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO or
                                DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD or
                                DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS,
                        )
                    }
                    val permitted = manager.isLockTaskPermitted(context.packageName)
                    if (!permitted) {
                        return PolicyApplyResult(
                            ok = false,
                            verifiedState = "FULL_FAILED",
                            detail = "OS did not confirm Lock Task permission",
                        )
                    }
                    activity?.runCatching { startLockTask() }
                    updateReminderNotification(context, true, context.getString(R.string.dpc_tier_full))
                    PolicyApplyResult(ok = true, verifiedState = "FULL_RESTRICTED")
                }
                else -> {
                    val failedPkgs = if (userPkgs.isNotEmpty()) {
                        manager.setPackagesSuspended(component, userPkgs, false)
                    } else emptyArray()
                    activity?.runCatching { stopLockTask() }
                    manager.setLockTaskPackages(component, emptyArray())
                    updateReminderNotification(context, false, "")
                    val lockCleared = manager.getLockTaskPackages(component).isEmpty()
                    val ok = lockCleared && failedPkgs.isEmpty()
                    PolicyApplyResult(
                        ok = ok,
                        verifiedState = if (ok) "ACTIVE_UNRESTRICTED" else "RESTORE_INCOMPLETE",
                        detail = when {
                            !lockCleared -> "Lock Task packages remained active"
                            failedPkgs.isNotEmpty() -> "Failed to unsuspend ${failedPkgs.size} pkg(s)"
                            else -> ""
                        },
                    )
                }
            }
        } catch (err: Exception) {
            PolicyApplyResult(
                ok = false,
                verifiedState = "ERROR",
                detail = err.javaClass.simpleName + ": " + (err.message?.take(120) ?: "Policy call failed"),
            )
        }
    }
}
