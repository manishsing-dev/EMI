package `in`.emiguard.portal.ui

import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import `in`.emiguard.portal.BuildConfig
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.EmiguardDeviceAdminReceiver

internal data class SetupChecklistItem(
    val title: String,
    val reason: String,
    val required: Boolean,
    val status: SetupStatus,
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null,
)

internal fun buildDeviceSetupChecklist(
    context: Context,
    notificationsGranted: Boolean,
    onRequestNotifications: () -> Unit,
    onRefresh: () -> Unit,
): List<SetupChecklistItem> {
    val isOwner = runCatching {
        context.getSystemService(DevicePolicyManager::class.java)?.isDeviceOwnerApp(context.packageName)
    }.getOrNull()
    val screenLockOk = runCatching {
        context.getSystemService(android.app.KeyguardManager::class.java)?.isDeviceSecure
    }.getOrNull()
    val encrypted = runCatching {
        context.getSystemService(DevicePolicyManager::class.java)?.storageEncryptionStatus?.let {
            it == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE ||
                it == DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_PER_USER
        }
    }.getOrNull()
    val online = readInternetReadiness(context)
    // Inspect our own manifest/runtime state only. Never request a permission as a side effect.
    val declared = runCatching {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
            .requestedPermissions?.toSet().orEmpty()
    }.getOrNull()
    fun hasPermission(name: String): Boolean? = runCatching {
        context.checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED
    }.getOrNull()
    fun hasFeature(name: String): Boolean? = runCatching {
        context.packageManager.hasSystemFeature(name)
    }.getOrNull()
    fun declaredPermission(name: String): Boolean? = declared?.contains(name)
    val camera = permissionReadiness(declaredPermission(Manifest.permission.CAMERA),
        hasFeature(PackageManager.FEATURE_CAMERA_ANY), hasPermission(Manifest.permission.CAMERA))
    val fine = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
    val coarse = hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
    val location = permissionReadiness(
        declared?.let { Manifest.permission.ACCESS_FINE_LOCATION in it || Manifest.permission.ACCESS_COARSE_LOCATION in it },
        hasFeature(PackageManager.FEATURE_LOCATION),
        if (fine == true || coarse == true) true else if (fine == false && coarse == false) false else null,
    )
    val notificationsEnabled = runCatching {
        context.getSystemService(android.app.NotificationManager::class.java)?.areNotificationsEnabled()
    }.getOrNull()
    val runtimeNotificationGranted = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) true
        else hasPermission(Manifest.permission.POST_NOTIFICATIONS)
    val alerts = notificationReadiness(runtimeNotificationGranted, notificationsEnabled)
    val enrolled = EmiguardDeviceAdminReceiver.enrolledAgreement(context) != null
    val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
    val lastAttempt = prefs.getLong("last_bg_sync_at", 0L)
    val lastSuccess = prefs.getLong("last_successful_sync", 0L)
    val lastFailure = lastAttempt > lastSuccess && !prefs.getString("last_bg_sync_error", null).isNullOrBlank()
    val syncStatus = priorSyncReadiness(enrolled, lastAttempt, lastSuccess, lastFailure, System.currentTimeMillis())
    val securityStatus = when {
        screenLockOk == false || encrypted == false -> SetupStatus.ACTION_REQUIRED
        screenLockOk == null || encrypted == null -> SetupStatus.UNVERIFIED
        else -> SetupStatus.OBSERVED
    }

    val openAppSettings: () -> Unit = {
        runCatching {
            context.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
    }

    return listOfNotNull(
        if (BuildConfig.IS_CORPORATE_MDM) SetupChecklistItem(
            title = "Android Enterprise Enrollment",
            reason = "Required for company-owned Device Owner protection.",
            required = true,
            status = when (isOwner) { true -> SetupStatus.MANAGED; false -> SetupStatus.ACTION_REQUIRED; null -> SetupStatus.UNVERIFIED },
        ) else null,
        if (BuildConfig.IS_CORPORATE_MDM) SetupChecklistItem(
            title = "Company Asset Identity",
            reason = "Local enrollment reference. The company assignment and employee notice must be confirmed separately by IT.",
            required = true,
            status = if (enrolled) SetupStatus.OBSERVED else SetupStatus.NOT_CONFIGURED,
            actionLabel = if (enrolled) null else "Verify",
            onAction = if (enrolled) null else onRefresh,
        ) else null,
        SetupChecklistItem(
            title = "Notifications",
            reason = "Shows recovery alerts and sync status.",
            required = BuildConfig.IS_CORPORATE_MDM,
            status = alerts,
            actionLabel = if (runtimeNotificationGranted == false) "Review permission" else "Manage in settings",
            onAction = if (runtimeNotificationGranted == false) onRequestNotifications else openAppSettings,
        ),
        SetupChecklistItem(
            title = "Network Connectivity",
            reason = when (online) {
                InternetReadiness.VALIDATED -> "Android confirms internet access. The server status is checked separately."
                InternetReadiness.UNVALIDATED -> "A network is connected, but internet access is not verified."
                InternetReadiness.OFFLINE -> "No active network. Connect to Wi-Fi or mobile data."
            },
            required = true,
            status = if (online == InternetReadiness.VALIDATED) SetupStatus.OBSERVED else SetupStatus.ACTION_REQUIRED,
            actionLabel = if (online == InternetReadiness.VALIDATED) null else "Retry",
            onAction = if (online == InternetReadiness.VALIDATED) null else onRefresh,
        ),
        SetupChecklistItem(
            title = "Device Security Compliance",
            reason = "Checks screen lock and device encryption.",
            required = BuildConfig.IS_CORPORATE_MDM,
            status = securityStatus,
            actionLabel = if (securityStatus.isReady()) null else "Open Settings",
            onAction = if (securityStatus.isReady()) null else {
                {
                    runCatching {
                        context.startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    }
                }
            },
        ),
        SetupChecklistItem(
            title = "Background Sync Readiness",
            reason = when {
                lastFailure -> "The last background check failed. Retry when connected."
                syncStatus == SetupStatus.STALE -> "The last successful check is older than 30 minutes. Refresh to review current status."
                syncStatus == SetupStatus.UNVERIFIED -> "The last check time could not be verified."
                lastSuccess > 0L -> "A recent background check succeeded. This does not prove delivery of commands."
                else -> "Waiting for a successful background check."
            },
            required = BuildConfig.IS_CORPORATE_MDM,
            status = syncStatus,
            actionLabel = if (enrolled) "Refresh" else null,
            onAction = if (enrolled) onRefresh else null,
        ),
        SetupChecklistItem(
            title = "Camera (QR Scanning)",
            reason = "Optional — only used when scanning enrollment QR codes. An app permission does not override company camera restrictions.",
            required = false,
            status = camera,
            actionLabel = if (camera in setOf(SetupStatus.UNSUPPORTED, SetupStatus.NOT_REQUESTED)) null else "Manage in settings",
            onAction = if (camera in setOf(SetupStatus.UNSUPPORTED, SetupStatus.NOT_REQUESTED)) null else openAppSettings,
        ),
        SetupChecklistItem(
            title = "Location (Lost-Device Recovery)",
            reason = "Optional for a recovery request you approve while using the app. This permission is not consent to a request.",
            required = false,
            status = location,
            actionLabel = if (location in setOf(SetupStatus.UNSUPPORTED, SetupStatus.NOT_REQUESTED)) null else "Manage in settings",
            onAction = if (location in setOf(SetupStatus.UNSUPPORTED, SetupStatus.NOT_REQUESTED)) null else openAppSettings,
        ),
        if (BuildConfig.IS_CORPORATE_MDM && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) SetupChecklistItem(
            title = "Background location",
            reason = "Not requested here. Recovery requests use the existing approval and operating-system permission flow.",
            required = false,
            status = permissionReadiness(declaredPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION),
                hasFeature(PackageManager.FEATURE_LOCATION), hasPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)),
        ) else null,
        SetupChecklistItem(
            title = "Photos, files & microphone",
            reason = "Not needed for this setup. Check Android app permissions for the current installed build.",
            required = false,
            status = when {
                declared == null -> SetupStatus.UNVERIFIED
                declared.none { it == "android.permission.RECORD_AUDIO" ||
                    it == "android.permission.READ_EXTERNAL_STORAGE" ||
                    it == "android.permission.WRITE_EXTERNAL_STORAGE" ||
                    it == "android.permission.MANAGE_EXTERNAL_STORAGE" ||
                    it.startsWith("android.permission.READ_MEDIA_") } -> SetupStatus.NOT_REQUESTED
                else -> SetupStatus.UNVERIFIED
            },
        ),
        run {
            val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as? android.os.PowerManager
            val batteryExempt = runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) }.getOrNull()
            SetupChecklistItem(
                title = "Background Activity (Unrestricted Battery)",
                reason = "Optional Android power setting; delivery can still be delayed by the operating system.",
                required = false,
                status = when (batteryExempt) { true -> SetupStatus.OBSERVED; false -> SetupStatus.NOT_GRANTED; null -> SetupStatus.UNVERIFIED },
                actionLabel = "Review Android settings",
                onAction = {
                    runCatching {
                        context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    }.onFailure { openAppSettings() }
                },
            )
        },
    )
}

