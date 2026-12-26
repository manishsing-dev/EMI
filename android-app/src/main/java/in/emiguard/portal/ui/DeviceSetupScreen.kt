package `in`.emiguard.portal.ui

import android.Manifest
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
import `in`.emiguard.portal.DeviceControlManager
import `in`.emiguard.portal.DeviceHealthCollector
import `in`.emiguard.portal.EmiguardDeviceAdminReceiver

internal enum class SetupStatus(val label: String) {
    GRANTED("Granted"),
    MANAGED("Managed by organization"),
    ACTION_REQUIRED("Action required"),
    OPTIONAL("Optional"),
    NOT_CONFIGURED("Not configured"),
    UNSUPPORTED("Unsupported"),
    FAILED("Verification failed"),
}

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
    val isOwner = DeviceControlManager.isDeviceOwner(context)
    val health = DeviceHealthCollector.collect(context)
    val screenLockOk = health.optBoolean("screen_lock_compliant", false)
    val encrypted = health.optBoolean("encryption_compliant", false)
    val online = readInternetReadiness(context)
    val cameraGranted = context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    val locationGranted = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
        context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val notificationsEnabled = context.getSystemService(android.app.NotificationManager::class.java)?.areNotificationsEnabled() == true
    val runtimeNotificationGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    val alertsAllowed = notificationsEnabled && runtimeNotificationGranted
    val enrolled = EmiguardDeviceAdminReceiver.enrolledAgreement(context) != null
    val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
    val lastAttempt = prefs.getLong("last_bg_sync_at", 0L)
    val lastSuccess = prefs.getLong("last_successful_sync", 0L)
    val lastFailure = lastAttempt > lastSuccess && !prefs.getString("last_bg_sync_error", null).isNullOrBlank()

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
            status = if (isOwner) SetupStatus.MANAGED else SetupStatus.ACTION_REQUIRED,
        ) else null,
        if (BuildConfig.IS_CORPORATE_MDM) SetupChecklistItem(
            title = "Company Asset Identity",
            reason = "Links this handset to the assigned company asset.",
            required = true,
            status = if (enrolled) SetupStatus.GRANTED else SetupStatus.NOT_CONFIGURED,
            actionLabel = if (enrolled) null else "Verify",
            onAction = if (enrolled) null else onRefresh,
        ) else null,
        SetupChecklistItem(
            title = "Notifications",
            reason = "Shows recovery alerts and sync status.",
            required = BuildConfig.IS_CORPORATE_MDM,
            status = if (alertsAllowed) {
                SetupStatus.GRANTED
            } else {
                SetupStatus.ACTION_REQUIRED
            },
            actionLabel = if (alertsAllowed) null else if (runtimeNotificationGranted) "Open settings" else "Allow",
            onAction = if (alertsAllowed) null else if (runtimeNotificationGranted) openAppSettings else onRequestNotifications,
        ),
        SetupChecklistItem(
            title = "Network Connectivity",
            reason = when (online) {
                InternetReadiness.VALIDATED -> "Android confirms internet access. The server status is checked separately."
                InternetReadiness.UNVALIDATED -> "A network is connected, but internet access is not verified."
                InternetReadiness.OFFLINE -> "No active network. Connect to Wi-Fi or mobile data."
            },
            required = true,
            status = if (online == InternetReadiness.VALIDATED) SetupStatus.GRANTED else SetupStatus.ACTION_REQUIRED,
            actionLabel = if (online == InternetReadiness.VALIDATED) null else "Retry",
            onAction = if (online == InternetReadiness.VALIDATED) null else onRefresh,
        ),
        SetupChecklistItem(
            title = "Device Security Compliance",
            reason = "Checks screen lock and device encryption.",
            required = BuildConfig.IS_CORPORATE_MDM,
            status = when {
                screenLockOk && encrypted -> SetupStatus.GRANTED
                !screenLockOk || !encrypted -> SetupStatus.ACTION_REQUIRED
                else -> SetupStatus.FAILED
            },
            actionLabel = if (screenLockOk && encrypted) null else "Open Settings",
            onAction = if (screenLockOk && encrypted) null else {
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
                lastSuccess > 0L -> "A previous background check succeeded."
                else -> "Waiting for a successful background check."
            },
            required = BuildConfig.IS_CORPORATE_MDM,
            status = when { !enrolled -> SetupStatus.NOT_CONFIGURED; lastFailure -> SetupStatus.FAILED; lastSuccess > 0L -> SetupStatus.GRANTED; else -> SetupStatus.NOT_CONFIGURED },
            actionLabel = if (enrolled) "Refresh" else null,
            onAction = if (enrolled) onRefresh else null,
        ),
        SetupChecklistItem(
            title = "Camera (QR Scanning)",
            reason = "Optional — only used when scanning enrollment QR codes.",
            required = false,
            status = if (cameraGranted) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
            actionLabel = if (cameraGranted) null else "Open Settings",
            onAction = if (cameraGranted) null else openAppSettings,
        ),
        SetupChecklistItem(
            title = "Location (Lost-Device Recovery)",
            reason = "Optional for a recovery request you approve while using the app. Not needed for routine use.",
            required = false,
            status = if (locationGranted) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
            actionLabel = if (locationGranted) null else "Open Settings",
            onAction = if (locationGranted) null else openAppSettings,
        ),
        if (BuildConfig.IS_CORPORATE_MDM && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) SetupChecklistItem(
            title = "Background location",
            reason = "Not requested here. Recovery requests use the existing approval and operating-system permission flow.",
            required = false,
            status = if (context.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED)
                SetupStatus.GRANTED else SetupStatus.OPTIONAL,
        ) else null,
        run {
            val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as? android.os.PowerManager
            val batteryExempt = runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) == true }.getOrDefault(false)
            SetupChecklistItem(
                title = "Background Activity (Unrestricted Battery)",
                reason = "Optional Android power setting; delivery can still be delayed by the operating system.",
                required = false,
                status = if (batteryExempt) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
                actionLabel = if (batteryExempt) null else "Allow",
                onAction = if (batteryExempt) null else {
                    {
                        val requestIntent = Intent(
                            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:${context.packageName}"),
                        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        val fallbackIntent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runCatching { context.startActivity(requestIntent) }
                            .onFailure { runCatching { context.startActivity(fallbackIntent) } }
                            .onFailure { openAppSettings() }
                    }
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
    val items = remember(revision, network, notificationsGranted, onRequestNotifications, onRefresh) {
        buildDeviceSetupChecklist(context, notificationsGranted, onRequestNotifications, onRefresh)
    }
    val requiredItems = items.filter { it.required }
    val optionalItems = items.filterNot { it.required }
    val requiredReadyCount = requiredItems.count {
        it.status == SetupStatus.GRANTED || it.status == SetupStatus.MANAGED
    }
    val allRequiredReady = requiredReadyCount == requiredItems.size
    val targetProgress = if (requiredItems.isNotEmpty()) requiredReadyCount.toFloat() / requiredItems.size else 1f
    val animatedProgress by animateFloatAsState(targetProgress, tween(450), label = "setup-progress")
    val nextAction = requiredItems.firstOrNull {
        it.status != SetupStatus.GRANTED && it.status != SetupStatus.MANAGED && it.onAction != null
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
                                if (allRequiredReady) "All required checks currently pass."
                                else "${requiredItems.size - requiredReadyCount} required check(s) still need attention.",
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

        if (optionalItems.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
                    EmiSectionHeader("Optional permissions")
                    Text(
                        "Review these when needed. They are not counted toward required checks.",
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
    val isDone = row.status == SetupStatus.GRANTED || row.status == SetupStatus.MANAGED
    val needsAction = row.status == SetupStatus.ACTION_REQUIRED || row.status == SetupStatus.FAILED || (row.required && row.status == SetupStatus.NOT_CONFIGURED)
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
