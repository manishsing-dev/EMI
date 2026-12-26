package `in`.emiguard.portal.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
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
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
    val online = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    val cameraGranted = context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    val locationGranted = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
        context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val enrolled = EmiguardDeviceAdminReceiver.enrolledAgreement(context) != null

    val openAppSettings: () -> Unit = {
        runCatching {
            context.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
    }

    return listOfNotNull(
        SetupChecklistItem(
            title = "Android Enterprise Enrollment",
            reason = "Required for company-owned Device Owner protection.",
            required = true,
            status = if (isOwner) SetupStatus.MANAGED else SetupStatus.ACTION_REQUIRED,
        ),
        SetupChecklistItem(
            title = "Company Asset Identity",
            reason = "Links this handset to the assigned company asset.",
            required = true,
            status = if (enrolled) SetupStatus.GRANTED else SetupStatus.NOT_CONFIGURED,
            actionLabel = if (enrolled) null else "Verify",
            onAction = if (enrolled) null else onRefresh,
        ),
        SetupChecklistItem(
            title = "Notifications",
            reason = "Shows recovery alerts and sync status.",
            required = true,
            status = if (notificationsGranted || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                SetupStatus.GRANTED
            } else {
                SetupStatus.ACTION_REQUIRED
            },
            actionLabel = if (notificationsGranted || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) null else "Allow",
            onAction = if (notificationsGranted || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) null else onRequestNotifications,
        ),
        SetupChecklistItem(
            title = "Network Connectivity",
            reason = "Needed to receive commands and report device state.",
            required = true,
            status = if (online) SetupStatus.GRANTED else SetupStatus.ACTION_REQUIRED,
            actionLabel = if (online) null else "Retry",
            onAction = if (online) null else onRefresh,
        ),
        SetupChecklistItem(
            title = "Device Security Compliance",
            reason = "Checks screen lock and device encryption.",
            required = true,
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
            reason = "Keeps status up to date when the app is closed.",
            required = true,
            status = if (enrolled) SetupStatus.GRANTED else SetupStatus.NOT_CONFIGURED,
            actionLabel = if (enrolled) "App Settings" else null,
            onAction = if (enrolled) openAppSettings else null,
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
            reason = if (BuildConfig.IS_CORPORATE_MDM) {
                "Enable Location so company admins can recover lost corporate devices."
            } else {
                "Optional — foreground recovery only. No continuous tracking."
            },
            required = false,
            status = if (locationGranted) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
            actionLabel = if (locationGranted) null else "Open Settings",
            onAction = if (locationGranted) null else openAppSettings,
        ),
        if (BuildConfig.IS_CORPORATE_MDM && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val bgLocGranted = context.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
            SetupChecklistItem(
                title = "Location (Allow All the Time)",
                reason = "Corporate asset recovery — select 'Allow all the time' in App Permissions.",
                required = false,
                status = if (bgLocGranted) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
                actionLabel = if (bgLocGranted) null else "Open Permissions",
                onAction = if (bgLocGranted) null else openAppSettings,
            )
        } else null,
        run {
            val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as? android.os.PowerManager
            val batteryExempt = runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) == true }.getOrDefault(false)
            SetupChecklistItem(
                title = "Background Activity (Unrestricted Battery)",
                reason = "Lets EMIGuard receive push alerts and device commands reliably without opening the app.",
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
    val items = buildDeviceSetupChecklist(context, notificationsGranted, onRequestNotifications, onRefresh)
    val requiredItems = items.filter { it.required }
    val optionalItems = items.filterNot { it.required }
    val requiredReadyCount = requiredItems.count {
        it.status == SetupStatus.GRANTED || it.status == SetupStatus.MANAGED
    }
    val allRequiredReady = requiredReadyCount == requiredItems.size
    val targetProgress = if (requiredItems.isNotEmpty()) requiredReadyCount.toFloat() / requiredItems.size else 1f
    val animatedProgress by animateFloatAsState(targetProgress, tween(450), label = "setup-progress")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(EmiRadius.xl),
                color = if (allRequiredReady) tokens.successSoft else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (allRequiredReady) tokens.success.copy(alpha = 0.35f) else tokens.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(66.dp)) {
                        CircularProgressIndicator(
                            progress = { animatedProgress },
                            modifier = Modifier.fillMaxSize(),
                            color = if (allRequiredReady) tokens.success else tokens.brandAccent,
                            trackColor = if (allRequiredReady) tokens.success.copy(alpha = 0.16f) else tokens.subtleSurface,
                            strokeWidth = 6.dp,
                            strokeCap = StrokeCap.Round,
                        )
                        Text(
                            "$requiredReadyCount/${requiredItems.size}",
                            style = MaterialTheme.typography.titleSmall,
                            color = if (allRequiredReady) tokens.success else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            if (allRequiredReady) "Device Ready" else "Device Setup & Permissions",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            if (allRequiredReady) "All required protections and sync checks are active."
                            else "${requiredItems.size - requiredReadyCount} required check(s) left before handover.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        if (!allRequiredReady) {
            item {
                Button(
                    onClick = {
                        if (!notificationsGranted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            onRequestNotifications()
                        } else {
                            requiredItems.firstOrNull {
                                it.status != SetupStatus.GRANTED && it.status != SetupStatus.MANAGED && it.onAction != null
                            }?.onAction?.invoke()
                        }
                    },
                    shape = RoundedCornerShape(EmiRadius.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) {
                    Text("Fix Next Required Item", style = MaterialTheme.typography.labelLarge)
                }
            }
        }

        item { EmiSectionHeader("Required checks ($requiredReadyCount/${requiredItems.size})") }
        items(requiredItems, key = { it.title }) { row ->
            SetupChecklistRowCard(row = row, tokens = tokens)
        }

        if (optionalItems.isNotEmpty()) {
            item { EmiSectionHeader("Optional permissions") }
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
    val needsAction = row.status == SetupStatus.ACTION_REQUIRED || row.status == SetupStatus.FAILED
    val tone = when {
        isDone -> EmiBadgeTone.SUCCESS
        needsAction -> EmiBadgeTone.WARNING
        else -> EmiBadgeTone.NEUTRAL
    }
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
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier.size(34.dp).clip(CircleShape).background(iconBg),
                    contentAlignment = Alignment.Center,
                ) {
                    EmiIcon(
                        kind = if (isDone) EmiIconKind.CHECK else if (needsAction) EmiIconKind.WARNING else EmiIconKind.INFO,
                        tint = iconFg,
                        size = 16.dp,
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(row.title, style = MaterialTheme.typography.titleSmall)
                    Text(row.reason, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EmiStatusIndicator(label = row.status.label, tone = tone, tokens = tokens)
                if (row.actionLabel != null && row.onAction != null) {
                    if (needsAction) {
                        FilledTonalButton(
                            onClick = row.onAction,
                            shape = RoundedCornerShape(EmiRadius.pill),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                            modifier = Modifier.defaultMinSize(minHeight = 40.dp),
                        ) { Text(row.actionLabel, style = MaterialTheme.typography.labelMedium) }
                    } else {
                        OutlinedButton(
                            onClick = row.onAction,
                            shape = RoundedCornerShape(EmiRadius.pill),
                            border = BorderStroke(1.dp, tokens.border),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                            modifier = Modifier.defaultMinSize(minHeight = 40.dp),
                        ) { Text(row.actionLabel, style = MaterialTheme.typography.labelMedium) }
                    }
                }
            }
        }
    }
}