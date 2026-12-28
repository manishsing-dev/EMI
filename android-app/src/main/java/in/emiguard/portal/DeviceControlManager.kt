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

    /**
     * Probes real OS and permission capabilities for honest device readiness reporting.
     * Never reports unverified or simulated capabilities as true.
     */
    fun probeCapabilities(context: Context, verifiedCorporateAssignment: Boolean = false): org.json.JSONObject {
        val manager = dpm(context)
        val isOwner = runCatching { manager.isDeviceOwnerApp(context.packageName) }.getOrDefault(false)
        val lockPermitted = isOwner && runCatching { manager.isLockTaskPermitted(context.packageName) }.getOrDefault(false)
        val nm = context.getSystemService(NotificationManager::class.java)
        val notificationsEnabled = nm?.areNotificationsEnabled() == true
        val alarmChannelReady = notificationsEnabled &&
            nm?.getNotificationChannel("emiguard_local_ring")?.importance != NotificationManager.IMPORTANCE_NONE
        val locGranted = DeviceLocationHelper.hasPermission(context)
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? android.location.LocationManager
        val gpsEnabled = runCatching { lm?.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER) == true }.getOrDefault(false)
        val netEnabled = runCatching { lm?.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER) == true }.getOrDefault(false)
        val pm = context.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
        val batteryExempt = runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) == true }.getOrDefault(false)
        val protection = readProtectionEvidence(manager, admin(context), isOwner)
        return org.json.JSONObject()
            .put("device_owner_active", isOwner)
            .put("adb_blocked", protection.getValue("adb_blocked").active)
            .put("safe_boot_blocked", protection.getValue("safe_boot_blocked").active)
            .put("factory_reset_blocked", protection.getValue("factory_reset_blocked").active)
            .put("frp_policy_active", protection.getValue("frp_policy_active").active)
            .put("device_capability_inspector", DeviceCapabilityInspector.collect(context, isOwner, protection.getValue("frp_policy_active")))
            .put("protection_probe_status", org.json.JSONObject().apply {
                protection.forEach { (key, value) -> put(key, value.name) }
            })
            .put("lock_task_permitted", lockPermitted)
            .put("wipe_supported", isOwner && BuildConfig.IS_CORPORATE_MDM)
            .put("ring_notifications_enabled", notificationsEnabled)
            .put("ring_alarm_channel_ready", alarmChannelReady)
            .put("location_permission_granted", locGranted)
            .put("location_gps_enabled", gpsEnabled)
            .put("location_network_enabled", netEnabled)
            .put("battery_optimization_exempt", batteryExempt)
            .put("background_sync_ready", isOwner || batteryExempt)
            .put("amapi_linked", false)
            .apply {
                // Consumer builds never participate in corporate recovery readiness.
                if (BuildConfig.IS_CORPORATE_MDM) {
                    put("corporate_recovery_readiness", CorporateRecoveryPolicy.readiness(
                        isCorporateBuild = true,
                        verifiedCorporateAssignment = verifiedCorporateAssignment,
                        isDeviceOwner = isOwner,
                        apiSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R,
                        frpEvidence = protection.getValue("frp_policy_active"),
                    ).name)
                }
            }
    }

    /**
     * Query the admin's real restriction bundle and enterprise FRP presence.
     * The latter says nothing about whether a hardware recovery wipe is blocked.
     */
    private fun readProtectionEvidence(
        manager: DevicePolicyManager,
        component: ComponentName,
        owner: Boolean,
    ): Map<String, ProtectionEvidence> {
        val restrictions = if (owner) runCatching { manager.getUserRestrictions(component) } else null
        fun restriction(key: String) = DeviceProtectionChecks.observe(owner) {
            checkNotNull(restrictions).getOrThrow().getBoolean(key)
        }
        return linkedMapOf(
            "adb_blocked" to restriction(UserManager.DISALLOW_DEBUGGING_FEATURES),
            "safe_boot_blocked" to restriction(UserManager.DISALLOW_SAFE_BOOT),
            "factory_reset_blocked" to restriction(UserManager.DISALLOW_FACTORY_RESET),
            "frp_policy_active" to CorporateRecoveryPolicy.observe(manager, component, owner),
        )
    }

    /** Reads actual Android OS policy state directly from DevicePolicyManager (never simulated). */
    fun readActualOsState(context: Context): Map<String, String> {
        val manager = dpm(context)
        val owner = runCatching { manager.isDeviceOwnerApp(context.packageName) }.getOrDefault(false)
        if (!owner) {
            return linkedMapOf(
                "Device Owner" to "NO (unmanaged)",
                "Uninstall blocked" to "N/A",
                "ADB debugging restricted" to "N/A",
                "Settings reset restricted" to "N/A",
                "Safe boot blocked" to "N/A",
                "Enterprise FRP policy" to "N/A",
                "Apps control blocked" to "N/A",
                "Lock task permitted" to "N/A",
                "Lock task packages" to "0",
            )
        }
        val component = admin(context)
        val evidence = readProtectionEvidence(manager, component, owner)
        val restrictions = runCatching { manager.getUserRestrictions(component) }.getOrNull()
        val uninstallBlocked = runCatching { manager.isUninstallBlocked(component, context.packageName) }.getOrDefault(false)
        val lockTaskPermitted = runCatching { manager.isLockTaskPermitted(context.packageName) }.getOrDefault(false)
        val lockTaskCount = runCatching { manager.getLockTaskPackages(component).size }.getOrDefault(0)
        return linkedMapOf(
            "Device Owner" to "YES (active)",
            "Uninstall blocked" to if (uninstallBlocked) "YES" else "NO",
            "ADB debugging restricted" to evidence.getValue("adb_blocked").label,
            "Settings reset restricted" to evidence.getValue("factory_reset_blocked").label,
            "Safe boot blocked" to evidence.getValue("safe_boot_blocked").label,
            "Enterprise FRP policy" to evidence.getValue("frp_policy_active").label,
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

    private val protectedCorePackages = setOf(
        "android",
        "com.android.systemui",
        "com.android.phone",
        "com.android.telecom",
        "com.android.server.telecom",
        "com.android.settings",
        "com.google.android.gms",
        "com.google.android.gsf",
        "com.android.providers.telephony",
        "com.android.providers.contacts",
        "com.android.providers.settings",
        "com.android.providers.media",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.documentsui",
        "com.android.captiveportallogin",
    )

    private fun suspendableUserPackages(context: Context): Array<String> {
        val keep = essentialPackages(context)
        val pm = context.packageManager
        return runCatching {
            pm.getInstalledApplications(0)
                .filter { app ->
                    !keep.contains(app.packageName) &&
                        !protectedCorePackages.contains(app.packageName) &&
                        pm.getLaunchIntentForPackage(app.packageName) != null
                }
                .map { it.packageName }
                .toTypedArray()
        }.getOrDefault(emptyArray())
    }

    private fun setPartialLockRestrictions(
        manager: DevicePolicyManager,
        component: ComponentName,
        blocked: Boolean,
    ) {
        runCatching { manager.setCameraDisabled(component, blocked) }
        runCatching { manager.setScreenCaptureDisabled(component, blocked) }
        val keys = listOf(
            UserManager.DISALLOW_INSTALL_APPS,
            UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
            UserManager.DISALLOW_UNINSTALL_APPS,
            UserManager.DISALLOW_DEBUGGING_FEATURES,
            UserManager.DISALLOW_ADD_USER,
            UserManager.DISALLOW_MODIFY_ACCOUNTS,
            UserManager.DISALLOW_USB_FILE_TRANSFER,
            UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA,
            UserManager.DISALLOW_BLUETOOTH_SHARING,
            UserManager.DISALLOW_CONFIG_TETHERING,
        )
        for (key in keys) {
            runCatching { setRestriction(manager, component, key, blocked) }
        }
    }

    private fun isAppStillSuspended(context: Context, pkg: String): Boolean = runCatching {
        val info = context.packageManager.getApplicationInfo(pkg, 0)
        (info.flags and ApplicationInfo.FLAG_SUSPENDED) != 0
    }.getOrDefault(false)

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
        // Safety Guard uses separately opted-in, server-verified corporate policy.
        // Do not automatically reapply the EMI baseline at corporate boot or provisioning.
        if (BuildConfig.IS_CORPORATE_MDM || BuildConfig.DEBUG || !EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return false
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

    /**
     * Applies granular corporate MDM Device Owner policies (default + per-device override).
     * Returns actual OS-verified state per control (unsupported features clearly marked).
     */
    @Suppress("DEPRECATION")
    fun applyCorporatePolicies(context: Context, policy: org.json.JSONObject): Map<String, String> {
        val manager = dpm(context)
        if (!manager.isDeviceOwnerApp(context.packageName)) {
            return mapOf("Device Owner" to "NO (unmanaged)")
        }
        val component = admin(context)
        val report = linkedMapOf<String, String>()
        runCatching {
            val cam = policy.optBoolean("camera_disabled", false)
            manager.setCameraDisabled(component, cam)
            report["Camera disabled"] = if (manager.getCameraDisabled(component)) "YES" else "NO"
        }.onFailure { report["Camera disabled"] = "UNSUPPORTED" }

        runCatching {
            val shot = policy.optBoolean("screenshots_disabled", false)
            manager.setScreenCaptureDisabled(component, shot)
            report["Screenshots disabled"] = if (manager.getScreenCaptureDisabled(component)) "YES" else "NO"
        }.onFailure { report["Screenshots disabled"] = "UNSUPPORTED" }

        val userRestrictionMap = linkedMapOf(
            "usb_file_transfer_disabled" to (UserManager.DISALLOW_USB_FILE_TRANSFER to "USB file transfer blocked"),
            "external_storage_disabled" to (UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA to "External storage blocked"),
            "bluetooth_sharing_disabled" to (UserManager.DISALLOW_BLUETOOTH_SHARING to "Bluetooth sharing blocked"),
            "printing_disabled" to (UserManager.DISALLOW_PRINTING to "Printing blocked"),
            "unknown_sources_disabled" to (UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES to "Unknown sources blocked"),
            "hotspot_disabled" to (UserManager.DISALLOW_CONFIG_TETHERING to "Hotspot blocked"),
            "wifi_config_disabled" to (UserManager.DISALLOW_CONFIG_WIFI to "Wi-Fi config blocked"),
            "factory_reset_disabled" to (UserManager.DISALLOW_FACTORY_RESET to "Factory reset blocked"),
            "safe_boot_disabled" to (UserManager.DISALLOW_SAFE_BOOT to "Safe boot blocked"),
            "debugging_features_disabled" to (UserManager.DISALLOW_DEBUGGING_FEATURES to "Developer options blocked"),
            "add_user_disabled" to (UserManager.DISALLOW_ADD_USER to "Adding users blocked"),
            "modify_accounts_disabled" to (UserManager.DISALLOW_MODIFY_ACCOUNTS to "Account changes blocked"),
        )
        for ((jsonKey, pair) in userRestrictionMap) {
            val (key, label) = pair
            runCatching {
                setRestriction(manager, component, key, policy.optBoolean(jsonKey, false))
            }
        }
        val active = runCatching { manager.getUserRestrictions(component) }.getOrNull()
        for ((_, pair) in userRestrictionMap) {
            val (key, label) = pair
            report[label] = if (active?.getBoolean(key) == true) "YES" else "NO"
        }

        val blocklist = policy.optJSONArray("app_blocklist")
        if (blocklist != null && blocklist.length() > 0) {
            val pkgs = (0 until blocklist.length()).mapNotNull { blocklist.optString(it).takeIf(String::isNotBlank) }.toTypedArray()
            if (pkgs.isNotEmpty()) {
                val failed = runCatching { manager.setPackagesSuspended(component, pkgs, true) }.getOrDefault(pkgs)
                report["Blocked apps"] = "${pkgs.size - failed.size}/${pkgs.size} suspended"
            }
        }

        report["Website filtering"] = "REQUIRES_MANAGED_PLAY_OR_VPN"
        val minLen = policy.optInt("password_min_length", 6).coerceIn(4, 16)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val complexity = if (minLen >= 8) DevicePolicyManager.PASSWORD_COMPLEXITY_MEDIUM
                    else DevicePolicyManager.PASSWORD_COMPLEXITY_LOW
                manager.setRequiredPasswordComplexity(complexity)
                report["Password policy"] = "min $minLen (complexity enforced)"
            } else {
                manager.setPasswordMinimumLength(component, minLen)
                report["Password policy"] = "min $minLen chars"
            }
        }.onFailure { report["Password policy"] = "UNSUPPORTED" }

        return report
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
                setPartialLockRestrictions(manager, component, false)
                manager.setUninstallBlocked(component, context.packageName, false)
                manager.setLockTaskPackages(component, emptyArray())
                activity?.runCatching { stopLockTask() }
                updateReminderNotification(context, false, "")
                EnterprisePolicyManager.clearBeforeRelease(context, manager, component)
                CorporateRecoveryPolicy.clearExistingPolicyBeforeRelease(context, manager, component)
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
                    setPartialLockRestrictions(manager, component, true)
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
                    if (BuildConfig.IS_CORPORATE_MDM) {
                        enableLocationIfDeviceOwner(context)
                    }
                    updateReminderNotification(context, true, context.getString(R.string.dpc_tier_full))
                    PolicyApplyResult(ok = true, verifiedState = "FULL_RESTRICTED")
                }
                else -> {
                    setPartialLockRestrictions(manager, component, false)
                    val failedPkgs = if (userPkgs.isNotEmpty()) {
                        manager.setPackagesSuspended(component, userPkgs, false)
                    } else emptyArray()
                    val stillSuspended = failedPkgs.filter { isAppStillSuspended(context, it) }
                    activity?.runCatching { stopLockTask() }
                    manager.setLockTaskPackages(component, emptyArray())
                    updateReminderNotification(context, false, "")
                    val lockCleared = manager.getLockTaskPackages(component).isEmpty()
                    val ok = lockCleared && stillSuspended.isEmpty()
                    PolicyApplyResult(
                        ok = ok,
                        verifiedState = if (ok) "ACTIVE_UNRESTRICTED" else "RESTORE_INCOMPLETE",
                        detail = when {
                            !lockCleared -> "Lock Task packages remained active"
                            stillSuspended.isNotEmpty() -> "Failed to unsuspend ${stillSuspended.size} pkg(s)"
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

    /**
     * Turns on the Android OS Location toggle on supported corporate-owned Device Owner devices (Android 11+)
     * when Theft / Lost-Device Recovery Mode activates. Never throws on unmanaged phones.
     */
    fun enableLocationIfDeviceOwner(context: Context): Boolean {
        if (!BuildConfig.IS_CORPORATE_MDM || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
        return runCatching {
            val manager = dpm(context)
            if (!manager.isDeviceOwnerApp(context.packageName)) return@runCatching false
            manager.setLocationEnabled(admin(context), true)
            true
        }.getOrDefault(false)
    }
}
