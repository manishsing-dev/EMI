package `in`.emiguard.portal.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.PortalState
import java.text.DateFormat
import java.util.Date

@Composable
internal fun CorporateDeviceHome(
    state: PortalState,
    themeMode: EmiThemeMode,
    company: String,
    address: String,
    employee: String?,
    employeeCode: String?,
    department: String?,
    device: String,
    asset: String,
    restricted: Boolean,
    registrationConfirmed: Boolean,
    pushConfigured: Boolean,
    supportPhone: String,
    onRefresh: () -> Unit,
    onSetup: () -> Unit,
    onSupport: (() -> Unit)?,
    onEmergency: () -> Unit,
    onRestore: ((String) -> Boolean)?,
) {
    val tokens = emiTokens(themeMode)
    val network = rememberInternetReadiness()
    val sync = syncDisplay(network, state.busy && state.lastSyncAttempt != null && state.lastSyncAttempt > (state.lastSync ?: 0L),
        state.revoked, state.offline || state.error != null, state.lastSyncAttempt, state.lastSync)
    val (syncLabel, syncTone) = when (sync) {
        SyncDisplay.REFRESHING -> "Refreshing" to EmiBadgeTone.INFO
        SyncDisplay.OFFLINE -> "Offline" to EmiBadgeTone.WARNING
        SyncDisplay.NO_INTERNET -> "No internet" to EmiBadgeTone.WARNING
        SyncDisplay.ACCESS_REQUIRED -> "Access required" to EmiBadgeTone.DANGER
        SyncDisplay.RETRY -> "Check connection" to EmiBadgeTone.WARNING
        SyncDisplay.WAITING -> "Awaiting sync" to EmiBadgeTone.NEUTRAL
        SyncDisplay.SYNCED -> "Last sync succeeded" to EmiBadgeTone.SUCCESS
    }
    val minuteFormat = remember { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT) }
    val successText = state.lastSync?.let { minuteFormat.format(Date(it)) } ?: "Not yet synced"
    val attemptText = state.lastSyncAttempt?.let { minuteFormat.format(Date(it)) }
    var preview by remember { mutableStateOf(false) }
    var recoveryCode by remember { mutableStateOf("") }
    var recoveryRejected by remember { mutableStateOf(false) }

    if (preview) {
        AlertDialog(
            onDismissRequest = { preview = false },
            title = { Text("Public screen preview") },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
                    Text("Preview only. Does not change device status or activate restrictions.",
                        style = MaterialTheme.typography.bodySmall)
                    PublicCompanyCard(company, address, asset, true, tokens)
                    Text("Employee identity and private identifiers are not shown on this screen.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
            confirmButton = { TextButton(onClick = { preview = false }) { Text("Done") } },
        )
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(horizontal = EmiSpacing.md, vertical = EmiSpacing.md),
        verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
    ) {
        item {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
                ShopLogo(EmiSpacing.minTouchTarget)
                Column(Modifier.weight(1f)) {
                    Text("Safety Guard", style = MaterialTheme.typography.labelMedium, color = tokens.brandAccent)
                    Text("Device workspace", style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                }
            }
        }
        item {
            PublicCompanyCard(company, address, asset, restricted, tokens)
        }
        if (!restricted) {
            item {
                SectionCard("Assigned employee", EmiIconKind.PROFILE, tokens) {
                    Text(employee ?: "Not available", style = MaterialTheme.typography.titleMedium)
                    DetailGroup(tokens) {
                        DetailLine("Employee ID", employeeCode ?: "Not provided")
                        HorizontalDivider(color = tokens.border)
                        DetailLine("Department", department ?: "Not provided")
                        HorizontalDivider(color = tokens.border)
                        DetailLine("Device model", device.ifBlank { "Not available" })
                    }
                    if (sync != SyncDisplay.SYNCED) {
                        Text("Showing the last available assignment. Refresh for current information.",
                            style = MaterialTheme.typography.bodySmall, color = tokens.warning)
                    }
                }
            }
        } else {
            item {
                Text("This is the public restricted view. Employee information is hidden.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        item {
            SectionCard("Device & sync", EmiIconKind.REFRESH, tokens) {
                EmiStatusIndicator(syncLabel, syncTone, tokens)
                DetailGroup(tokens) {
                    DetailLine("Last successful refresh", successText)
                    if (attemptText != null) {
                        HorizontalDivider(color = tokens.border)
                        DetailLine("Last attempted refresh", attemptText)
                    }
                }
                if (sync == SyncDisplay.NO_INTERNET || sync == SyncDisplay.OFFLINE) {
                    Text("Connect to the internet to refresh. Saved information may be out of date.",
                        style = MaterialTheme.typography.bodySmall, color = tokens.warning)
                } else if (sync == SyncDisplay.RETRY) {
                    Text("The last refresh did not complete. Try again or contact IT.",
                        style = MaterialTheme.typography.bodySmall, color = tokens.warning)
                }
                DetailGroup(tokens) {
                    DetailLine("Company registration", if (registrationConfirmed) "Confirmed" else "Waiting")
                    HorizontalDivider(color = tokens.border)
                    DetailLine("Device management", if (state.deviceOwner) "Managed" else "Setup needed")
                    HorizontalDivider(color = tokens.border)
                    DetailLine("Push messaging", if (pushConfigured) "Configured" else "Not configured")
                }
                Button(onClick = onRefresh, enabled = !state.busy,
                    shape = RoundedCornerShape(EmiRadius.md),
                    modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget)) {
                    if (state.busy) {
                        CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(EmiSpacing.sm))
                    } else {
                        EmiIcon(EmiIconKind.REFRESH, MaterialTheme.colorScheme.onPrimary, 16.dp)
                        Spacer(Modifier.width(EmiSpacing.sm))
                    }
                    Text(if (sync == SyncDisplay.REFRESHING) "Refreshing…" else "Refresh status")
                }
                OutlinedButton(onClick = onSetup, shape = RoundedCornerShape(EmiRadius.md),
                    modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget)) {
                    EmiIcon(EmiIconKind.SETTINGS, MaterialTheme.colorScheme.primary, 16.dp)
                    Spacer(Modifier.width(EmiSpacing.sm))
                    Text("Permissions & setup")
                }
            }
        }
        if (!restricted) {
            item {
                OutlinedButton(onClick = { preview = true }, shape = RoundedCornerShape(EmiRadius.md),
                    modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget)) {
                    Text("Preview public lock screen")
                }
            }
        }
        item {
            SectionCard("Support & recovery", EmiIconKind.HELP, tokens) {
                Text("Your organization manages this device. Recovery location requests require your approval.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (supportPhone.isNotBlank() && onSupport != null) {
                    OutlinedButton(onClick = onSupport, modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget)) {
                        Text("Call company support")
                    }
                    Text(supportPhone, style = MaterialTheme.typography.bodySmall)
                } else Text("Contact your organization's IT team for help.", style = MaterialTheme.typography.bodySmall)
                OutlinedButton(onClick = onEmergency, modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget)) {
                    Text("Emergency dialer (112)", color = tokens.danger)
                }
                if (restricted && onRestore != null) {
                    EmiTextField(recoveryCode, { recoveryCode = it; recoveryRejected = false }, "IT recovery code")
                    if (recoveryRejected) Text("Code not accepted. Contact IT.", color = tokens.danger, style = MaterialTheme.typography.bodySmall)
                    EmiPrimaryButton(
                        label = "Restore access", enabled = recoveryCode.isNotBlank() && !state.busy,
                        busy = state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
                    ) {
                        recoveryRejected = !onRestore(recoveryCode)
                        if (!recoveryRejected) recoveryCode = ""
                    }
                }
            }
        }
    }
}

