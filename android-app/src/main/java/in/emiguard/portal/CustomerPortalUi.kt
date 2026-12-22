package `in`.emiguard.portal

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.text.NumberFormat
import java.util.Date
import java.util.Locale

internal enum class CustomerTab(val labelRes: Int, val icon: UiIcon) {
    HOME(R.string.tab_home, UiIcon.HOME),
    PLAN(R.string.tab_plan, UiIcon.PLAN),
    PAYMENTS(R.string.tab_payments, UiIcon.PAYMENTS),
    SUPPORT(R.string.tab_support, UiIcon.SUPPORT),
}

private data class ComputedInstallment(
    val seq: Int,
    val day: String,
    val amount: Long,
    val paidApplied: Long,
    val remaining: Long,
    val isPaid: Boolean,
    val isNextDue: Boolean,
)

private fun inr(paise: Long): String =
    NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
        .format(paise.toBigDecimal().movePointLeft(2))

private fun computeInstallments(schedule: JSONArray, paidTotal: Long): List<ComputedInstallment> {
    var credit = paidTotal
    var assignedNext = false
    val result = mutableListOf<ComputedInstallment>()
    for (i in 0 until schedule.length()) {
        val obj = schedule.getJSONObject(i)
        val amount = obj.getLong("amount")
        val applied = credit.coerceIn(0L, amount)
        credit -= applied
        val rem = (amount - applied).coerceAtLeast(0L)
        val isPaid = rem == 0L
        val isNext = !isPaid && !assignedNext
        if (isNext) assignedNext = true
        result += ComputedInstallment(
            seq = i + 1,
            day = obj.getString("day"),
            amount = amount,
            paidApplied = applied,
            remaining = rem,
            isPaid = isPaid,
            isNextDue = isNext,
        )
    }
    return result
}

private fun launchUpi(context: android.content.Context, upiVpa: String, shop: String, amountPaise: Long, agreementId: String) {
    val amountInr = amountPaise.toBigDecimal().movePointLeft(2).toPlainString()
    val uri = Uri.parse("upi://pay")
        .buildUpon()
        .appendQueryParameter("pa", upiVpa)
        .appendQueryParameter("pn", shop)
        .appendQueryParameter("am", amountInr)
        .appendQueryParameter("cu", "INR")
        .appendQueryParameter("tn", "EMI-${agreementId.take(8)}")
        .build()
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
}

private fun firstNameOf(fullName: String): String =
    fullName.trim().split(Regex("\\s+")).firstOrNull().orEmpty().ifBlank { "there" }

private fun initialsOf(fullName: String): String =
    fullName.trim()
        .split(Regex("\\s+"))
        .filter { it.isNotEmpty() }
        .take(2)
        .joinToString("") { it.first().uppercase() }
        .ifBlank { "EM" }

