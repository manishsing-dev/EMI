package `in`.emiguard.portal.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.*
import kotlinx.coroutines.delay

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
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.25.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.55f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        modifier = Modifier.size(30.dp).clip(CircleShape).background(MaterialTheme.colorScheme.errorContainer),
                        contentAlignment = Alignment.Center,
                    ) {
                        EmiIcon(EmiIconKind.WARNING, MaterialTheme.colorScheme.error, 15.dp)
                    }
                    Text(
                        "Hardware QA Self-Test",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                if (autoUnlockSeconds > 0) {
                    Surface(shape = RoundedCornerShape(EmiRadius.pill), color = MaterialTheme.colorScheme.error) {
                        Text(
                            "Unlock in ${autoUnlockSeconds}s",
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.White,
                        )
                    }
                }
            }

            Text(
                "Local OS tests only (spare phone) — does NOT modify agreements, bypass server rules, or claim OEM/DLC authorization.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                "${compat.rawManufacturer} ${compat.model} · Android ${compat.androidRelease} (SDK ${compat.sdkInt}) · v${BuildConfig.VERSION_NAME}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            // Recessed OS State Diagnostic Block
            Surface(
                shape = RoundedCornerShape(EmiRadius.md),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Live DevicePolicyManager State", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    osState.forEach { (k, v) ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(k, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                v,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (v.startsWith("YES")) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }

            // Status Note Banner
            Surface(
                shape = RoundedCornerShape(EmiRadius.sm),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(statusNote, modifier = Modifier.padding(10.dp), style = MaterialTheme.typography.bodySmall)
            }

            // Ordered 3-step self-tests
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    enabled = isOwner && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
                    onClick = {
                        val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
                        refreshOs()
                        recoveryVerified = ok
                        statusNote = if (ok) "Recovery verified! Partial & Full Lock self-tests unlocked." else "Recovery check failed — do not run lock tests."
                    },
                ) { Text("1. Run Unlock / Recovery Check (Required)") }

                OutlinedButton(
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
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
                ) { Text("2. Test Partial Lock (15s auto-unlock)") }

                OutlinedButton(
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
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
                ) { Text("3. Test Full Lock (20s auto-unlock)") }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            // Utility Grid
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilledTonalButton(
                    modifier = Modifier.weight(1f).height(44.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    onClick = {
                        autoUnlockSeconds = 0
                        val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
                        refreshOs()
                        statusNote = if (ok) "Unlocked & OS state refreshed." else "Unlock call returned false."
                    },
                ) { Text("Unlock now") }
                OutlinedButton(
                    modifier = Modifier.weight(1f).height(44.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    onClick = {
                        refreshOs()
                        onSyncNow()
                        statusNote = "OS state & sync refreshed."
                    },
                ) { Text("Refresh") }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    modifier = Modifier.weight(1f).height(44.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"))) }
                    },
                ) { Text("Dial 112") }
                OutlinedButton(
                    modifier = Modifier.weight(1f).height(44.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f)),
                    enabled = isOwner,
                    onClick = { confirmRelease = true },
                ) { Text("Release DO", color = MaterialTheme.colorScheme.error) }
            }

            if (confirmRelease) {
                AlertDialog(
                    onDismissRequest = { confirmRelease = false },
                    shape = RoundedCornerShape(EmiRadius.xl),
                    title = { Text("Confirm Permanent Release Test") },
                    text = { Text("This clears Device Owner ownership on this spare phone immediately and verifies !isDeviceOwnerApp().") },
                    confirmButton = {
                        Button(
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                            onClick = {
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
                            },
                        ) { Text("Release now") }
                    },
                    dismissButton = {
                        TextButton(onClick = { confirmRelease = false }) { Text("Cancel") }
                    },
                )
            }
        }
    }
}