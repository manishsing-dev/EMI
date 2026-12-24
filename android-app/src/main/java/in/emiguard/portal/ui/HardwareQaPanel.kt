package `in`.emiguard.portal.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.*
import kotlinx.coroutines.delay

/**
 * Local-only spare-handset OS post-condition self-test panel.
 * Compiled ONLY into hardwareQaRelease (`BuildConfig.IS_HARDWARE_QA_BUILD == true`).
 * Does NOT bypass backend eligibility rules, SQL checks, or real customer agreements.
 */
@Composable
internal fun HardwareQaPanel(onSyncNow: () -> Unit) {
    if (!BuildConfig.IS_HARDWARE_QA_BUILD) return
    val context = LocalContext.current
    val activity = context as? Activity
    val compat = remember { DeviceCompatibilityEngine.inspectDevice(context) }
    var osState by remember { mutableStateOf(DeviceControlManager.readActualOsState(context)) }
    var recoveryVerified by remember { mutableStateOf(false) }
    var statusNote by remember { mutableStateOf("Step 1: Run Unlock / Recovery Check before any restriction test.") }
    var autoUnlockSeconds by remember { mutableIntStateOf(0) }
    var confirmRelease by remember { mutableStateOf(false) }

    fun refreshOs() {
        osState = DeviceControlManager.readActualOsState(context)
    }

    LaunchedEffect(autoUnlockSeconds) {
        if (autoUnlockSeconds > 0) {
            delay(1000)
            if (autoUnlockSeconds == 1) {
                val res = DeviceControlManager.forceEmergencyUnlock(context, activity)
                refreshOs()
                statusNote = if (res) "Auto-unlock complete — actual OS state refreshed." else "Auto-unlock failed — check OS state below!"
            }
            autoUnlockSeconds -= 1
        }
    }

    val isOwner = osState["Device Owner"]?.startsWith("YES") == true

    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.28f),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "Hardware QA Self-Test (Spare Phone Only)",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.error,
            )
            Text(
                "Local OS tests only — does NOT modify agreements, bypass server rules, or claim Google DLC / OEM authorization (currently UNAUTHORIZED).",
                style = MaterialTheme.typography.bodySmall,
            )
            Text(
                "Device: ${compat.rawManufacturer} ${compat.model} · Android ${compat.androidRelease} (SDK ${compat.sdkInt}) · ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                style = MaterialTheme.typography.labelSmall,
            )
            HorizontalDivider()
            Text("Actual OS State (read from DevicePolicyManager):", style = MaterialTheme.typography.titleSmall)
            osState.forEach { (k, v) ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(k, style = MaterialTheme.typography.bodySmall)
                    Text(v, style = MaterialTheme.typography.labelMedium)
                }
            }
            if (autoUnlockSeconds > 0) {
                Text("Auto-unlock countdown: ${autoUnlockSeconds}s", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.titleSmall)
            }
            Text(statusNote, style = MaterialTheme.typography.bodySmall)
            HorizontalDivider()

            // Step 1: Mandatory recovery-first gate
            Button(
                modifier = Modifier.fillMaxWidth(),
                enabled = isOwner && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
                onClick = {
                    val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
                    refreshOs()
                    recoveryVerified = ok
                    statusNote = if (ok) "Recovery verified! Partial & Full Lock self-tests unlocked." else "Recovery check failed — do not run lock tests."
                },
            ) { Text("1. Run Unlock / Recovery Check (Required First)") }

            // Step 2: Immediate physical Partial Lock test (auto-unlocks in 15s)
            OutlinedButton(
                modifier = Modifier.fillMaxWidth(),
                enabled = isOwner && recoveryVerified && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
                onClick = {
                    val res = DeviceControlManager.applyPlanVerified(
                        context, activity,
                        PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.PARTIAL,
                            lockTaskEnabled = false,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                            simulatedOnly = false,
                        ),
                    )
                    refreshOs()
                    if (res.ok) autoUnlockSeconds = 15
                    statusNote = "Partial Lock OS result: ${res.verifiedState} ${res.detail} (auto-unlocks in 15s)."
                },
            ) { Text("2. Test Physical Partial Lock (15s auto-unlock)") }

            // Step 3: Immediate physical Full Lock test (auto-unlocks in 20s)
            OutlinedButton(
                modifier = Modifier.fillMaxWidth(),
                enabled = isOwner && recoveryVerified && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
                onClick = {
                    val res = DeviceControlManager.applyPlanVerified(
                        context, activity,
                        PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.FULL,
                            lockTaskEnabled = true,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                            simulatedOnly = false,
                        ),
                    )
                    refreshOs()
                    if (res.ok) autoUnlockSeconds = 20
                    statusNote = "Full Lock OS result: ${res.verifiedState} ${res.detail} (auto-unlocks in 20s)."
                },
            ) { Text("3. Test Physical Full Lock (20s auto-unlock)") }

            // Quick utility row: Unlock Now, Refresh OS, Sync Now, Emergency Dial
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(modifier = Modifier.weight(1f), onClick = {
                    autoUnlockSeconds = 0
                    val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
                    refreshOs()
                    statusNote = if (ok) "Unlocked & OS state refreshed." else "Unlock call returned false."
                }) { Text("Unlock now") }
                OutlinedButton(modifier = Modifier.weight(1f), onClick = {
                    refreshOs()
                    onSyncNow()
                    statusNote = "OS state & sync refreshed."
                }) { Text("Refresh") }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(modifier = Modifier.weight(1f), onClick = {
                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"))) }
                }) { Text("Dial 112") }
                OutlinedButton(
                    modifier = Modifier.weight(1f),
                    enabled = isOwner,
                    onClick = { confirmRelease = true },
                ) { Text("Release DO") }
            }

            if (confirmRelease) {
                AlertDialog(
                    onDismissRequest = { confirmRelease = false },
                    title = { Text("Confirm Permanent Release Test") },
                    text = { Text("This clears Device Owner ownership on this spare phone immediately and verifies !isDeviceOwnerApp().") },
                    confirmButton = {
                        TextButton(onClick = {
                            confirmRelease = false
                            autoUnlockSeconds = 0
                            val res = DeviceControlManager.applyPlanVerified(
                                context, activity,
                                PolicyEnforcementPlan(
                                    effectiveTier = PolicyTier.RELEASED,
                                    lockTaskEnabled = false,
                                    disallowFactoryReset = false,
                                    disallowSafeBoot = false,
                                    disallowAppsControl = false,
                                    clearDeviceOwner = true,
                                    simulatedOnly = false,
                                ),
                            )
                            refreshOs()
                            statusNote = "Release OS result: ${res.verifiedState} ${res.detail}"
                        }) { Text("Release now") }
                    },
                    dismissButton = {
                        TextButton(onClick = { confirmRelease = false }) { Text("Cancel") }
                    },
                )
            }
        }
    }
}
