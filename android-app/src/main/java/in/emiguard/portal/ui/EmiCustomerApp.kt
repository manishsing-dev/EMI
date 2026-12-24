package `in`.emiguard.portal.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.*
import `in`.emiguard.portal.R
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

private val HOW_TO_TOPICS = listOf(
    "Linking an EMI account" to "Use the verified email invited by your shop. Your account shows only your own agreements.",
    "Understanding the dashboard" to "Check your balance, next due date, progress bar, and smartphone status at a glance.",
    "Checking installments" to "Open the EMI tab to see paid checkmarks, next due, and upcoming installments.",
    "Viewing payment instructions" to "Scan your shop’s UPI QR. Payments update once verified by the shop.",
    "Reviewing payment history" to "Every confirmed payment appears in Payments with a downloadable JSON receipt record.",
    "Contacting the shop" to "Tap Call or Email inside Shop & Grievance Support. Emergency 112/100/108 stay always available.",
    "Understanding device information" to "My Device shows your phone model, sync time, and verified communication status — never contacts or GPS.",
    "Completing repayment" to "When your balance reaches ₹0, the agreement enters UNLOCK_PENDING until the phone confirms release.",
)

private fun openDial(context: android.content.Context, phone: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) }
}

private fun openMail(context: android.content.Context, email: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$email"))) }
}

