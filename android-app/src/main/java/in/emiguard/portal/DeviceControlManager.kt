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
 * Applies RBI-2026 compliant Device Owner policies on enrolled handsets.
 * - Partial (30-59 DPD): ongoing reminder notification + suspend non-essential user apps,
 *   always preserving Dialer, SMS, UPI apps, Settings, launcher, keyboard, and EMIGuard.
 * - Full (60+ DPD): Lock Task Mode whitelisting EMIGuard, Dialer (emergency/incoming),
 *   SMS, UPI payment apps, and essential Settings.
 * - Release: lifts all restrictions & suspensions and calls clearDeviceOwnerApp.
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
        // Always keep the active keyboard (IME) unsuspended so borrowers can type UPI PINs and passwords.
        runCatching {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
                ?.substringBefore("/")
                ?.takeIf { it.isNotBlank() }
        }.getOrNull()?.let(packages::add)
        // Always keep UPI payment apps usable so borrowers can clear overdue dues immediately.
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

    fun forceEmergencyUnlock(context: Context, activity: Activity?): Boolean = applyPlan(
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
    )

    @Suppress("DEPRECATION")
    fun applyPlan(
        context: Context,
        activity: Activity?,
        plan: PolicyEnforcementPlan,
    ): Boolean {
        val manager = dpm(context)
        if (!manager.isDeviceOwnerApp(context.packageName)) return false
        val component = admin(context)

        return runCatching {
            val userPkgs = suspendableUserPackages(context)
            if (plan.clearDeviceOwner) {
                if (userPkgs.isNotEmpty()) manager.setPackagesSuspended(component, userPkgs, false)
                setRestriction(manager, component, UserManager.DISALLOW_FACTORY_RESET, false)
                setRestriction(manager, component, UserManager.DISALLOW_SAFE_BOOT, false)
                setRestriction(manager, component, UserManager.DISALLOW_APPS_CONTROL, false)
                manager.setUninstallBlocked(component, context.packageName, false)
                manager.setLockTaskPackages(component, emptyArray())
                activity?.runCatching { stopLockTask() }
                updateReminderNotification(context, false, "")
                context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().clear().apply()
                manager.clearDeviceOwnerApp(context.packageName)
                return@runCatching true
            }

            setRestriction(manager, component, UserManager.DISALLOW_FACTORY_RESET, plan.disallowFactoryReset)
            setRestriction(manager, component, UserManager.DISALLOW_SAFE_BOOT, plan.disallowSafeBoot)
            setRestriction(manager, component, UserManager.DISALLOW_APPS_CONTROL, plan.disallowAppsControl)
            manager.setUninstallBlocked(component, context.packageName, plan.disallowAppsControl)

            when (plan.effectiveTier) {
                PolicyTier.PARTIAL -> {
                    if (userPkgs.isNotEmpty()) manager.setPackagesSuspended(component, userPkgs, true)
                    activity?.runCatching { stopLockTask() }
                    manager.setLockTaskPackages(component, emptyArray())
                    updateReminderNotification(
                        context,
                        true,
                        context.getString(R.string.dpc_tier_partial),
                    )
                }
                PolicyTier.FULL -> {
                    val allowed = essentialPackages(context)
                    val dialerPkg = context.packageManager
                        .resolveActivity(Intent(Intent.ACTION_DIAL), 0)?.activityInfo?.packageName
                    // Pre-lock safety check: abort FULL Lock Task if Dialer or Settings cannot be whitelisted.
                    if (dialerPkg == null || !allowed.contains(dialerPkg)) return@runCatching false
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
                    activity?.runCatching { startLockTask() }
                    updateReminderNotification(
                        context,
                        true,
                        context.getString(R.string.dpc_tier_full),
                    )
                }
                else -> {
                    if (userPkgs.isNotEmpty()) manager.setPackagesSuspended(component, userPkgs, false)
                    activity?.runCatching { stopLockTask() }
                    manager.setLockTaskPackages(component, emptyArray())
                    updateReminderNotification(context, false, "")
                }
            }
            true
        }.getOrDefault(false)
    }
}