@Composable
internal fun DeviceSetupScreen(
    themeMode: EmiThemeMode,
    notificationsGranted: Boolean,
    onRequestNotifications: () -> Unit,
    onRefresh: () -> Unit,
) {
    val context = LocalContext.current
    val tokens = emiTokens(themeMode)
    val owner = LocalLifecycleOwner.current
    val network = rememberInternetReadiness()
    var revision by remember { mutableIntStateOf(0) }
    DisposableEffect(owner, context) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) revision++ }
        owner.lifecycle.addObserver(observer)
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key in setOf("last_successful_sync", "last_bg_sync_at", "last_bg_sync_error")) revision++
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        onDispose {
            owner.lifecycle.removeObserver(observer)
            prefs.unregisterOnSharedPreferenceChangeListener(listener)
        }
    }
    LaunchedEffect(owner) {
        while (true) {
            kotlinx.coroutines.delay(30_000)
            if (owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) revision++
        }
    }
    val items = remember(revision, network, notificationsGranted, onRequestNotifications, onRefresh) {
        buildDeviceSetupChecklist(context, notificationsGranted, onRequestNotifications, onRefresh)
    }
    val requiredItems = items.filter { it.required }
    val optionalItems = items.filterNot { it.required }
    val requiredReadyCount = requiredItems.count {
        it.status.isReady()
    }
    val allRequiredReady = requiredReadyCount == requiredItems.size
    val targetProgress = if (requiredItems.isNotEmpty()) requiredReadyCount.toFloat() / requiredItems.size else 1f
    val animatedProgress by animateFloatAsState(targetProgress, tween(450), label = "setup-progress")
    val nextAction = requiredItems.firstOrNull {
        !it.status.isReady() && it.onAction != null
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = EmiSpacing.md, vertical = EmiSpacing.md),
        verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(EmiRadius.lg),
                color = if (allRequiredReady) tokens.successSoft else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (allRequiredReady) tokens.success.copy(alpha = 0.35f) else tokens.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(EmiSpacing.md),
                    verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
                    ) {
                        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(EmiSpacing.minTouchTarget + EmiSpacing.md)) {
                            CircularProgressIndicator(
                                progress = { animatedProgress },
                                modifier = Modifier.fillMaxSize(),
                                color = if (allRequiredReady) tokens.success else tokens.brandAccent,
                                trackColor = if (allRequiredReady) tokens.success.copy(alpha = 0.16f) else tokens.subtleSurface,
                                strokeWidth = EmiSpacing.xs,
                                strokeCap = StrokeCap.Round,
                            )
                            Text(
                                "$requiredReadyCount/${requiredItems.size}",
                                style = MaterialTheme.typography.titleSmall,
                                color = if (allRequiredReady) tokens.success else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
                            Text(
                                "Device Setup & Permissions",
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                if (allRequiredReady) "All required local checks currently pass."
                                else "${requiredItems.size - requiredReadyCount} required local check(s) still need attention.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    if (!allRequiredReady && nextAction != null) {
                        Button(
                            onClick = { nextAction.onAction?.invoke() },
                            shape = RoundedCornerShape(EmiRadius.md),
                            modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
                        ) {
                            Text("Review: ${nextAction.title}", style = MaterialTheme.typography.labelLarge)
                        }
                    }
                    OutlinedButton(
                        onClick = { revision++; onRefresh() },
                        modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
                        shape = RoundedCornerShape(EmiRadius.md),
                    ) {
                        EmiIcon(EmiIconKind.REFRESH, MaterialTheme.colorScheme.primary, 16.dp)
                        Spacer(Modifier.width(EmiSpacing.sm))
                        Text("Refresh checks")
                    }
                }
            }
        }

        item { EmiSectionHeader("Required checks ($requiredReadyCount/${requiredItems.size})") }
        items(requiredItems, key = { it.title }) { row ->
            SetupChecklistRowCard(row = row, tokens = tokens)
        }

        if (BuildConfig.IS_CORPORATE_MDM) {
            item {
                SetupChecklistRowCard(
                    row = SetupChecklistItem(
                        title = "Company notice & consent",
                        reason = "Not verified by these local checks. A granted app permission or a managed phone does not mean you accepted a notice or approved a particular recovery request. Contact company support to review your current notice.",
                        required = false,
                        status = SetupStatus.UNVERIFIED,
                    ),
                    tokens = tokens,
                )
            }
        }

        if (optionalItems.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
                    EmiSectionHeader("Optional permissions")
                    Text(
                        "Review or revoke optional permissions in Android settings. They are not counted toward required checks. Company policies and employee consent are separate from app permissions.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            items(optionalItems, key = { it.title }) { row ->
                SetupChecklistRowCard(row = row, tokens = tokens)
            }
        }
    }
}