@Composable
internal fun EmiCustomerApp(
    state: PortalState,
    themeMode: EmiThemeMode,
    onChangeTheme: (EmiThemeMode) -> Unit,
    notificationsGranted: Boolean,
    downloadEnabled: Boolean,
    onRequestNotifications: () -> Unit,
    onRefresh: () -> Unit,
    onScanAgreement: ((String) -> Unit)?,
    onSignOut: () -> Unit,

    onRaiseDispute: (String, String) -> Unit,
    onDownload: (String, String?) -> Unit,
    onEmergencyUnlock: (Activity?, String) -> Boolean,
) {
    var showAgreementScanner by remember { mutableStateOf(false) }
    var scanError by remember { mutableStateOf(false) }
    if (showAgreementScanner && onScanAgreement != null) {
        QrScannerOverlay(
            title = "Scan agreement QR",
            subtitle = "Ask your shop for the customer agreement QR.",
            onScanned = { raw ->
                showAgreementScanner = false
                val code = `in`.emiguard.portal.CustomerInvitation.code(raw)
                scanError = code == null
                if (code != null) onScanAgreement(code)
            },
            onDismiss = { showAgreementScanner = false },
            allowManualAgreementCode = true,
        )
    }
    val tokens = emiTokens(themeMode)
    val context = LocalContext.current
    var activeTab by rememberSaveable { mutableStateOf(EmiNavTab.HOME) }
    var paymentSection by rememberSaveable { mutableStateOf("schedule") }
    var selectedId by rememberSaveable(state.linkedStatement) { mutableStateOf(state.linkedStatement) }
    var showNotificationsSheet by remember { mutableStateOf(false) }
    var showTutorialsSheet by remember { mutableStateOf(false) }
    var showPaymentInfoSheet by remember { mutableStateOf(false) }
    var expandTerms by rememberSaveable { mutableStateOf(false) }
    var showDispute by rememberSaveable { mutableStateOf(false) }
    var disputeReason by remember { mutableStateOf("") }
    var showEmergency by rememberSaveable { mutableStateOf(false) }
    var emergencyCode by remember { mutableStateOf("") }

    var showShopDisplay by rememberSaveable { mutableStateOf(false) }

    val count = state.agreements.length()
    val safeIdx = `in`.emiguard.portal.CustomerInvitation.statementIndex(
        List(count) { state.agreements.getJSONObject(it).getString("id") }, selectedId
    ) ?: 0
    val activeRecord = if (count > 0) state.agreements.getJSONObject(safeIdx) else null
    val activePolicy = activeRecord?.let { state.policies[it.getString("id")] }
    val notices = activePolicy?.optJSONArray("recent_notices")
    val hasAlerts = (notices != null && notices.length() > 0) || (activePolicy?.optInt("dpd", 0) ?: 0) > 0

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            if (BuildConfig.DEBUG || BuildConfig.IS_DPC_QA_BUILD || BuildConfig.IS_CORPORATE_MDM) {
                val mode = if (EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) {
                    if (BuildConfig.IS_CORPORATE_MDM) "corporate asset controls active"
                    else "real restrictions enabled (spare handset only)"
                } else {
                    "restrictions disabled (safe mode)"
                }
                val bannerText = when {
                    BuildConfig.IS_CORPORATE_MDM -> "SAFETY GUARD · COMPANY-OWNED ASSET · $mode"
                    BuildConfig.IS_DPC_QA_BUILD -> "SPARE-HANDSET DPC QA · NOT FOR CUSTOMER DEVICES · profile=${EmiguardFeatureFlags.PROFILE} · $mode"
                    else -> "${BuildConfig.DISTRIBUTION} · profile=${EmiguardFeatureFlags.PROFILE} · $mode"
                }
                val bannerColor = if (BuildConfig.IS_DPC_QA_BUILD && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) {
                    MaterialTheme.colorScheme.errorContainer
                } else {
                    MaterialTheme.colorScheme.surfaceVariant
                }
                val textColor = if (BuildConfig.IS_DPC_QA_BUILD && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) {
                    MaterialTheme.colorScheme.onErrorContainer
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                }
                Surface(color = bannerColor, modifier = Modifier.fillMaxWidth()) {
                    Text(bannerText,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                        color = textColor,
                        style = MaterialTheme.typography.labelMedium)
                }
            }
        },
        bottomBar = {
            EmiBottomNavigation(active = activeTab, tokens = tokens, onSelect = { activeTab = it })
        },
    ) { padding ->
        BoxWithConstraints(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentAlignment = Alignment.TopCenter,
        ) {
            val isWide = maxWidth >= 600.dp
            val contentModifier = Modifier
                .fillMaxSize()
                .widthIn(max = if (maxWidth >= 840.dp) 820.dp else 680.dp)

            if (activeRecord == null) {
                Column(modifier = contentModifier.padding(EmiSpacing.xl), verticalArrangement = Arrangement.spacedBy(EmiSpacing.lg)) {
                    if (state.busy) {
                        EmiSkeleton(Modifier.height(140.dp), tokens)
                        EmiSkeleton(Modifier.height(90.dp), tokens)
                        EmiSkeleton(Modifier.height(64.dp), tokens)
                    } else if (state.error != null) {
                        EmiErrorState(stringResource(state.error), tokens, onRetry = onRefresh)
                        EmiEmptyState(
                            title = "Unable to load agreements",
                            body = "No placeholder balances are shown while offline. Check your connection and retry.",
                            tokens = tokens,
                            actionLabel = "Retry",
                            onAction = onRefresh,
                        )
                    } else {
                        EmiEmptyState(
                            title = stringResource(R.string.no_agreements),
                            body = "Sign in with the verified phone number or email your shop has on file, then scan the customer invitation.",
                            tokens = tokens,
                            actionLabel = stringResource(R.string.refresh),
                            onAction = onRefresh,
                        )
                    }
                    if (onScanAgreement != null) {
                        Button(onClick = { scanError = false; showAgreementScanner = true },
                            enabled = !state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                            Text("Scan agreement QR")
                        }
                        if (scanError) Text("Ask your shop for the app agreement QR. Agreement IDs, statement links and activation codes cannot link your account.",
                            color = MaterialTheme.colorScheme.error)
                    }
                    OutlinedButton(onClick = onSignOut, shape = RoundedCornerShape(EmiRadius.pill), modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                        Text(stringResource(R.string.sign_out))
                    }
                }
                return@BoxWithConstraints
            }

            val scheduleJson = activeRecord.getJSONArray("schedule")
            val entriesJson = activeRecord.getJSONArray("entries")
            val schedulePairs = remember(activeRecord) {
                (0 until scheduleJson.length()).map { i ->
                    val o = scheduleJson.getJSONObject(i)
                    o.getString("day") to o.getLong("amount")
                }
            }
            val paidTotal = remember(activeRecord) {
                (0 until entriesJson.length()).sumOf { entriesJson.getJSONObject(it).getLong("amount") }
            }
            val (summary, installments) = remember(schedulePairs, paidTotal) {
                EmiFormat.summarize(schedulePairs, paidTotal)
            }
            val agreementId = activeRecord.getString("id")
            val agreementRef = agreementId.take(8).uppercase()
            val lastPayment = remember(entriesJson) {
                if (entriesJson.length() == 0) null
                else (0 until entriesJson.length())
                    .map { entriesJson.getJSONObject(it) }
                    .maxByOrNull { it.optString("day") }
            }
            val remainingCount = (summary.totalCount - summary.completedCount).coerceAtLeast(0)
            val shopName = activePolicy?.optString("shop_name")?.takeIf { it.isNotBlank() && it != "null" } ?: activeRecord.optString("shop")
            val customerName = activeRecord.optString("customer")
            val deviceModel = activeRecord.optString("device")
            val upiVpa = activePolicy?.optString("upi_vpa")?.trim().orEmpty()
            val dpd = activePolicy?.optInt("dpd", 0) ?: 0
            val onHold = activeRecord.optBoolean("on_hold")
            val gro = activePolicy?.optJSONObject("gro")
            val groName = gro?.optString("name")?.trim().orEmpty()
            val groPhone = gro?.optString("phone")?.trim().orEmpty()
            val groEmail = gro?.optString("email")?.trim().orEmpty()
            val lastSyncText = state.lastSync?.let { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(it)) } ?: "Not synced yet"

            val releaseConfirmed = activePolicy?.optString("compliance_state") == "RELEASED_COMPLETED"
            val (statusLabel, statusTone) = when {
                onHold -> "Dispute hold" to EmiBadgeTone.WARNING
                summary.balancePaise == 0L && releaseConfirmed -> "Released" to EmiBadgeTone.SUCCESS
                summary.balancePaise == 0L -> "Release unconfirmed" to EmiBadgeTone.INFO
                dpd >= 30 -> "Payment overdue" to EmiBadgeTone.WARNING
                dpd > 0 -> "Reminder active" to EmiBadgeTone.WARNING
                else -> "Active agreement" to EmiBadgeTone.SUCCESS
            }

            LazyColumn(
                modifier = contentModifier,
                contentPadding = PaddingValues(horizontal = EmiSpacing.lg, vertical = EmiSpacing.md),
                verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
            ) {
                // State C: Offline OR failed background sync stale-data banner (EMI-V019-03)
                val dpcPrefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, android.content.Context.MODE_PRIVATE)
                val bgSyncFailed = state.enrolledByDevice &&
                    dpcPrefs.getLong("last_bg_sync_at", 0L) > dpcPrefs.getLong("last_successful_sync", 0L) &&
                    !dpcPrefs.getString("last_bg_sync_error", null).isNullOrBlank()
                if (state.offline || bgSyncFailed) {
                    val staleTitle = if (state.offline) {
                        "Offline · Showing saved data"
                    } else {
                        "Sync failed · Showing saved data"
                    }
                    item {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.md),
                            color = tokens.warningSoft,
                            border = BorderStroke(1.dp, tokens.warning.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(EmiSpacing.md),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(staleTitle, style = MaterialTheme.typography.titleSmall, color = tokens.warning)
                                    Text("Last synced: $lastSyncText. Balances may be outdated.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                TextButton(onClick = onRefresh, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                                    Text("Retry", color = tokens.warning)
                                }
                            }
                        }
                    }
                }
                // State E: EMI fully completed celebration card
                if (summary.balancePaise == 0L) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.lg),
                            color = tokens.successSoft,
                            border = BorderStroke(1.dp, tokens.success.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("Congratulations — EMI Completed!", style = MaterialTheme.typography.titleMedium, color = tokens.success)
                                Text(
                                    "Total paid: ${EmiFormat.inr(summary.paidPaise)}. " +
                                        if (releaseConfirmed) "Device release has been confirmed." else "Device release acknowledgment is pending confirmation.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
                // Global error / notice feedback
                state.error?.let { err ->
                    item { EmiErrorState(stringResource(err), tokens, onRetry = onRefresh) }
                }
                state.notice?.let { msg ->
                    item {
                        Surface(shape = RoundedCornerShape(EmiRadius.md), color = tokens.successSoft, modifier = Modifier.fillMaxWidth()) {
                            Text(stringResource(msg), modifier = Modifier.padding(EmiSpacing.md), color = tokens.success, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }

                when (activeTab) {
                    EmiNavTab.HOME -> {
                        item { ShopHeader() }
                        if (onScanAgreement != null) item {
                            OutlinedButton(onClick = { scanError = false; showAgreementScanner = true },
                                enabled = !state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                                Text("Scan agreement QR")
                            }
                            if (scanError) Text("Ask your shop for the app agreement QR. Agreement IDs, statement links and activation codes cannot link your account.",
                                color = MaterialTheme.colorScheme.error)
                        }
                        item {
                            EmiTopBar(
                                greeting = "Hello, ${EmiFormat.firstName(customerName)}",
                                shopName = if (count > 1) "$shopName · $count devices" else shopName,
                                initials = EmiFormat.initials(customerName),
                                busy = state.busy,
                                hasAlerts = hasAlerts,
                                tokens = tokens,
                                onRefresh = onRefresh,
                                onOpenNotifications = { showNotificationsSheet = true },
                                onOpenProfile = { activeTab = EmiNavTab.SUPPORT },
                            )
                        }
                        item {
                            val osState = remember(state.deviceOwner, state.lastSync) {
                                DeviceControlManager.readActualOsState(context)
                            }
                            val serialTail = activePolicy?.optString("serial_tail")?.takeIf { it.isNotBlank() && it != "null" }
                            val employeeCode = activePolicy?.optString("employee_code")?.takeIf { it.isNotBlank() && it != "null" }
                            val department = activePolicy?.optString("department")?.takeIf { it.isNotBlank() && it != "null" }
                            val assetRef = activePolicy?.optString("enrollment_reference")?.takeIf { it.isNotBlank() && it != "null" } ?: agreementRef
                            val shopPhone = activePolicy?.optString("shop_phone")?.takeIf { it.isNotBlank() && it != "null" }
                            val isCorp = BuildConfig.IS_CORPORATE_MDM || activePolicy?.optString("management_mode") == "corporate_mdm"
                            val detailRows = buildList {
                                add("Company" to shopName)
                                add("Employee" to customerName)
                                if (employeeCode != null) add("Employee ID" to employeeCode)
                                if (department != null) add("Department" to department)
                                add("Device" to deviceModel)
                                if (serialTail != null) add("Serial" to "••••$serialTail")
                                add("Asset ID" to assetRef)
                                add("Mode" to if (isCorp) "Company-Owned MDM" else if (state.deviceOwner) "Device Owner" else "Unmanaged")
                                add("Last sync" to lastSyncText)
                                osState.forEach { (k, v) -> add(k to v) }
                            }
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(EmiSpacing.lg),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            if (isCorp) "Company Asset & Employee Details" else "Assigned Device & Profile",
                                            style = MaterialTheme.typography.titleMedium,
                                        )
                                        Text(
                                            if (state.deviceOwner) "Protected" else "Unmanaged",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (state.deviceOwner) tokens.success else tokens.warning,
                                        )
                                    }
                                    detailRows.forEach { (label, value) ->
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(
                                                label,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                            Text(
                                                value,
                                                style = MaterialTheme.typography.bodySmall,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                    if (isCorp) {
                                        HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                                        Text("Monthly Sales Goal & Gift Release", style = MaterialTheme.typography.titleSmall)
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text("Completed sales", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(EmiFormat.inr(summary.paidPaise), style = MaterialTheme.typography.bodySmall)
                                        }
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text("Remaining to gift release", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(
                                                if (summary.balancePaise == 0L) "Goal achieved — ready to release" else EmiFormat.inr(summary.balancePaise),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (summary.balancePaise == 0L) tokens.success else MaterialTheme.colorScheme.onSurface,
                                            )
                                        }
                                    }
                                    if (shopPhone != null) {
                                        OutlinedButton(
                                            onClick = { openDial(context, shopPhone) },
                                            shape = RoundedCornerShape(EmiRadius.pill),
                                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 44.dp),
                                        ) {
                                            Text("Call IT / Company Support ($shopPhone)")
                                        }
                                    }
                                    if (isCorp) {
                                        Text(
                                            "Company-managed device notice: This phone is owned by $shopName. IT admins can lock, unlock, ring, release, or remotely wipe this asset. It does not monitor contacts, photos, SMS, call logs, or background location. Emergency calls (112 / 100 / 108) always work.",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }
                        if (count > 1) {
                            item {
                                Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    for (i in 0 until count) {
                                        val rec = state.agreements.getJSONObject(i)
                                        val selected = i == safeIdx
                                        FilterChip(
                                            selected = selected,
                                            onClick = { selectedId = rec.getString("id") },
                                            label = { Text("${i + 1}. ${rec.optString("device")}", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                        )
                                    }
                                }
                            }
                        }
                        // Respectful overdue reminder (non-threatening)
                        if (dpd > 0 && summary.balancePaise > 0L) {
                            item {
                                Surface(shape = RoundedCornerShape(EmiRadius.md), color = tokens.warningSoft, border = BorderStroke(1.dp, tokens.warning.copy(alpha = 0.35f)), modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(EmiSpacing.md), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text("Payment due reminder ($dpd day${if (dpd == 1) "" else "s"} past due)", style = MaterialTheme.typography.titleSmall, color = tokens.warning)
                                        Text("If you need assistance or want to raise a payment query, contact the shop or open a dispute. Emergency numbers remain active.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                        item {
                            EmiBalanceCard(
                                deviceName = "$deviceModel · #$agreementRef",
                                balanceText = EmiFormat.inr(summary.balancePaise),
                                nextDueText = summary.nextDue?.let { EmiFormat.inr(it.remainingPaise) },
                                nextDueDate = summary.nextDue?.day,
                                progress = summary.progress,
                                paidSummary = "Paid ${EmiFormat.inr(summary.paidPaise)} of ${EmiFormat.inr(summary.totalPaise)} · ${summary.completedCount} done, $remainingCount left",
                                primaryActionLabel = if (summary.balancePaise > 0L) "Show owner UPI QR" else null,
                                tokens = tokens,
                                onPrimaryAction = { showPaymentInfoSheet = true },
                            )
                        }
                        if (lastPayment != null) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = EmiSpacing.lg, vertical = EmiSpacing.md),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column {
                                            Text("Last payment", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(lastPayment.optString("day") + " · " + lastPayment.optString("reference"), style = MaterialTheme.typography.bodySmall)
                                        }
                                        Text(EmiFormat.inr(lastPayment.optLong("amount")), style = MaterialTheme.typography.titleSmall, color = tokens.success)
                                    }
                                }
                            }
                        }
                        if (isWide) {
                            item {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
                                    Box(Modifier.weight(1f)) {
                                        EmiProgressCard(
                                            EmiFormat.inr(summary.totalPaise), EmiFormat.inr(summary.paidPaise),
                                            EmiFormat.inr(summary.balancePaise), summary.completedCount,
                                            summary.totalCount, summary.progress, tokens,
                                        )
                                    }
                                    Box(Modifier.weight(1f)) {
                                        EmiDeviceCard(
                                            model = deviceModel, agreementRef = agreementId.take(8).uppercase(),
                                            statusLabel = statusLabel, statusTone = statusTone,
                                            lastSyncText = lastSyncText,
                                            modeLabel = if (state.deviceOwner) "Managed test mode" else "Standard app (simulated protection)",
                                            tokens = tokens,
                                        )
                                    }
                                }
                            }
                        } else {
                            item {
                                EmiProgressCard(
                                    EmiFormat.inr(summary.totalPaise), EmiFormat.inr(summary.paidPaise),
                                    EmiFormat.inr(summary.balancePaise), summary.completedCount,
                                    summary.totalCount, summary.progress, tokens,
                                )
                            }
                        }
                        // Quick Actions (aligned to 4 primary destinations)
                        item {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                QuickActionPill(Modifier.weight(1f), "UPI QR", EmiIconKind.UPI, tokens) { showPaymentInfoSheet = true }
                                QuickActionPill(Modifier.weight(1f), "Schedule", EmiIconKind.EMI, tokens) { paymentSection = "schedule"; activeTab = EmiNavTab.PAYMENTS }
                                QuickActionPill(Modifier.weight(1f), "History", EmiIconKind.PAYMENTS, tokens) { paymentSection = "history"; activeTab = EmiNavTab.PAYMENTS }
                                QuickActionPill(Modifier.weight(1f), "Support", EmiIconKind.PHONE, tokens) { activeTab = EmiNavTab.SUPPORT }
                            }
                        }
                        if (!isWide) {
                            item {
                                EmiDeviceCard(
                                    model = deviceModel, agreementRef = agreementId.take(8).uppercase(),
                                    statusLabel = statusLabel, statusTone = statusTone,
                                    lastSyncText = lastSyncText,
                                    modeLabel = if (state.deviceOwner) "Managed test mode" else "Standard app (simulated protection)",
                                    tokens = tokens,
                                )
                            }
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notificationsGranted) {
                            item {
                                Surface(shape = RoundedCornerShape(EmiRadius.md), color = tokens.infoSoft, modifier = Modifier.fillMaxWidth()) {
                                    Row(modifier = Modifier.padding(EmiSpacing.md), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(stringResource(R.string.permission_notifications_title), style = MaterialTheme.typography.bodySmall, color = tokens.info, modifier = Modifier.weight(1f))
                                        TextButton(onClick = onRequestNotifications, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                                            Text(stringResource(R.string.permission_allow_notifications), color = tokens.info)
                                        }
                                    }
                                }
                            }
                        }
                        // Upcoming installments (next 3)
                        val upcoming = installments.filter { !it.isPaid }.take(3)
                        item { EmiSectionHeader("Upcoming installments", "View all") { paymentSection = "schedule"; activeTab = EmiNavTab.PAYMENTS } }
                        if (upcoming.isEmpty()) {
                            item { EmiEmptyState("All installments paid", "Your agreement balance is ₹0. Thank you!", EmiIconKind.CHECK, tokens) }
                        } else {
                            items(upcoming, key = { it.seq }) { inst -> EmiInstallmentCard(inst, tokens) }
                        }
                    }

                    EmiNavTab.PAYMENTS -> {
                        item { EmiSectionHeader("Payments & EMI schedule", if (expandTerms) "Hide terms" else "Show terms") { expandTerms = !expandTerms } }
                        item {
                            Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                FilterChip(
                                    selected = paymentSection == "schedule",
                                    onClick = { paymentSection = "schedule" },
                                    label = { Text("Schedule (${installments.size})") },
                                )
                                FilterChip(
                                    selected = paymentSection == "history",
                                    onClick = { paymentSection = "history" },
                                    label = { Text("History (${entriesJson.length()})") },
                                )
                            }
                        }
                        item {
                            EmiProgressCard(
                                EmiFormat.inr(summary.totalPaise), EmiFormat.inr(summary.paidPaise),
                                EmiFormat.inr(summary.balancePaise), summary.completedCount,
                                summary.totalCount, summary.progress, tokens,
                            )
                        }
                        item {
                            AnimatedVisibility(visible = expandTerms, enter = fadeIn(), exit = fadeOut()) {
                                Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("Device: $deviceModel", style = MaterialTheme.typography.bodyMedium)
                                        Text("Agreement ID: $agreementRef", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text("Statement date: ${activeRecord.optString("as_of")}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text("Original selling price: ${EmiFormat.inr(activeRecord.optLong("price"))}", style = MaterialTheme.typography.bodySmall)
                                        Text("Down payment: ${EmiFormat.inr(activeRecord.optLong("deposit"))}", style = MaterialTheme.typography.bodySmall)
                                        Text("Status: $statusLabel", style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }
                        }
                        item {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                OutlinedButton(
                                    modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                                    shape = RoundedCornerShape(EmiRadius.pill),
                                    enabled = downloadEnabled,
                                    onClick = { onDownload(agreementId, null) },
                                ) { Text("Save agreement") }
                                if (summary.balancePaise > 0L) {
                                    EmiPrimaryButton("Pay via UPI", modifier = Modifier.weight(1f)) { showPaymentInfoSheet = true }
                                }
                            }
                        }
                        if (paymentSection == "schedule") {
                            item { EmiSectionHeader("Installment schedule (${installments.size})") }
                            items(installments, key = { "sch-${it.seq}" }) { inst -> EmiInstallmentCard(inst, tokens) }
                        } else {
                            item { EmiSectionHeader("Recorded payments & receipts") }
                            if (entriesJson.length() == 0) {
                                item {
                                    EmiEmptyState(
                                        title = stringResource(R.string.no_payments),
                                        body = "Confirmed cash, UPI, or bank transfer payments appear here with receipts.",
                                        icon = EmiIconKind.PAYMENTS,
                                        tokens = tokens,
                                    )
                                }
                            } else {
                                items(entriesJson.length()) { i ->
                                    val e = entriesJson.getJSONObject(i)
                                    val ref = e.getString("reference")
                                    EmiPaymentCard(
                                        reference = ref,
                                        day = e.getString("day"),
                                        amountText = EmiFormat.inr(e.getLong("amount")),
                                        statusLabel = "Recorded",
                                        enabled = downloadEnabled,
                                        tokens = tokens,
                                        onReceipt = { onDownload(agreementId, ref) },
                                    )
                                }
                            }
                        }
                    }

                    EmiNavTab.DEVICE -> {
                        item { ShopHeader() }
                        item { EmiSectionHeader("My smartphone") }
                        item {
                            EmiDeviceCard(
                                model = deviceModel,
                                agreementRef = agreementId.take(8).uppercase(),
                                statusLabel = statusLabel,
                                statusTone = statusTone,
                                lastSyncText = lastSyncText,
                                modeLabel = buildString {
                                    append(if (state.enrolledByDevice) "Device-bound enrollment · Auto-synced" else "Linked account session")
                                    append(" · ")
                                    append(
                                        when {
                                            BuildConfig.IS_DPC_QA_BUILD && state.deviceOwner && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED ->
                                                "Spare-handset DPC QA (physical restrictions active — not for customer devices)"
                                            state.deviceOwner ->
                                                "Authorized test mode (commercial restrictions disabled)"
                                            else ->
                                                "Standard EMIGuard customer app"
                                        }
                                    )
                                },
                                tokens = tokens,
                            )
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text("Privacy & safety guarantee", style = MaterialTheme.typography.titleSmall)
                                    Text("EMIGuard never reads contacts, photos, SMS, call logs, or background location. Real consumer financing restrictions remain disabled pending official authorization.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text("Detected: ${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        item {
                            EmiSupportCard(
                                groName = groName, groPhone = groPhone, groEmail = groEmail, tokens = tokens,
                                onCall = { openDial(context, it) }, onEmail = { openMail(context, it) }, onEmergencyDial = { openDial(context, it) },
                            )
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.md)) {
                                    if (state.deviceOwner) {
                                        HorizontalDivider(color = tokens.border)
                                        TextButton(onClick = { showEmergency = !showEmergency }, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                                            Text(stringResource(R.string.emergency_unlock_toggle))
                                        }
                                        if (showEmergency) {
                                            ShopLogo(84.dp)
                                            EmiTextField(emergencyCode, { emergencyCode = it.filter { c -> c.isLetterOrDigit() }.take(24) }, stringResource(R.string.emergency_unlock_code))
                                            Spacer(Modifier.height(8.dp))
                                            EmiPrimaryButton(stringResource(R.string.emergency_unlock_submit), enabled = emergencyCode.length == 24, modifier = Modifier.fillMaxWidth()) {
                                                if (onEmergencyUnlock(context as? Activity, emergencyCode)) {
                                                    emergencyCode = ""
                                                    showEmergency = false
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    EmiNavTab.SUPPORT -> {
                        item { ShopHeader() }
                        item { EmiSectionHeader("Shop support & account") }
                        if (BuildConfig.IS_HARDWARE_QA_BUILD) {
                            item { HardwareQaPanel(onSyncNow = onRefresh) }
                        }
                        item { CustomerAssistance(onRequestNotifications) }
                        item {
                            EmiSupportCard(
                                groName = groName, groPhone = groPhone, groEmail = groEmail, tokens = tokens,
                                onCall = { openDial(context, it) }, onEmail = { openMail(context, it) }, onEmergencyDial = { openDial(context, it) },
                            )
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    Text("Payment dispute & lost-device help", style = MaterialTheme.typography.titleSmall)
                                    Text("Report a billing question or notify your shop if this device is lost or stolen. Reporting never deletes receipts or agreement history.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    OutlinedButton(
                                        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                        shape = RoundedCornerShape(EmiRadius.pill),
                                        onClick = { showDispute = !showDispute },
                                    ) { Text(if (showDispute) "Cancel report" else "Raise dispute / report issue") }
                                    if (showDispute) {
                                        EmiTextField(disputeReason, { disputeReason = it.take(2000) }, stringResource(R.string.dispute_reason), singleLine = false)
                                        EmiPrimaryButton(stringResource(R.string.submit_dispute), enabled = downloadEnabled && disputeReason.trim().length >= 5, modifier = Modifier.fillMaxWidth()) {
                                            onRaiseDispute(agreementId, disputeReason)
                                            disputeReason = ""
                                            showDispute = false
                                        }
                                    }
                                }
                            }
                        }
                        item { Text("EMIGuard · " + BuildConfig.VERSION_NAME, style = MaterialTheme.typography.bodySmall) }
                        item {
                            OutlinedButton(onClick = { showShopDisplay = !showShopDisplay }, modifier = Modifier.fillMaxWidth()) {
                                Text(if (showShopDisplay) "Hide display options" else "Shop display & lost-device preview")
                            }
                        }
                        if (showShopDisplay) item { ShopWallpaper() }
                        if (state.deviceOwner) item {
                            SyncStatus(context)
                            val alerts = remember { context.getSharedPreferences(AccountAlerts.PREFS, Context.MODE_PRIVATE) }
                            var optedIn by remember { mutableStateOf(alerts.getBoolean("enabled", false)) }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Private account alerts after device sync", modifier = Modifier.weight(1f))
                                Switch(checked = optedIn, onCheckedChange = {
                                    optedIn = it
                                    if (it) {
                                        alerts.edit().putBoolean("enabled", true).apply()
                                        if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted) onRequestNotifications()
                                    } else AccountAlerts.disable(context)
                                })
                            }
                        }
                        if (state.deviceOwner && BuildConfig.PUSH_CONFIGURED) item {
                            val prefs = remember { context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE) }
                            var enabled by remember { mutableStateOf(prefs.getBoolean("push_enabled", true)) }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Instant sync · Background checks continue when off", modifier = Modifier.weight(1f))
                                Switch(checked = enabled, onCheckedChange = {
                                    enabled = it
                                    prefs.edit().putBoolean("push_enabled", it).apply()
                                    DeviceSyncJobService.wake(context)
                                })
                            }
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(customerName, style = MaterialTheme.typography.titleLarge)
                                    Text("$shopName · $count linked agreement${if (count == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    Text("Appearance", style = MaterialTheme.typography.titleSmall)
                                    Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                        EmiThemeMode.entries.forEach { mode ->
                                            FilterChip(
                                                selected = themeMode == mode,
                                                onClick = { onChangeTheme(mode) },
                                                label = { Text(mode.name.lowercase().replaceFirstChar { it.uppercase() }) },
                                            )
                                        }
                                    }
                                    Text("Language: follows device setting (English / Hindi / Gujarati supported).", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        item {
                            Surface(shape = RoundedCornerShape(EmiRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border), modifier = Modifier.fillMaxWidth()) {
                                Column {
                                    ProfileRow("How to use EMIGuard", "Interactive 8-topic guide", EmiIconKind.HELP) { showTutorialsSheet = true }
                                    HorizontalDivider(color = tokens.border)
                                    ProfileRow("Notifications & permissions", if (notificationsGranted) "Allowed" else "Action needed", EmiIconKind.BELL) {
                                        runCatching {
                                            context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                                        }
                                    }
                                    HorizontalDivider(color = tokens.border)
                                    ProfileRow("About EMIGuard", "Version ${BuildConfig.VERSION_NAME} · Commercial locks disabled", EmiIconKind.INFO) {}
                                }
                            }
                        }
                        item {
                            OutlinedButton(
                                onClick = onSignOut,
                                shape = RoundedCornerShape(EmiRadius.pill),
                                border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.5f)),
                                modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            ) { Text(stringResource(R.string.sign_out), color = tokens.danger) }
                        }
                    }
                }
            }

            // Bottom sheets
            if (showPaymentInfoSheet) {
                EmiBottomSheet("Payment instructions", { showPaymentInfoSheet = false }) {
                    Text("Amount due: ${EmiFormat.inr(summary.nextDue?.remainingPaise ?: summary.balancePaise)}", style = MaterialTheme.typography.titleMedium)
                    Text("Total outstanding: ${EmiFormat.inr(summary.balancePaise)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val uri = remember(upiVpa, shopName) { OwnerUpi.uri(upiVpa, shopName) }
                    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (summary.balancePaise <= 0L) {
                            Text("No outstanding payment")
                        } else if (uri == null) {
                            Text("The shop has no valid UPI QR code configured. Contact the owner.")
                        } else {
                            val image = remember(uri) {
                                val matrix = OwnerUpi.matrix(uri)
                                val pixels = IntArray(512 * 512) { if (matrix[it % 512, it / 512]) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
                                android.graphics.Bitmap.createBitmap(pixels, 512, 512, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
                            }
                            androidx.compose.foundation.Image(image, "Owner UPI QR for " + shopName, Modifier.size(224.dp), filterQuality = androidx.compose.ui.graphics.FilterQuality.None)
                            Text(shopName, style = MaterialTheme.typography.titleMedium)
                            Text(upiVpa, style = MaterialTheme.typography.bodyMedium)
                            Text("Check the recipient and enter the amount in your UPI app. Your balance changes after the shop verifies payment.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            if (showNotificationsSheet) {
                EmiBottomSheet("Notifications & notices", { showNotificationsSheet = false }) {
                    if (notices == null || notices.length() == 0) {
                        Text("No recent compliance notices. You're all caught up!", style = MaterialTheme.typography.bodyMedium)
                    } else {
                        for (i in 0 until notices.length()) {
                            val n = notices.getJSONObject(i)
                            Text("• ${n.optString("notice_type").replace('_', ' ')} (${n.optString("sent_at").take(10)})", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            if (showTutorialsSheet) {
                EmiBottomSheet("How to use EMIGuard", { showTutorialsSheet = false }) {
                    Text("Simulated learning guide — no real data or device settings changed.", style = MaterialTheme.typography.bodySmall, color = tokens.info)
                    LazyColumn(modifier = Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(HOW_TO_TOPICS) { (title, body) ->
                            Surface(shape = RoundedCornerShape(EmiRadius.md), color = tokens.subtleSurface, modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(EmiSpacing.md)) {
                                    Text(title, style = MaterialTheme.typography.titleSmall)
                                    Text(body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickActionPill(
    modifier: Modifier,
    label: String,
    icon: EmiIconKind,
    tokens: EmiSemanticColors,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.defaultMinSize(minHeight = 68.dp).clip(RoundedCornerShape(EmiRadius.md)).clickable(onClick = onClick),
        shape = RoundedCornerShape(EmiRadius.md),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(
            modifier = Modifier.padding(vertical = 10.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            EmiIcon(icon, tokens.brandAccent, 19.dp)
            Text(label, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun ProfileRow(title: String, subtitle: String, icon: EmiIconKind, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).clickable(onClick = onClick).padding(horizontal = EmiSpacing.lg, vertical = EmiSpacing.sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
    ) {
        EmiIcon(icon, MaterialTheme.colorScheme.onSurfaceVariant, 20.dp)
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        EmiIcon(EmiIconKind.CHEVRON, MaterialTheme.colorScheme.onSurfaceVariant, 16.dp)
    }
}

@Composable
private fun SyncStatus(context: Context) {
    val prefs = remember(context) { context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE) }
    var attempt by remember { mutableLongStateOf(prefs.getLong("last_bg_sync_at", 0L)) }
    var errorCode by remember { mutableStateOf(prefs.getString("last_bg_sync_error", null)) }
    var failureReason by remember { mutableStateOf(prefs.getString("last_bg_sync_reason", null)) }
    var failedStep by remember { mutableStateOf(prefs.getString("last_bg_sync_step", null)) }
    var authRejected by remember { mutableStateOf(prefs.getBoolean("bg_sync_auth_rejected", false)) }
    var pushError by remember { mutableStateOf(prefs.getString("last_push_reg_error", null)) }
    var queued by remember { mutableStateOf<Boolean?>(null) }
    DisposableEffect(prefs) {
        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { p, key ->
            when (key) {
                "last_bg_sync_at" -> {
                    attempt = p.getLong(key, 0L)
                    errorCode = p.getString("last_bg_sync_error", null)
                    failureReason = p.getString("last_bg_sync_reason", null)
                    failedStep = p.getString("last_bg_sync_step", null)
                    authRejected = p.getBoolean("bg_sync_auth_rejected", false)
                    queued = null
                }
                "last_bg_sync_error" -> errorCode = p.getString(key, null)
                "last_bg_sync_reason" -> failureReason = p.getString(key, null)
                "last_bg_sync_step" -> failedStep = p.getString(key, null)
                "bg_sync_auth_rejected" -> authRejected = p.getBoolean(key, false)
                "last_push_reg_error" -> pushError = p.getString(key, null)
            }
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    LaunchedEffect(queued) {
        if (queued == true) {
            kotlinx.coroutines.delay(30000)
            queued = null
        }
    }
    val success = remember(attempt) { prefs.getLong("last_successful_sync", 0L) }
    Text("Device sync", style = MaterialTheme.typography.titleMedium)
    Text(if (success > 0) "Last successful sync · " + java.text.DateFormat.getDateTimeInstance().format(java.util.Date(success))
        else "No successful sync recorded yet")
    if (attempt > success && errorCode != null) {
        when (errorCode) {
            "PendingRetry" -> Text("Some updates are pending. Android will retry in the background.")
            else -> Text(syncErrorSummary(errorCode!!, failedStep, authRejected, failureReason))
        }
    }
    pushError?.let {
        Text("Push registration pending ($it).")
    }
    if (!BuildConfig.PUSH_CONFIGURED) Text("Periodic checks only · Push messaging is not configured")
    OutlinedButton(enabled = queued != true, onClick = {
        prefs.edit().putBoolean("bg_sync_auth_rejected", false).apply()
        queued = runCatching { DeviceSyncJobService.wake(context) }.getOrDefault(false)
    }) { Text(if (queued == true) "Sync queued" else "Sync now") }
    if (queued == false) Text("Unable to queue sync. Check enrollment and try again.")
}

private fun syncErrorSummary(
    code: String,
    step: String? = null,
    authRejected: Boolean = false,
    reasonName: String? = null,
): String {
    val stepLabel = step?.let { DeviceSyncJobService.syncStepLabel(it) }
    val during = if (stepLabel != null && stepLabel != "device sync") " during $stepLabel" else ""
    val reason = reasonName?.let { runCatching { SyncFailureReason.valueOf(it) }.getOrNull() }
    return when (reason) {
        SyncFailureReason.INVITATION_EXPIRED ->
            "Pairing invitation expired or already used ($code)$during. Ask your shop for a new pairing QR; automatic retries are paused."
        SyncFailureReason.CREDENTIAL_EXPIRED ->
            "Device sync credential expired ($code)$during. Automatic retries are paused until re-paired. Your customer account remains accessible without resetting the phone."
        SyncFailureReason.CREDENTIAL_REVOKED ->
            "Device credential was revoked by the shop ($code)$during. Automatic retries are paused; saved agreements and customer sign-in remain intact."
        SyncFailureReason.DEVICE_RELEASED ->
            "This device has already been released from EMI management ($code)$during. Automatic retries are paused."
        SyncFailureReason.AGREEMENT_MISMATCH ->
            "Credential does not match the configured agreement ($code)$during. Verify the pairing QR with your shop; automatic retries are paused."
        SyncFailureReason.ENV_MISMATCH ->
            "Provisioning backend URL does not match this app build ($code)$during. Install the matching app build before syncing."
        SyncFailureReason.SESSION_EXPIRED ->
            "Customer session expired ($code)$during. Sign in again to refresh account data."
        SyncFailureReason.ENDPOINT_UNAVAILABLE ->
            "Backend sync endpoint unavailable ($code)$during."
        SyncFailureReason.NETWORK_ERROR ->
            "Network unavailable ($code)$during. Android will retry automatically when back online."
        SyncFailureReason.SERVER_ERROR ->
            "Server temporarily unavailable ($code)$during. Android will retry automatically."
        SyncFailureReason.PERMISSION_DENIED ->
            "Device sync permission denied ($code)$during. Automatic retries are paused until re-paired or manually retried; saved account data stays intact."
        else -> when {
            authRejected || code.startsWith("HTTP_401_") || code.startsWith("HTTP_403_") || code.endsWith("_42501") ->
                "Device enrollment credential rejected ($code)$during. Automatic retries are paused until re-paired or manually retried; saved account data stays intact."
            code.endsWith("_PGRST202") || code.endsWith("_42883") ->
                "Backend sync endpoint unavailable ($code)$during."
            else -> "Last sync attempt failed ($code)$during. Check your connection and retry."
        }
    }
}
