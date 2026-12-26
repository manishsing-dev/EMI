package `in`.emiguard.portal.ui

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import `in`.emiguard.portal.*
import java.text.DateFormat
import java.util.Date

/**
 * Stripped-down single-screen UI for the dedicated spare-handset QA build ONLY
 * (`BuildConfig.IS_HARDWARE_QA_BUILD == true`).
 * Normal Customer APKs keep the full dashboard; this build shows only live OS status,
 * permissions, and the mandatory Recovery / Unlock check. Remote Lock / Unlock commands
 * arrive from the Admin Web panel via FCM push and DeviceSyncJobService.
 */
@Composable
internal fun QaHardwareHome(
    lastSyncMs: Long?,
    busy: Boolean,
    onSyncNow: () -> Unit,
    onRequestNotifications: () -> Unit,
) {
    val context = LocalContext.current
    val activity = context as? Activity
    val dpm = remember { context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager }
    val admin = remember { ComponentName(context, EmiguardDeviceAdminReceiver::class.java) }
    val nm = remember { context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager }

    var osState by remember { mutableStateOf(DeviceControlManager.readActualOsState(context)) }
    var deviceAdminActive by remember { mutableStateOf(runCatching { dpm.isAdminActive(admin) }.getOrDefault(false)) }
    var locationGranted by remember { mutableStateOf(DeviceLocationHelper.hasPermission(context)) }
    var notifGranted by remember { mutableStateOf(nm.areNotificationsEnabled()) }
    var recoveryCheckNote by remember { mutableStateOf("") }
    var recoveryPassed by remember { mutableStateOf(false) }

    fun refreshLocalState() {
        osState = DeviceControlManager.readActualOsState(context)
        deviceAdminActive = runCatching { dpm.isAdminActive(admin) }.getOrDefault(false)
        locationGranted = DeviceLocationHelper.hasPermission(context)
        notifGranted = nm.areNotificationsEnabled()
    }

    val locationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { refreshLocalState() }

    val deviceAdminLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { refreshLocalState() }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { refreshLocalState() }

    val isOwner = osState["Device Owner"]?.startsWith("YES") == true
    val lockState = when {
        !isOwner -> "Unlocked"
        osState["Lock task permitted"] == "YES" -> "Fully Locked"
        osState["Settings reset restricted"] == "YES" || osState["Uninstall blocked"] == "YES" || osState["Safe boot blocked"] == "YES" -> "Partially Locked"
        else -> "Unlocked"
    }
    val lockColor = when (lockState) {
        "Fully Locked" -> MaterialTheme.colorScheme.error
        "Partially Locked" -> MaterialTheme.colorScheme.tertiary
        else -> MaterialTheme.colorScheme.primary
    }
    val lastSyncText = lastSyncMs?.let {
        DateFormat.getTimeInstance(DateFormat.MEDIUM).format(Date(it))
    } ?: "Waiting for sync"

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // Build badge
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.errorContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        "QA HARDWARE TEST BUILD",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                    Text(
                        "v${BuildConfig.VERSION_NAME} (code ${BuildConfig.VERSION_CODE}) · Last sync: $lastSyncText",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
            }

            // Status card: Device Owner + Lock State
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Device Owner", style = MaterialTheme.typography.bodyLarge)
                        Text(
                            if (isOwner) "YES" else "NO",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = if (isOwner) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        )
                    }
                    HorizontalDivider()
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Current lock state", style = MaterialTheme.typography.bodyLarge)
                        Text(
                            lockState,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = lockColor,
                        )
                    }
                }
            }

            // Permissions card
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Permissions", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)

                    QaPermissionRow(
                        label = "Device Admin",
                        granted = deviceAdminActive,
                        onRequest = {
                            val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                                .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin)
                            runCatching { deviceAdminLauncher.launch(intent) }
                        },
                    )
                    HorizontalDivider()
                    QaPermissionRow(
                        label = "Location",
                        granted = locationGranted,
                        onRequest = {
                            locationLauncher.launch(
                                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
                            )
                        },
                    )
                    HorizontalDivider()
                    QaPermissionRow(
                        label = "Notifications",
                        granted = notifGranted,
                        onRequest = {
                            if (Build.VERSION.SDK_INT >= 33) {
                                onRequestNotifications()
                            } else {
                                runCatching {
                                    context.startActivity(
                                        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                                    )
                                }
                            }
                        },
                    )
                }
            }

            // Mandatory Recovery / Unlock Check button
            Button(
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                onClick = {
                    val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
                    refreshLocalState()
                    recoveryPassed = ok
                    recoveryCheckNote = if (ok) {
                        "Recovery / Unlock check PASSED — ready for remote lock tests from Admin Web."
                    } else {
                        "Recovery / Unlock check FAILED — verify Device Owner is active."
                    }
                },
            ) {
                Text(if (recoveryPassed) "Recovery / Unlock Check Passed (Re-run)" else "Run Recovery / Unlock Check")
            }
            if (recoveryCheckNote.isNotEmpty()) {
                Text(
                    recoveryCheckNote,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (recoveryPassed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                )
            }

            // Minimal actions: Sync now + Emergency Dial 112
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(
                    modifier = Modifier.weight(1f),
                    enabled = !busy,
                    onClick = {
                        refreshLocalState()
                        onSyncNow()
                    },
                ) { Text(if (busy) "Syncing…" else "Sync now") }
                OutlinedButton(
                    modifier = Modifier.weight(1f),
                    onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"))) }
                    },
                ) { Text("Dial 112") }
            }
        }
    }
}

@Composable
private fun QaPermissionRow(label: String, granted: Boolean, onRequest: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column {
            Text(label, style = MaterialTheme.typography.bodyMedium)
            Text(
                if (granted) "Granted" else "Not Granted",
                style = MaterialTheme.typography.labelSmall,
                color = if (granted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
            )
        }
        if (!granted) {
            OutlinedButton(onClick = onRequest) { Text("Request") }
        } else {
            Text("OK", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        }
    }
}