@Composable
internal fun SignedInPortal(
    state: PortalState,
    notificationsGranted: Boolean,
    downloadEnabled: Boolean,
    onRequestNotifications: () -> Unit,
    onRefresh: () -> Unit,
    onSignOut: () -> Unit,
    onRaiseDispute: (String, String) -> Unit,
    onDownload: (String, String?) -> Unit,
    onEmergencyUnlock: (Activity?, String) -> Boolean,
) {
    val palette = currentPalette()
    var activeTab by rememberSaveable { mutableStateOf(CustomerTab.HOME) }
    var selectedIdx by rememberSaveable { mutableIntStateOf(0) }
    var openDisputeFromQuick by rememberSaveable { mutableStateOf(false) }

    val count = state.agreements.length()
    val safeIdx = if (count > 0) selectedIdx.coerceIn(0, count - 1) else 0
    val activeRecord = if (count > 0) state.agreements.getJSONObject(safeIdx) else null
    val activePolicy = activeRecord?.let { state.policies[it.getString("id")] }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            MinimalBottomBar(
                activeTab = activeTab,
                onSelect = { activeTab = it },
            )
        },
    ) { innerPadding ->
        if (activeRecord == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, palette.border),
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Image(
                            painterResource(R.drawable.ic_emiguard),
                            contentDescription = null,
                            modifier = Modifier.size(48.dp),
                        )
                        if (state.busy) {
                            CircularProgressIndicator(strokeWidth = 2.5.dp, modifier = Modifier.size(28.dp))
                        } else {
                            Text(stringResource(R.string.no_agreements), style = MaterialTheme.typography.titleMedium)
                            state.error?.let {
                                Text(stringResource(it), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(onClick = onRefresh) { Text(stringResource(R.string.refresh)) }
                                OutlinedButton(onClick = onSignOut) { Text(stringResource(R.string.sign_out)) }
                            }
                        }
                    }
                }
            }
            return@Scaffold
        }

        val schedule = activeRecord.getJSONArray("schedule")
        val entries = activeRecord.getJSONArray("entries")
        val totalPaise = (0 until schedule.length()).sumOf { schedule.getJSONObject(it).getLong("amount") }
        val paidPaise = (0 until entries.length()).sumOf { entries.getJSONObject(it).getLong("amount") }
        val balancePaise = (totalPaise - paidPaise).coerceAtLeast(0L)
        val progress = if (totalPaise > 0) (paidPaise.toDouble() / totalPaise).coerceIn(0.0, 1.0).toFloat() else 0f
        val installments = remember(activeRecord, paidPaise) { computeInstallments(schedule, paidPaise) }
        val paidCount = installments.count { it.isPaid }
        val nextDue = installments.firstOrNull { it.isNextDue }

        Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            when (activeTab) {
                CustomerTab.HOME -> HomeTabContent(
                    state = state,
                    agreements = state.agreements,
                    selectedIdx = safeIdx,
                    onSelectAgreement = { selectedIdx = it },
                    record = activeRecord,
                    policy = activePolicy,
                    totalPaise = totalPaise,
                    paidPaise = paidPaise,
                    balancePaise = balancePaise,
                    progress = progress,
                    nextDue = nextDue,
                    notificationsGranted = notificationsGranted,
                    downloadEnabled = downloadEnabled,
                    onRequestNotifications = onRequestNotifications,
                    onRefresh = onRefresh,
                    onGoPlan = { activeTab = CustomerTab.PLAN },
                    onGoDispute = {
                        openDisputeFromQuick = true
                        activeTab = CustomerTab.SUPPORT
                    },
                    onDownloadAgreement = { onDownload(activeRecord.getString("id"), null) },
                )
                CustomerTab.PLAN -> PlanTabContent(
                    record = activeRecord,
                    installments = installments,
                    paidCount = paidCount,
                    progress = progress,
                    balancePaise = balancePaise,
                    policy = activePolicy,
                )
                CustomerTab.PAYMENTS -> PaymentsTabContent(
                    record = activeRecord,
                    policy = activePolicy,
                    entries = entries,
                    paidPaise = paidPaise,
                    balancePaise = balancePaise,
                    lastSync = state.lastSync,
                    downloadEnabled = downloadEnabled,
                    onDownloadReceipt = { ref -> onDownload(activeRecord.getString("id"), ref) },
                )
                CustomerTab.SUPPORT -> SupportTabContent(
                    state = state,
                    record = activeRecord,
                    policy = activePolicy,
                    downloadEnabled = downloadEnabled,
                    initialShowDispute = openDisputeFromQuick,
                    onConsumedDisputeFlag = { openDisputeFromQuick = false },
                    onRaiseDispute = { reason -> onRaiseDispute(activeRecord.getString("id"), reason) },
                    onSignOut = onSignOut,
                    onEmergencyUnlock = onEmergencyUnlock,
                )
            }
        }
    }
}