@Composable
private fun SetupChecklistRowCard(
    row: SetupChecklistItem,
    tokens: EmiSemanticColors,
) {
    val isDone = row.status.isReady()
    val needsAction = row.status == SetupStatus.ACTION_REQUIRED || row.status == SetupStatus.FAILED ||
        (row.required && row.status in setOf(SetupStatus.NOT_CONFIGURED, SetupStatus.NOT_GRANTED, SetupStatus.UNVERIFIED, SetupStatus.STALE, SetupStatus.UNSUPPORTED))
    val iconBg = when {
        isDone -> tokens.successSoft
        needsAction -> tokens.warningSoft
        else -> tokens.subtleSurface
    }
    val iconFg = when {
        isDone -> tokens.success
        needsAction -> tokens.warning
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, if (needsAction) tokens.warning.copy(alpha = 0.45f) else tokens.border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.md), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
            ) {
                Box(
                    modifier = Modifier.size(EmiSpacing.xxl + EmiSpacing.xs).clip(CircleShape).background(iconBg),
                    contentAlignment = Alignment.Center,
                ) {
                    EmiIcon(
                        kind = if (isDone) EmiIconKind.CHECK else if (needsAction) EmiIconKind.WARNING else EmiIconKind.INFO,
                        tint = iconFg,
                        size = 16.dp,
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
                    Text(row.title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.semantics { heading() })
                    Text(
                        row.status.label,
                        style = MaterialTheme.typography.labelMedium,
                        color = iconFg,
                    )
                    Text(row.reason, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (row.actionLabel != null && row.onAction != null) {
                Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
                    if (needsAction) {
                        FilledTonalButton(
                            onClick = row.onAction,
                            shape = RoundedCornerShape(EmiRadius.md),
                            contentPadding = PaddingValues(horizontal = EmiSpacing.lg, vertical = EmiSpacing.sm),
                            modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget),
                        ) { Text(row.actionLabel, style = MaterialTheme.typography.labelMedium) }
                    } else {
                        OutlinedButton(
                            onClick = row.onAction,
                            shape = RoundedCornerShape(EmiRadius.md),
                            border = BorderStroke(1.dp, tokens.border),
                            contentPadding = PaddingValues(horizontal = EmiSpacing.lg, vertical = EmiSpacing.sm),
                            modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget),
                        ) { Text(row.actionLabel, style = MaterialTheme.typography.labelMedium) }
                    }
                }
            }
        }
    }
}