@Composable
private fun PublicCompanyCard(company: String, address: String, asset: String, restricted: Boolean, tokens: EmiSemanticColors) {
    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = tokens.hero,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .background(Brush.linearGradient(listOf(tokens.hero, tokens.heroEnd)))
                .padding(EmiSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
        ) {
            EmiStatusIndicator(if (restricted) "Restricted" else "Company asset",
                if (restricted) EmiBadgeTone.WARNING else EmiBadgeTone.INFO, tokens)
            Text(
                if (restricted) "Device access restricted" else "Your company device",
                style = MaterialTheme.typography.headlineSmall,
                color = tokens.onHero,
                modifier = Modifier.semantics { heading() },
            )
            Text(company.ifBlank { "Managed by your organization" },
                style = MaterialTheme.typography.titleMedium, color = tokens.onHero)
            if (address.isNotBlank()) Text(address, style = MaterialTheme.typography.bodyMedium, color = tokens.heroMuted)
            if (asset.isNotBlank()) {
                HorizontalDivider(color = tokens.heroMuted.copy(alpha = 0.35f))
                Text("Asset reference · ${asset.takeLast(8)}", style = MaterialTheme.typography.bodySmall, color = tokens.onHero)
            }
            if (restricted) Text("Contact company IT for assistance.", style = MaterialTheme.typography.bodySmall, color = tokens.heroMuted)
        }
    }
}

@Composable
private fun SectionCard(title: String, icon: EmiIconKind, tokens: EmiSemanticColors, content: @Composable ColumnScope.() -> Unit) {
    Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(EmiSpacing.md), verticalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                Surface(shape = CircleShape, color = tokens.brandSoft, modifier = Modifier.size(EmiSpacing.xxl + EmiSpacing.xs)) {
                    Box(contentAlignment = Alignment.Center) { EmiIcon(icon, tokens.brandAccent, 16.dp) }
                }
                Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
            }
            content()
        }
    }
}

@Composable
private fun DetailGroup(tokens: EmiSemanticColors, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.md),
        color = tokens.subtleSurface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(Modifier.padding(EmiSpacing.sm), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm), content = content)
    }
}

@Composable
private fun DetailLine(label: String, value: String) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
}