@Composable
private fun MinimalBottomBar(
    activeTab: CustomerTab,
    onSelect: (CustomerTab) -> Unit,
) {
    val palette = currentPalette()
    Surface(
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        shadowElevation = 6.dp,
    ) {
        Column {
            HorizontalDivider(color = palette.border, thickness = 0.8.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CustomerTab.entries.forEach { tab ->
                    val selected = tab == activeTab
                    val tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                    Column(
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .clickable { onSelect(tab) }
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        MinimalIcon(icon = tab.icon, tint = tint, size = 21.dp, filled = selected)
                        Text(
                            text = stringResource(tab.labelRes),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = tint,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LoanSwitcherStrip(
    agreements: JSONArray,
    selectedIdx: Int,
    onSelect: (Int) -> Unit,
) {
    if (agreements.length() <= 1) return
    val palette = currentPalette()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (i in 0 until agreements.length()) {
            val item = agreements.getJSONObject(i)
            val active = i == selectedIdx
            val label = item.optString("device").ifBlank { "EMI ${i + 1}" }
            Surface(
                shape = RoundedCornerShape(50),
                color = if (active) palette.hero else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (active) palette.hero else palette.border),
                modifier = Modifier.clip(RoundedCornerShape(50)).clickable { onSelect(i) },
            ) {
                Text(
                    text = "${i + 1}. $label",
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.labelMedium,
                    color = if (active) palette.onHero else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun HomeTabContent(
    state: PortalState,
    agreements: JSONArray,
    selectedIdx: Int,
    onSelectAgreement: (Int) -> Unit,
    record: JSONObject,
    policy: JSONObject?,
    totalPaise: Long,
    paidPaise: Long,
    balancePaise: Long,
    progress: Float,
    nextDue: ComputedInstallment?,
    notificationsGranted: Boolean,
    downloadEnabled: Boolean,
    onRequestNotifications: () -> Unit,
    onRefresh: () -> Unit,
    onGoPlan: () -> Unit,
    onGoDispute: () -> Unit,
    onDownloadAgreement: () -> Unit,
) {
    val context = LocalContext.current
    val palette = currentPalette()
    val customerName = record.optString("customer")
    val shopName = record.optString("shop")
    val deviceName = record.optString("device")
    val upiVpa = policy?.optString("upi_vpa")?.trim().orEmpty()
    val agreementId = record.getString("id")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Greeting Header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.greeting_hello, firstNameOf(customerName)),
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        text = if (agreements.length() > 1) {
                            "$shopName · ${stringResource(R.string.loan_count_badge, agreements.length())}"
                        } else {
                            shopName
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, palette.border),
                        modifier = Modifier.size(40.dp).clip(CircleShape).clickable(enabled = !state.busy, onClick = onRefresh),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (state.busy) {
                                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                            } else {
                                MinimalIcon(UiIcon.REFRESH, MaterialTheme.colorScheme.onSurface, 18.dp)
                            }
                        }
                    }
                    Surface(
                        shape = CircleShape,
                        color = palette.hero,
                        modifier = Modifier.size(40.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = initialsOf(customerName),
                                style = MaterialTheme.typography.labelLarge,
                                color = palette.onHero,
                            )
                        }
                    }
                }
            }
        }

        // Status alerts
        if (state.error != null) {
            item {
                InlineBanner(stringResource(state.error), MaterialTheme.colorScheme.errorContainer, MaterialTheme.colorScheme.onErrorContainer)
            }
        }
        if (state.notice != null) {
            item {
                InlineBanner(stringResource(state.notice), palette.paidSoft, palette.paid)
            }
        }

        // Multi-EMI pill switcher (only visible when account has 2+ agreements)
        if (agreements.length() > 1) {
            item {
                LoanSwitcherStrip(agreements, selectedIdx, onSelectAgreement)
            }
        }

        // Hero Balance Card (warm deep-forest style inspired by reference)
        item {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(26.dp),
                color = palette.hero,
            ) {
                Column(
                    modifier = Modifier.padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = palette.onHero.copy(alpha = 0.14f),
                        ) {
                            Text(
                                text = deviceName,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                style = MaterialTheme.typography.labelMedium,
                                color = palette.onHero,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Text(
                            text = "${(progress * 100).toInt()}%",
                            style = MaterialTheme.typography.labelLarge,
                            color = palette.heroMuted,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = stringResource(R.string.balance_label),
                            style = MaterialTheme.typography.labelMedium,
                            color = palette.heroMuted,
                        )
                        Text(
                            text = inr(balancePaise),
                            style = MaterialTheme.typography.headlineLarge,
                            color = palette.onHero,
                        )
                    }

                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(50)),
                        color = if (balancePaise == 0L) palette.paid else palette.accent,
                        trackColor = palette.onHero.copy(alpha = 0.18f),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = stringResource(R.string.repayment_summary, inr(paidPaise), inr(totalPaise)),
                                style = MaterialTheme.typography.bodySmall,
                                color = palette.heroMuted,
                            )
                            if (nextDue != null) {
                                Text(
                                    text = "${stringResource(R.string.installment_next)}: ${nextDue.day} · ${inr(nextDue.remaining)}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = palette.onHero,
                                )
                            }
                        }
                    }

                    if (balancePaise == 0L) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = palette.paid,
                        ) {
                            Text(
                                text = stringResource(R.string.all_paid_badge),
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                                style = MaterialTheme.typography.labelLarge,
                                color = Color.White,
                            )
                        }
                    } else if (upiVpa.isNotEmpty()) {
                        Button(
                            onClick = { launchUpi(context, upiVpa, shopName, nextDue?.remaining ?: balancePaise, agreementId) },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = palette.accent,
                                contentColor = palette.onAccent,
                            ),
                            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 10.dp),
                        ) {
                            MinimalIcon(UiIcon.UPI, palette.onAccent, 16.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(stringResource(R.string.pay_now_upi), style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
        }

        // 4 Quick Action Tiles (matching the airy 4-icon row from reference)
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                QuickTile(
                    modifier = Modifier.weight(1f),
                    label = stringResource(R.string.quick_pay),
                    icon = UiIcon.UPI,
                    enabled = upiVpa.isNotEmpty() && balancePaise > 0L,
                    onClick = { launchUpi(context, upiVpa, shopName, nextDue?.remaining ?: balancePaise, agreementId) },
                )
                QuickTile(
                    modifier = Modifier.weight(1f),
                    label = stringResource(R.string.quick_plan),
                    icon = UiIcon.PLAN,
                    onClick = onGoPlan,
                )
                QuickTile(
                    modifier = Modifier.weight(1f),
                    label = stringResource(R.string.quick_agreement),
                    icon = UiIcon.DOC,
                    enabled = downloadEnabled,
                    onClick = onDownloadAgreement,
                )
                QuickTile(
                    modifier = Modifier.weight(1f),
                    label = stringResource(R.string.quick_dispute),
                    icon = UiIcon.DISPUTE,
                    onClick = onGoDispute,
                )
            }
        }

        // Notification permission soft prompt (Android 13+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notificationsGranted) {
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = palette.warningSoft,
                    border = BorderStroke(1.dp, palette.warning.copy(alpha = 0.25f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                            Text(stringResource(R.string.permission_notifications_title), style = MaterialTheme.typography.titleSmall, color = palette.warning)
                            Text(stringResource(R.string.permission_notifications_help), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        TextButton(onClick = onRequestNotifications) {
                            Text(stringResource(R.string.permission_allow_notifications), color = palette.warning)
                        }
                    }
                }
            }
        }

        // Protection Status Card
        item {
            ProtectionStatusCard(policy = policy, isDeviceOwner = state.deviceOwner, onHold = record.getBoolean("on_hold"))
        }

        // Always-on Emergency Access Card
        item {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, palette.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MinimalIcon(UiIcon.PHONE, palette.paid, 17.dp)
                        Text(stringResource(R.string.emergency_quick_title), style = MaterialTheme.typography.titleSmall)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("112", "100", "108").forEach { num ->
                            OutlinedButton(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(50),
                                border = BorderStroke(1.dp, palette.border),
                                onClick = {
                                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$num"))) }
                                },
                            ) {
                                Text(num, style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickTile(
    modifier: Modifier = Modifier,
    label: String,
    icon: UiIcon,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val palette = currentPalette()
    val contentTint = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = palette.tileSurface,
            modifier = Modifier.size(56.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                MinimalIcon(icon, contentTint, 22.dp)
            }
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = contentTint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun ProtectionStatusCard(
    policy: JSONObject?,
    isDeviceOwner: Boolean,
    onHold: Boolean,
) {
    val palette = currentPalette()
    val tier = policy?.let { DevicePolicyEngine.parseTier(it.optString("policy_tier")) } ?: PolicyTier.UNRESTRICTED
    val tierLabel = when (tier) {
        PolicyTier.UNRESTRICTED -> R.string.dpc_tier_unrestricted
        PolicyTier.PARTIAL -> R.string.dpc_tier_partial
        PolicyTier.FULL -> R.string.dpc_tier_full
        PolicyTier.RELEASED -> R.string.dpc_tier_released
    }
    val dpd = policy?.optInt("dpd") ?: 0
    val slaDue = policy?.optJSONObject("pending_command")?.optString("sla_due_at")?.takeIf { it.isNotBlank() && it != "null" }
    val statusBg = when {
        onHold -> palette.warningSoft
        tier == PolicyTier.UNRESTRICTED || tier == PolicyTier.RELEASED -> palette.paidSoft
        else -> palette.warningSoft
    }
    val statusFg = when {
        onHold -> palette.warning
        tier == PolicyTier.UNRESTRICTED || tier == PolicyTier.RELEASED -> palette.paid
        else -> palette.warning
    }
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MinimalIcon(UiIcon.SHIELD, statusFg, 18.dp)
                    Text(stringResource(R.string.dpc_status_title), style = MaterialTheme.typography.titleSmall)
                }
                Surface(shape = RoundedCornerShape(50), color = statusBg) {
                    Text(
                        text = if (onHold) "Dispute hold" else "DPD $dpd",
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = statusFg,
                    )
                }
            }
            Text(stringResource(tierLabel), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            if (onHold) Text(stringResource(R.string.on_hold), style = MaterialTheme.typography.bodySmall, color = palette.warning)
            if (slaDue != null) Text(stringResource(R.string.dpc_unlock_sla), style = MaterialTheme.typography.bodySmall, color = palette.accent)
            Text(
                stringResource(if (isDeviceOwner) R.string.dpc_mode_owner else R.string.dpc_mode_standard),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                stringResource(R.string.dpc_privacy_notice),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun PlanTabContent(
    record: JSONObject,
    installments: List<ComputedInstallment>,
    paidCount: Int,
    progress: Float,
    balancePaise: Long,
    policy: JSONObject?,
) {
    val palette = currentPalette()
    var focusedSeq by remember(record) {
        mutableIntStateOf(installments.firstOrNull { it.isNextDue }?.seq ?: 1)
    }

    Column(modifier = Modifier.fillMaxSize().background(palette.hero)) {
        // Deep-forest upper header (inspired directly by reference center screen!)
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = record.optString("device"),
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.heroMuted,
                )
                Text(
                    text = stringResource(R.string.plan_title),
                    style = MaterialTheme.typography.headlineMedium,
                    color = palette.onHero,
                )
                Text(
                    text = "${stringResource(R.string.plan_progress_count, paidCount, installments.size)} · ${inr(balancePaise)} left",
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.heroMuted,
                )
            }
            // Horizontal EMI strip
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                installments.forEach { inst ->
                    val selected = inst.seq == focusedSeq
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = when {
                            selected -> palette.accent
                            inst.isPaid -> palette.paid
                            else -> MaterialTheme.colorScheme.surface
                        },
                        modifier = Modifier
                            .width(58.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { focusedSeq = inst.seq },
                    ) {
                        Column(
                            modifier = Modifier.padding(vertical = 10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = "EMI",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (selected || inst.isPaid) Color.White.copy(alpha = 0.85f) else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = "${inst.seq}",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (selected || inst.isPaid) Color.White else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }
        }

        // Overlapping rounded cream sheet with timeline checklist
        Surface(
            modifier = Modifier.fillMaxSize(),
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            color = MaterialTheme.colorScheme.background,
        ) {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 22.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = stringResource(R.string.installments),
                                style = MaterialTheme.typography.titleMedium,
                            )
                            Text(
                                text = "${(progress * 100).toInt()}%",
                                style = MaterialTheme.typography.labelLarge,
                                color = palette.paid,
                            )
                        }
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(50)),
                            color = palette.paid,
                            trackColor = palette.tileSurface,
                        )
                    }
                }

                itemsIndexed(installments, key = { _, it -> it.seq }) { index, inst ->
                    val highlighted = inst.seq == focusedSeq
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(if (highlighted) MaterialTheme.colorScheme.surface else Color.Transparent)
                            .clickable { focusedSeq = inst.seq }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        // Timeline circle
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .background(
                                    when {
                                        inst.isPaid -> palette.paid
                                        inst.isNextDue -> palette.warningSoft
                                        else -> palette.tileSurface
                                    },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (inst.isPaid) {
                                MinimalIcon(UiIcon.CHECK, Color.White, 14.dp)
                            } else {
                                Text(
                                    text = "${inst.seq}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (inst.isNextDue) palette.warning else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Installment #${inst.seq}",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            Text(
                                text = when {
                                    inst.isPaid -> stringResource(R.string.installment_paid)
                                    inst.isNextDue -> stringResource(R.string.installment_next)
                                    else -> stringResource(R.string.installment_upcoming)
                                } + " · ${inr(inst.remaining)} remaining",
                                style = MaterialTheme.typography.bodySmall,
                                color = when {
                                    inst.isPaid -> palette.paid
                                    inst.isNextDue -> palette.warning
                                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                text = inst.day,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = inr(inst.amount),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                    if (index < installments.lastIndex) {
                        HorizontalDivider(
                            color = palette.border.copy(alpha = 0.6f),
                            modifier = Modifier.padding(start = 48.dp),
                        )
                    }
                }

                // Bottom calm compliance quote card (matching reference!)
                item {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = palette.tileSurface,
                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    ) {
                        Text(
                            text = if (policy?.optInt("dpd", 0) == 0) {
                                "Emergency calls (112, 100, 108), incoming calls, and SMS remain always active under EMIGuard privacy rules."
                            } else {
                                "Need help with an upcoming payment? Open Support to raise a dispute or contact the Grievance Redressal Officer."
                            },
                            modifier = Modifier.padding(16.dp),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PaymentsTabContent(
    record: JSONObject,
    policy: JSONObject?,
    entries: JSONArray,
    paidPaise: Long,
    balancePaise: Long,
    lastSync: Long?,
    downloadEnabled: Boolean,
    onDownloadReceipt: (String) -> Unit,
) {
    val context = LocalContext.current
    val palette = currentPalette()
    val upiVpa = policy?.optString("upi_vpa")?.trim().orEmpty()
    val shopName = record.optString("shop")
    val agreementId = record.getString("id")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(R.string.payments), style = MaterialTheme.typography.headlineMedium)
                lastSync?.let {
                    Text(
                        stringResource(R.string.last_sync, DateFormat.getDateTimeInstance().format(Date(it))),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        // Compact 2-metric summary card
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Surface(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(20.dp),
                    color = palette.paidSoft,
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(stringResource(R.string.payments_summary_paid), style = MaterialTheme.typography.labelMedium, color = palette.paid)
                        Text(inr(paidPaise), style = MaterialTheme.typography.titleLarge, color = palette.paid)
                    }
                }
                Surface(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, palette.border),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(stringResource(R.string.payments_summary_count), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("${entries.length()}", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
        }

        if (upiVpa.isNotEmpty() && balancePaise > 0L) {
            item {
                Button(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.hero, contentColor = palette.onHero),
                    onClick = { launchUpi(context, upiVpa, shopName, balancePaise, agreementId) },
                ) {
                    MinimalIcon(UiIcon.UPI, palette.onHero, 16.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("${stringResource(R.string.pay_now_upi)} · $upiVpa")
                }
            }
        }

        if (entries.length() == 0) {
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(22.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, palette.border),
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        MinimalIcon(UiIcon.PAYMENTS, MaterialTheme.colorScheme.onSurfaceVariant, 28.dp)
                        Text(stringResource(R.string.no_payments), style = MaterialTheme.typography.titleSmall)
                        Text(
                            "Payments confirmed by your shop will appear here with downloadable receipts.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        } else {
            items(entries.length()) { index ->
                val entry = entries.getJSONObject(index)
                val ref = entry.getString("reference")
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, palette.border),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier.size(40.dp).clip(CircleShape).background(palette.paidSoft),
                            contentAlignment = Alignment.Center,
                        ) {
                            MinimalIcon(UiIcon.CHECK, palette.paid, 18.dp)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(inr(entry.getLong("amount")), style = MaterialTheme.typography.titleMedium)
                            Text(
                                "${entry.getString("day")} · $ref",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        OutlinedButton(
                            enabled = downloadEnabled,
                            shape = RoundedCornerShape(50),
                            border = BorderStroke(1.dp, palette.border),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            onClick = { onDownloadReceipt(ref) },
                        ) {
                            Text("Receipt", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SupportTabContent(
    state: PortalState,
    record: JSONObject,
    policy: JSONObject?,
    downloadEnabled: Boolean,
    initialShowDispute: Boolean,
    onConsumedDisputeFlag: () -> Unit,
    onRaiseDispute: (String) -> Unit,
    onSignOut: () -> Unit,
    onEmergencyUnlock: (Activity?, String) -> Boolean,
) {
    val context = LocalContext.current
    val palette = currentPalette()
    var showDispute by rememberSaveable { mutableStateOf(initialShowDispute) }
    var disputeReason by remember { mutableStateOf("") }
    var showDiagnostics by rememberSaveable { mutableStateOf(false) }
    var showEmergency by rememberSaveable { mutableStateOf(false) }
    var emergencyCode by remember { mutableStateOf("") }

    LaunchedEffect(initialShowDispute) {
        if (initialShowDispute) {
            showDispute = true
            onConsumedDisputeFlag()
        }
    }

    val gro = policy?.optJSONObject("gro")
    val groName = gro?.optString("name")?.trim().orEmpty()
    val groEmail = gro?.optString("email")?.trim().orEmpty()
    val groPhone = gro?.optString("phone")?.trim().orEmpty()
    val notices = policy?.optJSONArray("recent_notices")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Text(stringResource(R.string.tab_support), style = MaterialTheme.typography.headlineMedium)
        }

        // GRO contact card
        if (groName.isNotEmpty() || groEmail.isNotEmpty() || groPhone.isNotEmpty()) {
            item {
                Surface(
                    shape = RoundedCornerShape(22.dp),
                    color = palette.hero,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(R.string.gro_contact_title), style = MaterialTheme.typography.titleSmall, color = palette.heroMuted)
                        if (groName.isNotEmpty()) Text(groName, style = MaterialTheme.typography.titleMedium, color = palette.onHero)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (groPhone.isNotEmpty()) {
                                Button(
                                    shape = RoundedCornerShape(50),
                                    colors = ButtonDefaults.buttonColors(containerColor = palette.onHero, contentColor = palette.hero),
                                    onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$groPhone"))) } },
                                ) {
                                    MinimalIcon(UiIcon.PHONE, palette.hero, 15.dp)
                                    Spacer(Modifier.width(6.dp))
                                    Text(groPhone, style = MaterialTheme.typography.labelMedium)
                                }
                            }
                            if (groEmail.isNotEmpty()) {
                                OutlinedButton(
                                    shape = RoundedCornerShape(50),
                                    border = BorderStroke(1.dp, palette.onHero.copy(alpha = 0.4f)),
                                    onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$groEmail"))) } },
                                ) {
                                    MinimalIcon(UiIcon.MAIL, palette.onHero, 15.dp)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Email", style = MaterialTheme.typography.labelMedium, color = palette.onHero)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Raise Dispute card
        item {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, palette.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().clickable { showDispute = !showDispute },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            MinimalIcon(UiIcon.DISPUTE, palette.warning, 18.dp)
                            Text(stringResource(R.string.raise_dispute), style = MaterialTheme.typography.titleSmall)
                        }
                        Text(if (showDispute) "Hide" else "Open", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                    }
                    if (showDispute) {
                        OutlinedTextField(
                            value = disputeReason,
                            onValueChange = { disputeReason = it.take(2000) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            label = { Text(stringResource(R.string.dispute_reason)) },
                        )
                        Button(
                            enabled = downloadEnabled && disputeReason.trim().length >= 5,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(50),
                            onClick = {
                                onRaiseDispute(disputeReason)
                                disputeReason = ""
                                showDispute = false
                            },
                        ) { Text(stringResource(R.string.submit_dispute)) }
                    }
                }
            }
        }

        // Active notices
        if (notices != null && notices.length() > 0) {
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, palette.border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(stringResource(R.string.active_notices_title), style = MaterialTheme.typography.titleSmall)
                        for (ni in 0 until notices.length()) {
                            val n = notices.getJSONObject(ni)
                            Text(
                                "• ${n.optString("notice_type").replace('_', ' ')} (${n.optString("sent_at").take(10)})",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        // Diagnostics & permissions
        item {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, palette.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().clickable { showDiagnostics = !showDiagnostics },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            MinimalIcon(UiIcon.SETTINGS, MaterialTheme.colorScheme.onSurface, 18.dp)
                            Text(stringResource(R.string.device_diagnostics), style = MaterialTheme.typography.titleSmall)
                        }
                        Text(if (showDiagnostics) "Hide" else "Open", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    if (showDiagnostics) DeviceDiagnostics()
                    if (state.deviceOwner) {
                        HorizontalDivider(color = palette.border)
                        TextButton(onClick = { showEmergency = !showEmergency }) {
                            Text(stringResource(R.string.emergency_unlock_toggle))
                        }
                        if (showEmergency) {
                            OutlinedTextField(
                                value = emergencyCode,
                                onValueChange = { emergencyCode = it.take(16) },
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                label = { Text(stringResource(R.string.emergency_unlock_code)) },
                                singleLine = true,
                            )
                            Button(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(50),
                                enabled = emergencyCode.trim().length == 8,
                                onClick = {
                                    if (onEmergencyUnlock(context as? Activity, emergencyCode)) {
                                        emergencyCode = ""
                                        showEmergency = false
                                    }
                                },
                            ) { Text(stringResource(R.string.emergency_unlock_submit)) }
                        }
                    }
                }
            }
        }

        // Account & Sign Out card
        item {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, palette.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.agreement_number, record.getString("id").take(8) + "…"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(stringResource(R.string.statement_date, record.getString("as_of")), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedButton(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, palette.border),
                        enabled = !state.busy,
                        onClick = onSignOut,
                    ) { Text(stringResource(R.string.sign_out)) }
                }
            }
        }
    }
}

@Composable
private fun InlineBanner(text: String, bg: Color, fg: Color) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = bg,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(text, modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp), color = fg, style = MaterialTheme.typography.bodySmall)
    }
}
