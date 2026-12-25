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
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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

    return listOf(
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
            reason = "Optional — foreground recovery only. No continuous tracking.",
            required = false,
            status = if (locationGranted) SetupStatus.GRANTED else SetupStatus.OPTIONAL,
            actionLabel = if (locationGranted) null else "Open Settings",
            onAction = if (locationGranted) null else openAppSettings,
        ),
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
    val allRequiredReady = items.filter { it.required }.all {
        it.status == SetupStatus.GRANTED || it.status == SetupStatus.MANAGED
    }

    val completedCount = items.count {
        it.status == SetupStatus.GRANTED || it.status == SetupStatus.MANAGED
    }
    val progress = if (items.isNotEmpty()) completedCount.toFloat() / items.size else 0f

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, tokens.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(64.dp)) {
                        CircularProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxSize(),
                            color = if (allRequiredReady) tokens.success else tokens.brandAccent,
                            trackColor = tokens.subtleSurface,
                            strokeWidth = 6.dp,
                        )
                        Text(
                            "$completedCount/${items.size}",
                            style = MaterialTheme.typography.titleSmall,
                        )
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Device Setup & Permissions", style = MaterialTheme.typography.titleMedium)
                        Text(
                            if (allRequiredReady) "All required permissions are ready."
                            else "Complete the one-time permissions below.",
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
                            items.firstOrNull { it.onAction != null }?.onAction?.invoke()
                        }
                    },
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    Text("Enable All Permissions")
                }
            }
        }
        items(items) { row ->
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(row.title, style = MaterialTheme.typography.titleSmall)
                        Text(row.reason, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            "${if (row.required) "Required" else "Optional"} · ${row.status.label}",
                            style = MaterialTheme.typography.labelMedium,
                            color = when (row.status) {
                                SetupStatus.GRANTED, SetupStatus.MANAGED -> tokens.success
                                SetupStatus.ACTION_REQUIRED, SetupStatus.FAILED -> tokens.warning
                                else -> MaterialTheme.colorScheme.onSurfaceVariant
                            },
                        )
                    }
                    if (row.actionLabel != null && row.onAction != null) {
                        OutlinedButton(onClick = row.onAction, modifier = Modifier.padding(start = 8.dp)) {
                            Text(row.actionLabel)
                        }
                    }
                }
            }
        }
    }
}
