package `in`.emiguard.portal.ui

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.*
import `in`.emiguard.portal.R
import java.text.DateFormat
import java.util.Date

private val HOW_TO_TOPICS = listOf(
    "Linking an EMI account" to "Use the verified email invited by your shop. Your account shows only your own agreements.",
    "Understanding the dashboard" to "Check your balance, next due date, progress bar, and smartphone status at a glance.",
    "Checking installments" to "Open the Payments tab to see paid checkmarks, next due, and upcoming installments.",
    "Viewing payment instructions" to "Scan your shop’s UPI QR. Payments update once verified by the shop.",
    "Reviewing payment history" to "Every confirmed payment appears in Payments with a downloadable JSON receipt record.",
    "Contacting the shop" to "Tap Call or Email inside Shop & Grievance Support. Emergency 112/100/108 stay always available.",
    "Understanding device information" to "My Device shows your phone model, sync time, and verified communication status — never contacts or GPS.",
    "Completing repayment" to "When your balance reaches ₹0, the agreement enters UNLOCK_PENDING until the phone confirms release.",
)

private fun openDial(context: Context, phone: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) }
}

private fun openMail(context: Context, email: String) {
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
                val code = CustomerInvitation.code(raw)
                scanError = code == null
                if (code != null) onScanAgreement(code)
            },
            onDismiss = { showAgreementScanner = false },
            allowManualAgreementCode = true,
        )
        return
    }

    val tokens = emiTokens(themeMode)
    val context = LocalContext.current
    var showSetup by rememberSaveable { mutableStateOf(false) }
    BackHandler(enabled = showSetup) { showSetup = false }
    var activeTab by rememberSaveable { mutableStateOf(EmiNavTab.HOME) }
    var paymentSection by rememberSaveable { mutableStateOf("schedule") }
    var selectedId by rememberSaveable(state.linkedStatement) { mutableStateOf(state.linkedStatement) }
    var showNotificationsSheet by remember { mutableStateOf(false) }
    var showTutorialsSheet by remember { mutableStateOf(false) }
    var showPaymentInfoSheet by remember { mutableStateOf(false) }
    var expandTerms by rememberSaveable { mutableStateOf(false) }
    var expandHomeAssetDetails by rememberSaveable { mutableStateOf(BuildConfig.IS_CORPORATE_MDM) }
    var showDispute by rememberSaveable { mutableStateOf(false) }
    var disputeReason by remember { mutableStateOf("") }
    var showEmergency by rememberSaveable { mutableStateOf(false) }
    var emergencyCode by remember { mutableStateOf("") }
    var showShopDisplay by rememberSaveable { mutableStateOf(false) }

    if (showSetup) {
        Column(Modifier.fillMaxSize().safeDrawingPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = EmiSpacing.sm),
                verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { showSetup = false }) { Text("Back") }
                Text("Permissions & setup", style = MaterialTheme.typography.titleMedium)
            }
            HorizontalDivider(color = tokens.border)
            Box(Modifier.weight(1f)) {
                DeviceSetupScreen(themeMode, notificationsGranted, onRequestNotifications, onRefresh)
            }
        }
        return
    }

    val count = state.agreements.length()
    val safeIdx = CustomerInvitation.statementIndex(
        List(count) { state.agreements.getJSONObject(it).getString("id") },
        selectedId,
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
                val isHighAlert = BuildConfig.IS_DPC_QA_BUILD && EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED
                Surface(
                    color = if (isHighAlert) tokens.dangerSoft else tokens.subtleSurface,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.statusBarsPadding()) {
                        Text(
                            text = bannerText,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                            color = if (isHighAlert) tokens.danger else MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        HorizontalDivider(color = tokens.border, thickness = 0.5.dp)
                    }
                }
            }
        },
        bottomBar = {
            if (activeRecord != null) EmiBottomNavigation(active = activeTab, tokens = tokens, onSelect = { activeTab = it })
        },
    ) { padding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .let { mod ->
                    if (BuildConfig.DEBUG || BuildConfig.IS_DPC_QA_BUILD || BuildConfig.IS_CORPORATE_MDM) mod
                    else mod.statusBarsPadding()
                },
            contentAlignment = Alignment.TopCenter,
        ) {
            val isWide = maxWidth >= 600.dp
            val contentModifier = Modifier
                .widthIn(max = if (maxWidth >= 840.dp) 820.dp else 680.dp)
                .fillMaxSize()

            // Empty / Loading / Error state when no agreements are loaded yet
            if (activeRecord == null) {
                Column(
                    modifier = contentModifier
                        .verticalScroll(rememberScrollState())
                        .padding(EmiSpacing.lg),
                    verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
                ) {
                    ShopHeader()
                    if (state.busy) {
                        Text("Loading your agreements…", style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        EmiSkeleton(Modifier.height(188.dp), tokens)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                            repeat(4) { EmiSkeleton(Modifier.weight(1f).height(72.dp), tokens) }
                        }
                        EmiSkeleton(Modifier.height(86.dp), tokens)
                        EmiSkeleton(Modifier.height(72.dp), tokens)
                    } else if (state.error != null) {
                        EmiErrorState(stringResource(state.error), tokens, onRetry = onRefresh)
                        Text("Your current balance is unavailable. Check your connection and retry.", style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        EmiEmptyState(
                            title = stringResource(R.string.no_agreements),
                            body = "Use the account your shop has on file and scan the customer invitation to link an agreement.",
                            tokens = tokens,
                            actionLabel = stringResource(R.string.refresh),
                            onAction = onRefresh,
                        )
                    }
                    if (onScanAgreement != null) {
                        EmiPrimaryButton(
                            label = "Scan agreement QR",
                            enabled = !state.busy,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            scanError = false
                            showAgreementScanner = true
                        }
                        if (scanError) {
                            EmiErrorState(
                                message = "Ask your shop for the app agreement QR. Agreement IDs, statement links and activation codes cannot link your account.",
                                tokens = tokens,
                            )
                        }
                    }
                    OutlinedButton(
                        onClick = { showSetup = true },
                        shape = RoundedCornerShape(EmiRadius.md),
                        modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
                    ) { Text("Permissions & setup") }
                    if (state.enrolledByDevice && state.deviceOwner) {
                        Text(stringResource(R.string.device_signout_blocked), style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        OutlinedButton(
                            onClick = onSignOut,
                            shape = RoundedCornerShape(EmiRadius.md),
                            border = BorderStroke(1.dp, tokens.border),
                            modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
                        ) { Text(stringResource(R.string.sign_out)) }
                    }
                }
                return@BoxWithConstraints
            }

            // Compute active agreement summary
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
            val shopName = activePolicy?.optString("shop_name")?.takeIf { it.isNotBlank() && it != "null" }
                ?: activeRecord.optString("shop")
            val customerName = activeRecord.optString("customer")
            val deviceModel = activeRecord.optString("device")
            val upiVpa = activePolicy?.optString("upi_vpa")?.trim().orEmpty()
            val dpd = activePolicy?.optInt("dpd", 0) ?: 0
            val onHold = activeRecord.optBoolean("on_hold")
            val gro = activePolicy?.optJSONObject("gro")
            val groName = gro?.optString("name")?.trim().orEmpty()
            val groPhone = gro?.optString("phone")?.trim().orEmpty()
            val groEmail = gro?.optString("email")?.trim().orEmpty()
            val lastSyncText = state.lastSync?.let {
                DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(it))
            } ?: "Not synced yet"

            val serialTail = activePolicy?.optString("serial_tail")?.takeIf { it.isNotBlank() && it != "null" }
            val employeeCode = activePolicy?.optString("employee_code")?.takeIf { it.isNotBlank() && it != "null" }
            val department = activePolicy?.optString("department")?.takeIf { it.isNotBlank() && it != "null" }
            val assetRef = activePolicy?.optString("enrollment_reference")?.takeIf { it.isNotBlank() && it != "null" } ?: agreementRef
            val shopPhone = activePolicy?.optString("shop_phone")?.takeIf { it.isNotBlank() && it != "null" }
            val isCorp = BuildConfig.IS_CORPORATE_MDM || activePolicy?.optString("management_mode") == "corporate_mdm"

            val releaseConfirmed = activePolicy?.optString("compliance_state") == "RELEASED_COMPLETED"
            val (statusLabel, statusTone) = when {
                onHold -> "Dispute hold" to EmiBadgeTone.WARNING
                summary.balancePaise == 0L && releaseConfirmed -> "Released" to EmiBadgeTone.SUCCESS
                summary.balancePaise == 0L -> "Release pending" to EmiBadgeTone.INFO
                dpd >= 30 -> "Payment overdue" to EmiBadgeTone.DANGER
                dpd > 0 -> "Reminder active" to EmiBadgeTone.WARNING
                else -> "Active" to EmiBadgeTone.SUCCESS
            }

            val dpcPrefs = remember(context) {
                context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            }
            val bgSyncFailed = state.enrolledByDevice &&
                dpcPrefs.getLong("last_bg_sync_at", 0L) > dpcPrefs.getLong("last_successful_sync", 0L) &&
                !dpcPrefs.getString("last_bg_sync_error", null).isNullOrBlank()

            LazyColumn(
                modifier = contentModifier,
                contentPadding = PaddingValues(horizontal = EmiSpacing.lg, vertical = EmiSpacing.md),
                verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
            ) {
                // Global banners: Offline / Sync failed
                if (state.offline || bgSyncFailed) {
                    val staleTitle = if (state.offline) "Offline · Showing saved data" else "Sync failed · Showing saved data"
                    item(key = "stale-banner") {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.md),
                            color = tokens.warningSoft,
                            border = BorderStroke(1.dp, tokens.warning.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                EmiIcon(EmiIconKind.WARNING, tokens.warning, 18.dp)
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(staleTitle, style = MaterialTheme.typography.titleSmall, color = tokens.warning)
                                    Text(
                                        "Last synced: $lastSyncText. Balances may be outdated.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                TextButton(onClick = onRefresh, modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget)) {
                                    Text("Retry", color = tokens.warning, style = MaterialTheme.typography.labelLarge)
                                }
                            }
                        }
                    }
                }

                // Celebration banner when balance is ₹0
                if (summary.balancePaise == 0L) {
                    item(key = "completed-banner") {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.lg),
                            color = tokens.successSoft,
                            border = BorderStroke(1.dp, tokens.success.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(EmiSpacing.lg),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.Top,
                            ) {
                                Box(
                                    modifier = Modifier.size(36.dp).clip(CircleShape).background(tokens.success.copy(alpha = 0.16f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    EmiIcon(EmiIconKind.SPARKLE, tokens.success, 18.dp)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Congratulations — EMI Completed!", style = MaterialTheme.typography.titleMedium, color = tokens.success)
                                    Text(
                                        "Total paid: ${EmiFormat.inr(summary.paidPaise)}. " +
                                            if (releaseConfirmed) "Device release has been confirmed."
                                            else "Device release acknowledgment is pending confirmation.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }

                // Error & Notice banners
                state.error?.let { err ->
                    item(key = "global-error") { EmiErrorState(stringResource(err), tokens, onRetry = onRefresh) }
                }
                state.notice?.let { msg ->
                    item(key = "global-notice") {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.md),
                            color = tokens.successSoft,
                            border = BorderStroke(1.dp, tokens.success.copy(alpha = 0.3f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(EmiSpacing.md),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                EmiIcon(EmiIconKind.CHECK, tokens.success, 16.dp)
                                Text(stringResource(msg), color = tokens.success, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }

                when (activeTab) {
                    EmiNavTab.HOME -> {
                        // 1. Compact Greeting & Top Bar (no 80dp redundant ShopHeader above the fold)
                        item(key = "home-topbar") {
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

                        // Multi-agreement selector chips
                        if (count > 1) {
                            item(key = "agreement-switcher") {
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
                                ) {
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
                            item(key = "overdue-reminder") {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = if (dpd >= 30) tokens.dangerSoft else tokens.warningSoft,
                                    border = BorderStroke(1.dp, (if (dpd >= 30) tokens.danger else tokens.warning).copy(alpha = 0.35f)),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(EmiSpacing.md),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        verticalAlignment = Alignment.Top,
                                    ) {
                                        EmiIcon(EmiIconKind.WARNING, if (dpd >= 30) tokens.danger else tokens.warning, 18.dp)
                                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Text(
                                                "Payment due reminder ($dpd day${if (dpd == 1) "" else "s"} past due)",
                                                style = MaterialTheme.typography.titleSmall,
                                                color = if (dpd >= 30) tokens.danger else tokens.warning,
                                            )
                                            Text(
                                                "If you need assistance or want to raise a payment query, contact the shop or open a dispute. Emergency numbers remain active.",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 2. Hero Balance Card — front and center above the fold
                        item(key = "home-hero-balance") {
                            EmiBalanceCard(
                                deviceName = "$deviceModel · #$agreementRef",
                                balanceText = EmiFormat.inr(summary.balancePaise),
                                nextDueText = summary.nextDue?.let { EmiFormat.inr(it.remainingPaise) },
                                nextDueDate = summary.nextDue?.day,
                                progress = summary.progress,
                                paidSummary = "Paid ${EmiFormat.inr(summary.paidPaise)} of ${EmiFormat.inr(summary.totalPaise)} · ${summary.completedCount} done, $remainingCount left",
                                primaryActionLabel = if (summary.balancePaise > 0L) "Pay via Owner UPI QR" else null,
                                tokens = tokens,
                                onPrimaryAction = { showPaymentInfoSheet = true },
                            )
                        }

                        // 3. Quick Actions Row
                        item(key = "home-quick-actions") {
                            BoxWithConstraints(Modifier.fillMaxWidth()) {
                                val compact = maxWidth < 600.dp || LocalDensity.current.fontScale > 1.2f
                                Column(verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                        QuickActionPill(Modifier.weight(1f), "UPI QR", EmiIconKind.UPI, tokens) { showPaymentInfoSheet = true }
                                        QuickActionPill(Modifier.weight(1f), "Schedule", EmiIconKind.EMI, tokens) { paymentSection = "schedule"; activeTab = EmiNavTab.PAYMENTS }
                                        if (!compact) {
                                            QuickActionPill(Modifier.weight(1f), "History", EmiIconKind.PAYMENTS, tokens) { paymentSection = "history"; activeTab = EmiNavTab.PAYMENTS }
                                            QuickActionPill(Modifier.weight(1f), "Support", EmiIconKind.PHONE, tokens) { activeTab = EmiNavTab.SUPPORT }
                                        }
                                    }
                                    if (compact) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                            QuickActionPill(Modifier.weight(1f), "History", EmiIconKind.PAYMENTS, tokens) { paymentSection = "history"; activeTab = EmiNavTab.PAYMENTS }
                                            QuickActionPill(Modifier.weight(1f), "Support", EmiIconKind.PHONE, tokens) { activeTab = EmiNavTab.SUPPORT }
                                        }
                                    }
                                }
                            }
                        }

                        // Notification permission nudge (Android 13+)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notificationsGranted) {
                            item(key = "notif-nudge") {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = tokens.infoSoft,
                                    border = BorderStroke(1.dp, tokens.info.copy(alpha = 0.25f)),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        EmiIcon(EmiIconKind.BELL, tokens.info, 18.dp)
                                        Text(
                                            stringResource(R.string.permission_notifications_title),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = tokens.info,
                                            modifier = Modifier.weight(1f),
                                        )
                                        TextButton(onClick = onRequestNotifications, modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget)) {
                                            Text(stringResource(R.string.permission_allow_notifications), color = tokens.info)
                                        }
                                    }
                                }
                            }
                        }

                        // 4. Last Payment summary pill
                        if (lastPayment != null) {
                            item(key = "home-last-payment") {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(EmiRadius.md))
                                        .clickable { paymentSection = "history"; activeTab = EmiNavTab.PAYMENTS },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = 12.dp),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier.size(36.dp).clip(CircleShape).background(tokens.successSoft),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            EmiIcon(EmiIconKind.CHECK, tokens.success, 16.dp)
                                        }
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Last confirmed payment", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(
                                                "${lastPayment.optString("day")} · ${lastPayment.optString("reference")}",
                                                style = MaterialTheme.typography.bodySmall,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Text(
                                            EmiFormat.inr(lastPayment.optLong("amount")),
                                            style = MaterialTheme.typography.titleSmall,
                                            color = tokens.success,
                                        )
                                    }
                                }
                            }
                        }

                        // Wide layout pairs Progress + Device cards; narrow skips duplicate ProgressCard
                        if (isWide) {
                            item(key = "home-wide-pair") {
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
                                            model = deviceModel,
                                            agreementRef = agreementRef,
                                            statusLabel = statusLabel,
                                            statusTone = statusTone,
                                            lastSyncText = lastSyncText,
                                            modeLabel = if (state.deviceOwner) "Managed device mode" else "Standard customer portal",
                                            tokens = tokens,
                                        )
                                    }
                                }
                            }
                        }

                        // 5. Upcoming installments (next 3)
                        val upcoming = installments.filter { !it.isPaid }.take(3)
                        item(key = "home-upcoming-header") {
                            EmiSectionHeader("Upcoming installments", "View all") {
                                paymentSection = "schedule"
                                activeTab = EmiNavTab.PAYMENTS
                            }
                        }
                        if (upcoming.isEmpty()) {
                            item(key = "home-upcoming-empty") {
                                EmiEmptyState("All installments paid", "Your agreement balance is ₹0. Thank you!", EmiIconKind.CHECK, tokens)
                            }
                        } else {
                            items(upcoming, key = { "home-inst-${it.seq}" }) { inst ->
                                EmiInstallmentCard(inst, tokens)
                            }
                        }

                        // 6. Collapsible Asset & Device Summary Card (expanded by default in Corporate MDM)
                        item(key = "home-asset-details") {
                            val osState = remember(state.deviceOwner, state.lastSync) {
                                DeviceControlManager.readActualOsState(context)
                            }
                            AssetDetailsCard(
                                isCorp = isCorp,
                                shopName = shopName,
                                customerName = customerName,
                                employeeCode = employeeCode,
                                department = department,
                                deviceModel = deviceModel,
                                serialTail = serialTail,
                                assetRef = assetRef,
                                deviceOwner = state.deviceOwner,
                                lastSyncText = lastSyncText,
                                osState = osState,
                                paidPaise = summary.paidPaise,
                                balancePaise = summary.balancePaise,
                                shopPhone = shopPhone,
                                expanded = expandHomeAssetDetails,
                                onToggleExpand = { expandHomeAssetDetails = !expandHomeAssetDetails },
                                onCallSupport = { openDial(context, it) },
                                tokens = tokens,
                            )
                        }

                        // Optional Link Another Agreement QR button tucked cleanly at bottom of Home
                        if (onScanAgreement != null) {
                            item(key = "home-scan-qr") {
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    OutlinedButton(
                                        onClick = { scanError = false; showAgreementScanner = true },
                                        enabled = !state.busy,
                                        shape = RoundedCornerShape(EmiRadius.md),
                                        border = BorderStroke(1.dp, tokens.border),
                                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                                    ) {
                                        EmiIcon(EmiIconKind.QR, MaterialTheme.colorScheme.onSurface, 17.dp)
                                        Spacer(Modifier.width(8.dp))
                                        Text("Scan agreement QR")
                                    }
                                    if (scanError) {
                                        EmiErrorState(
                                            message = "Ask your shop for the app agreement QR. Agreement IDs, statement links and activation codes cannot link your account.",
                                            tokens = tokens,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    EmiNavTab.PAYMENTS -> {
                        item(key = "pay-header") {
                            EmiSectionHeader(
                                title = "Payments & EMI schedule",
                                actionLabel = if (expandTerms) "Hide terms" else "Agreement terms",
                            ) { expandTerms = !expandTerms }
                        }

                        // Segmented 2-way pill selector
                        item(key = "pay-segment") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = tokens.subtleSurface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(4.dp).selectableGroup(),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    SegmentTabButton(
                                        modifier = Modifier.weight(1f),
                                        label = "Schedule (${installments.size})",
                                        selected = paymentSection == "schedule",
                                        tokens = tokens,
                                    ) { paymentSection = "schedule" }
                                    SegmentTabButton(
                                        modifier = Modifier.weight(1f),
                                        label = "History (${entriesJson.length()})",
                                        selected = paymentSection == "history",
                                        tokens = tokens,
                                    ) { paymentSection = "history" }
                                }
                            }
                        }

                        item(key = "pay-progress") {
                            EmiProgressCard(
                                EmiFormat.inr(summary.totalPaise), EmiFormat.inr(summary.paidPaise),
                                EmiFormat.inr(summary.balancePaise), summary.completedCount,
                                summary.totalCount, summary.progress, tokens,
                            )
                        }

                        item(key = "pay-terms") {
                            AnimatedVisibility(visible = expandTerms, enter = fadeIn(), exit = fadeOut()) {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.lg),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text("Agreement summary", style = MaterialTheme.typography.titleSmall)
                                        HorizontalDivider(color = tokens.border)
                                        KeyValueRow("Device", deviceModel)
                                        KeyValueRow("Agreement ID", "#$agreementRef")
                                        KeyValueRow("Statement date", activeRecord.optString("as_of"))
                                        KeyValueRow("Selling price", EmiFormat.inr(activeRecord.optLong("price")))
                                        KeyValueRow("Down payment", EmiFormat.inr(activeRecord.optLong("deposit")))
                                        KeyValueRow("Status", statusLabel)
                                    }
                                }
                            }
                        }

                        item(key = "pay-actions") {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                OutlinedButton(
                                    modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    border = BorderStroke(1.dp, tokens.border),
                                    enabled = downloadEnabled,
                                    onClick = { onDownload(agreementId, null) },
                                ) {
                                    EmiIcon(EmiIconKind.DOC, MaterialTheme.colorScheme.onSurface, 16.dp)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Save PDF/JSON")
                                }
                                if (summary.balancePaise > 0L) {
                                    EmiPrimaryButton("Pay via UPI", modifier = Modifier.weight(1f)) {
                                        showPaymentInfoSheet = true
                                    }
                                }
                            }
                        }

                        if (paymentSection == "schedule") {
                            item(key = "pay-sch-header") { EmiSectionHeader("Installment schedule (${installments.size})") }
                            items(installments, key = { "sch-${it.seq}" }) { inst ->
                                EmiInstallmentCard(inst, tokens)
                            }
                        } else {
                            item(key = "pay-hist-header") { EmiSectionHeader("Recorded payments & receipts") }
                            if (entriesJson.length() == 0) {
                                item(key = "pay-hist-empty") {
                                    EmiEmptyState(
                                        title = stringResource(R.string.no_payments),
                                        body = "Confirmed cash, UPI, or bank transfer payments appear here with receipts.",
                                        icon = EmiIconKind.PAYMENTS,
                                        tokens = tokens,
                                    )
                                }
                            } else {
                                items(entriesJson.length(), key = { "hist-$it" }) { i ->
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
                        item(key = "dev-header") { EmiSectionHeader("My smartphone") }
                        item(key = "dev-card") {
                            EmiDeviceCard(
                                model = deviceModel,
                                agreementRef = agreementRef,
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

                        // Full live device & OS state details
                        item(key = "dev-os-details") {
                            val osState = remember(state.deviceOwner, state.lastSync) {
                                DeviceControlManager.readActualOsState(context)
                            }
                            AssetDetailsCard(
                                isCorp = isCorp,
                                shopName = shopName,
                                customerName = customerName,
                                employeeCode = employeeCode,
                                department = department,
                                deviceModel = deviceModel,
                                serialTail = serialTail,
                                assetRef = assetRef,
                                deviceOwner = state.deviceOwner,
                                lastSyncText = lastSyncText,
                                osState = osState,
                                paidPaise = summary.paidPaise,
                                balancePaise = summary.balancePaise,
                                shopPhone = shopPhone,
                                expanded = true,
                                onToggleExpand = null,
                                onCallSupport = { openDial(context, it) },
                                tokens = tokens,
                            )
                        }

                        item(key = "dev-privacy") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Box(
                                            modifier = Modifier.size(32.dp).clip(CircleShape).background(tokens.infoSoft),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            EmiIcon(EmiIconKind.SHIELD, tokens.info, 16.dp, filled = true)
                                        }
                                        Text("Privacy & safety guarantee", style = MaterialTheme.typography.titleSmall)
                                    }
                                    Text(
                                        "EMIGuard never reads contacts, photos, SMS, call logs, or background location. Real consumer financing restrictions remain disabled pending official authorization.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    HorizontalDivider(color = tokens.border)
                                    KeyValueRow("Hardware", "${Build.MANUFACTURER} ${Build.MODEL}")
                                    KeyValueRow("OS Version", "Android ${Build.VERSION.RELEASE}")
                                }
                            }
                        }

                        item(key = "dev-support") {
                            EmiSupportCard(
                                groName = groName, groPhone = groPhone, groEmail = groEmail, tokens = tokens,
                                onCall = { openDial(context, it) }, onEmail = { openMail(context, it) }, onEmergencyDial = { openDial(context, it) },
                            )
                        }

                        if (state.deviceOwner) {
                            item(key = "dev-emergency-unlock") {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.lg),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier.fillMaxWidth().animateContentSize(),
                                ) {
                                    Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().clickable { showEmergency = !showEmergency },
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                EmiIcon(EmiIconKind.LOCK, tokens.brandAccent, 18.dp)
                                                Text(stringResource(R.string.emergency_unlock_toggle), style = MaterialTheme.typography.titleSmall)
                                            }
                                            EmiIcon(EmiIconKind.CHEVRON, MaterialTheme.colorScheme.onSurfaceVariant, 16.dp)
                                        }
                                        if (showEmergency) {
                                            HorizontalDivider(color = tokens.border)
                                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { ShopLogo(72.dp) }
                                            EmiTextField(
                                                value = emergencyCode,
                                                onValueChange = { emergencyCode = it.filter { c -> c.isLetterOrDigit() }.take(24) },
                                                label = stringResource(R.string.emergency_unlock_code),
                                            )
                                            EmiPrimaryButton(
                                                label = stringResource(R.string.emergency_unlock_submit),
                                                enabled = emergencyCode.length == 24,
                                                modifier = Modifier.fillMaxWidth(),
                                            ) {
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
                        item(key = "sup-brand") { ShopHeader() }

                        // Account identity summary card
                        item(key = "sup-account") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(EmiSpacing.lg),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    Box(
                                        modifier = Modifier.size(48.dp).clip(CircleShape).background(tokens.hero),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(EmiFormat.initials(customerName), style = MaterialTheme.typography.titleMedium, color = tokens.onHero)
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(customerName, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            "$shopName · $count linked agreement${if (count == 1) "" else "s"}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }

                        if (BuildConfig.IS_HARDWARE_QA_BUILD) {
                            item(key = "sup-hw-qa") { HardwareQaPanel(onSyncNow = onRefresh) }
                        }

                        item(key = "sup-assistance") { CustomerAssistance(onRequestNotifications) }

                        item(key = "sup-gro") {
                            EmiSupportCard(
                                groName = groName, groPhone = groPhone, groEmail = groEmail, tokens = tokens,
                                onCall = { openDial(context, it) }, onEmail = { openMail(context, it) }, onEmergencyDial = { openDial(context, it) },
                            )
                        }

                        // Payment dispute & lost-device card
                        item(key = "sup-dispute") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth().animateContentSize(),
                            ) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    Text("Payment dispute & lost-device help", style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        "Report a billing question or notify your shop if this device is lost or stolen. Reporting never deletes receipts or agreement history.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    OutlinedButton(
                                        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 46.dp),
                                        shape = RoundedCornerShape(EmiRadius.md),
                                        border = BorderStroke(1.dp, tokens.border),
                                        onClick = { showDispute = !showDispute },
                                    ) { Text(if (showDispute) "Cancel report" else "Raise dispute / report issue") }
                                    if (showDispute) {
                                        EmiTextField(
                                            value = disputeReason,
                                            onValueChange = { disputeReason = it.take(2000) },
                                            label = stringResource(R.string.dispute_reason),
                                            singleLine = false,
                                        )
                                        EmiPrimaryButton(
                                            label = stringResource(R.string.submit_dispute),
                                            enabled = downloadEnabled && disputeReason.trim().length >= 5,
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            onRaiseDispute(agreementId, disputeReason)
                                            disputeReason = ""
                                            showDispute = false
                                        }
                                    }
                                }
                            }
                        }

                        // Grouped Sync & Alert Preferences Card (for Device Owner builds)
                        if (state.deviceOwner) {
                            item(key = "sup-sync-card") {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.lg),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        SyncStatus(context, tokens)
                                        HorizontalDivider(color = tokens.border)
                                        val alerts = remember { context.getSharedPreferences(AccountAlerts.PREFS, Context.MODE_PRIVATE) }
                                        var optedIn by remember { mutableStateOf(alerts.getBoolean("enabled", false)) }
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text("Private account alerts", style = MaterialTheme.typography.bodyMedium)
                                                Text("Show discreet local reminders after device sync.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                            Switch(
                                                checked = optedIn,
                                                onCheckedChange = {
                                                    optedIn = it
                                                    if (it) {
                                                        alerts.edit().putBoolean("enabled", true).apply()
                                                        if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted) onRequestNotifications()
                                                    } else AccountAlerts.disable(context)
                                                },
                                            )
                                        }
                                        if (BuildConfig.PUSH_CONFIGURED) {
                                            HorizontalDivider(color = tokens.border)
                                            val prefs = remember { context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE) }
                                            var enabled by remember { mutableStateOf(prefs.getBoolean("push_enabled", true)) }
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text("Instant sync", style = MaterialTheme.typography.bodyMedium)
                                                    Text("Background checks continue even when turned off.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                                Switch(
                                                    checked = enabled,
                                                    onCheckedChange = {
                                                        enabled = it
                                                        prefs.edit().putBoolean("push_enabled", it).apply()
                                                        DeviceSyncJobService.wake(context)
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Shop Display & Lost-Device Preview Card
                        item(key = "sup-display-card") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth().animateContentSize(),
                            ) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().clickable { showShopDisplay = !showShopDisplay },
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Shop display & lost-device preview", style = MaterialTheme.typography.titleSmall)
                                            Text("Preview wallpaper and recovery screen", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        EmiIcon(EmiIconKind.CHEVRON, MaterialTheme.colorScheme.onSurfaceVariant, 16.dp)
                                    }
                                    if (showShopDisplay) {
                                        HorizontalDivider(color = tokens.border)
                                        ShopWallpaper()
                                    }
                                }
                            }
                        }

                        // Appearance Card
                        item(key = "sup-appearance") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                    Text("Appearance", style = MaterialTheme.typography.titleSmall)
                                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                                        EmiThemeMode.entries.forEach { mode ->
                                            FilterChip(
                                                selected = themeMode == mode,
                                                onClick = { onChangeTheme(mode) },
                                                label = { Text(mode.name.lowercase().replaceFirstChar { it.uppercase() }) },
                                            )
                                        }
                                    }
                                    Text(
                                        "Language follows your device setting (English / हिंदी / ગુજરાતી supported).",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }

                        // Help & App Info Links Card
                        item(key = "sup-links") {
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.lg),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column {
                                    ProfileRow("How to use EMIGuard", "Interactive 8-topic guide", EmiIconKind.HELP) { showTutorialsSheet = true }
                                    HorizontalDivider(color = tokens.border)
                                    ProfileRow("Permissions & setup", "View device and app permission status", EmiIconKind.BELL) {
                                        showSetup = true
                                    }
                                    HorizontalDivider(color = tokens.border)
                                    ProfileRow("About EMIGuard", "Version ${BuildConfig.VERSION_NAME} · Commercial locks disabled", EmiIconKind.INFO)
                                }
                            }
                        }

                        // Sign Out Button (hidden when device is bound as Device Owner to prevent cross-company hijack)
                        item(key = "sup-signout") {
                            if (state.enrolledByDevice && state.deviceOwner) {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = tokens.subtleSurface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        EmiIcon(EmiIconKind.LOCK, MaterialTheme.colorScheme.onSurfaceVariant, 16.dp)
                                        Text(
                                            stringResource(R.string.device_signout_blocked),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            } else {
                                OutlinedButton(
                                    onClick = onSignOut,
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.45f)),
                                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                ) { Text(stringResource(R.string.sign_out), color = tokens.danger, style = MaterialTheme.typography.labelLarge) }
                            }
                        }
                    }
                }
            }

            // Upgraded Owner UPI QR Bottom Sheet (Auto-brightness + 1-tap Copy UPI + Refresh)
            if (showPaymentInfoSheet) {
                val activity = context as? Activity
                DisposableEffect(activity) {
                    val window = activity?.window
                    val previousBrightness = window?.attributes?.screenBrightness ?: -1f
                    if (window != null) {
                        window.attributes = window.attributes.apply { screenBrightness = 0.95f }
                    }
                    onDispose {
                        if (window != null) {
                            window.attributes = window.attributes.apply { screenBrightness = previousBrightness }
                        }
                    }
                }

                var copiedUpi by remember { mutableStateOf(false) }
                val dueNow = summary.nextDue?.remainingPaise ?: summary.balancePaise
                val uri = remember(upiVpa, shopName) { OwnerUpi.uri(upiVpa, shopName) }

                EmiBottomSheet("Pay via Owner UPI", { showPaymentInfoSheet = false }) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
                    ) {
                        // Amount Summary Strip
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.md),
                            color = tokens.brandSoft,
                            border = BorderStroke(1.dp, tokens.brandAccent.copy(alpha = 0.25f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text("Amount due now", style = MaterialTheme.typography.labelSmall, color = tokens.brandBright)
                                    Text(EmiFormat.inr(dueNow), style = MaterialTheme.typography.headlineMedium, color = tokens.brandBright)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text("Total remaining", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(EmiFormat.inr(summary.balancePaise), style = MaterialTheme.typography.titleSmall)
                                }
                            }
                        }

                        if (summary.balancePaise <= 0L) {
                            EmiEmptyState("No outstanding payment", "Your EMI balance is already ₹0.", EmiIconKind.CHECK, tokens)
                        } else if (uri == null) {
                            EmiErrorState("The shop has no valid UPI QR code configured. Contact the shop owner.", tokens)
                        } else {
                            val image = remember(uri) {
                                val matrix = OwnerUpi.matrix(uri)
                                val pixels = IntArray(512 * 512) {
                                    if (matrix[it % 512, it / 512]) android.graphics.Color.BLACK else android.graphics.Color.WHITE
                                }
                                android.graphics.Bitmap.createBitmap(pixels, 512, 512, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
                            }
                            // Pure-white quiet-zone container so dark mode never breaks QR scanning
                            Surface(
                                shape = RoundedCornerShape(20.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, tokens.border),
                                shadowElevation = 2.dp,
                            ) {
                                Column(
                                    modifier = Modifier.padding(18.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(shopName, style = MaterialTheme.typography.titleMedium, color = Color(0xFF11161F))
                                    androidx.compose.foundation.Image(
                                        bitmap = image,
                                        contentDescription = "Owner UPI QR for $shopName",
                                        modifier = Modifier.size(216.dp),
                                        filterQuality = FilterQuality.None,
                                    )
                                    Text("Scan with GPay · PhonePe · Paytm · BHIM", style = MaterialTheme.typography.labelSmall, color = Color(0xFF525965))
                                }
                            }

                            // 1-tap Copy UPI ID chip
                            OutlinedButton(
                                onClick = {
                                    val clipboard = context.getSystemService(ClipboardManager::class.java)
                                    clipboard?.setPrimaryClip(ClipData.newPlainText("UPI ID", upiVpa))
                                    copiedUpi = true
                                },
                                shape = RoundedCornerShape(EmiRadius.pill),
                                border = BorderStroke(1.dp, if (copiedUpi) tokens.success else tokens.border),
                                modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget),
                            ) {
                                EmiIcon(
                                    kind = if (copiedUpi) EmiIconKind.CHECK else EmiIconKind.COPY,
                                    tint = if (copiedUpi) tokens.success else MaterialTheme.colorScheme.onSurface,
                                    size = 15.dp,
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = if (copiedUpi) "Copied $upiVpa" else "Copy $upiVpa",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (copiedUpi) tokens.success else MaterialTheme.colorScheme.onSurface,
                                )
                            }

                            Text(
                                "Verify the shop name and enter the amount in your UPI app. Your balance updates once confirmed by the shop.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )

                            EmiPrimaryButton(
                                label = "Already paid? Refresh status",
                                busy = state.busy,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                onRefresh()
                                showPaymentInfoSheet = false
                            }
                        }
                    }
                }
            }

            if (showNotificationsSheet) {
                EmiBottomSheet("Notifications & notices", { showNotificationsSheet = false }) {
                    if (notices == null || notices.length() == 0) {
                        EmiEmptyState("All caught up", "No recent compliance notices on your agreement.", EmiIconKind.BELL, tokens)
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (i in 0 until notices.length()) {
                                val n = notices.getJSONObject(i)
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = tokens.subtleSurface,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            n.optString("notice_type").replace('_', ' ').replaceFirstChar { it.uppercase() },
                                            style = MaterialTheme.typography.bodyMedium,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Text(
                                            n.optString("sent_at").take(10),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (showTutorialsSheet) {
                EmiBottomSheet("How to use EMIGuard", { showTutorialsSheet = false }) {
                    Text(
                        "Quick reference guide — no real data or device settings are changed.",
                        style = MaterialTheme.typography.bodySmall,
                        color = tokens.info,
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                        HOW_TO_TOPICS.forEach { (title, body) ->
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = tokens.subtleSurface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(EmiSpacing.md), verticalArrangement = Arrangement.spacedBy(3.dp)) {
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
private fun AssetDetailsCard(
    isCorp: Boolean,
    shopName: String,
    customerName: String,
    employeeCode: String?,
    department: String?,
    deviceModel: String,
    serialTail: String?,
    assetRef: String,
    deviceOwner: Boolean,
    lastSyncText: String,
    osState: Map<String, String>,
    paidPaise: Long,
    balancePaise: Long,
    shopPhone: String?,
    expanded: Boolean,
    onToggleExpand: (() -> Unit)?,
    onCallSupport: (String) -> Unit,
    tokens: EmiSemanticColors,
) {
    val detailRows = buildList {
        add("Company" to shopName)
        add("Employee" to customerName)
        if (employeeCode != null) add("Employee ID" to employeeCode)
        if (department != null) add("Department" to department)
        add("Device" to deviceModel)
        if (serialTail != null) add("Serial" to "••••$serialTail")
        add("Asset ID" to assetRef)
        add("Mode" to if (isCorp) "Company-Owned MDM" else if (deviceOwner) "Device Owner" else "Unmanaged")
        add("Last sync" to lastSyncText)
        osState.forEach { (k, v) -> add(k to v) }
    }

    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
        modifier = Modifier.fillMaxWidth().animateContentSize(),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .let { if (onToggleExpand != null) it.clickable(onClick = onToggleExpand) else it },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                    Text(
                        if (isCorp) "Company Asset & Employee Details" else "Assigned Device & Profile",
                        style = MaterialTheme.typography.titleSmall,
                    )
                    if (!expanded) {
                        Text(
                            "$deviceModel · #$assetRef · Tap to inspect",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                EmiStatusIndicator(
                    label = if (deviceOwner) "Protected" else "Unmanaged",
                    tone = if (deviceOwner) EmiBadgeTone.SUCCESS else EmiBadgeTone.WARNING,
                    tokens = tokens,
                )
            }

            if (expanded) {
                HorizontalDivider(color = tokens.border)
                detailRows.forEach { (label, value) -> KeyValueRow(label, value) }

                if (isCorp) {
                    HorizontalDivider(color = tokens.border, modifier = Modifier.padding(vertical = 2.dp))
                    Text("Monthly Sales Goal & Gift Release", style = MaterialTheme.typography.titleSmall)
                    KeyValueRow("Completed sales", EmiFormat.inr(paidPaise))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Remaining to gift release", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            if (balancePaise == 0L) "Goal achieved — ready to release" else EmiFormat.inr(balancePaise),
                            style = MaterialTheme.typography.labelMedium,
                            color = if (balancePaise == 0L) tokens.success else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }

                if (shopPhone != null) {
                    OutlinedButton(
                        onClick = { onCallSupport(shopPhone) },
                        shape = RoundedCornerShape(EmiRadius.md),
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 46.dp),
                    ) {
                        EmiIcon(EmiIconKind.PHONE, MaterialTheme.colorScheme.onSurface, 16.dp)
                        Spacer(Modifier.width(8.dp))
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
}

@Composable
private fun KeyValueRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            modifier = Modifier.weight(1f),
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.End,
        )
    }
}

@Composable
private fun SegmentTabButton(
    modifier: Modifier,
    label: String,
    selected: Boolean,
    tokens: EmiSemanticColors,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.heightIn(min = EmiSpacing.minTouchTarget).clip(RoundedCornerShape(EmiRadius.sm)).selectable(selected = selected, role = Role.Tab, onClick = onClick),
        shape = RoundedCornerShape(EmiRadius.sm),
        color = if (selected) MaterialTheme.colorScheme.surface else Color.Transparent,
        border = if (selected) BorderStroke(1.dp, tokens.border) else null,
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(EmiSpacing.sm)) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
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
        modifier = modifier.heightIn(min = EmiSpacing.minTouchTarget).clip(RoundedCornerShape(EmiRadius.md)).clickable(role = Role.Button, onClick = onClick),
        shape = RoundedCornerShape(EmiRadius.md),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Row(
            modifier = Modifier.padding(EmiSpacing.sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
        ) {
            Box(
                modifier = Modifier.size(34.dp).clip(CircleShape).background(tokens.brandSoft),
                contentAlignment = Alignment.Center,
            ) {
                EmiIcon(icon, tokens.brandAccent, 18.dp)
            }
            Text(label, style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
        }
    }
}

@Composable
private fun ProfileRow(title: String, subtitle: String, icon: EmiIconKind, onClick: (() -> Unit)? = null) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 58.dp)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(horizontal = EmiSpacing.lg, vertical = EmiSpacing.sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
    ) {
        EmiIcon(icon, MaterialTheme.colorScheme.onSurfaceVariant, 20.dp)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (onClick != null) EmiIcon(EmiIconKind.CHEVRON, MaterialTheme.colorScheme.onSurfaceVariant, 16.dp)
    }
}

@Composable
private fun SyncStatus(context: Context, tokens: EmiSemanticColors) {
    val prefs = remember(context) { context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE) }
    var attempt by remember { mutableLongStateOf(prefs.getLong("last_bg_sync_at", 0L)) }
    var success by remember { mutableLongStateOf(prefs.getLong("last_successful_sync", 0L)) }
    var errorCode by remember { mutableStateOf(prefs.getString("last_bg_sync_error", null)) }
    var failureReason by remember { mutableStateOf(prefs.getString("last_bg_sync_reason", null)) }
    var failedStep by remember { mutableStateOf(prefs.getString("last_bg_sync_step", null)) }
    var authRejected by remember { mutableStateOf(prefs.getBoolean("bg_sync_auth_rejected", false)) }
    var pushError by remember { mutableStateOf(prefs.getString("last_push_reg_error", null)) }
    var queued by remember { mutableStateOf<Boolean?>(null) }

    DisposableEffect(prefs) {
        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { p, key ->
            if (key in setOf("last_bg_sync_at", "last_successful_sync", "last_bg_sync_error",
                    "last_bg_sync_reason", "last_bg_sync_step", "bg_sync_auth_rejected", "last_push_reg_error")) {
                attempt = p.getLong("last_bg_sync_at", 0L)
                success = p.getLong("last_successful_sync", 0L)
                errorCode = p.getString("last_bg_sync_error", null)
                failureReason = p.getString("last_bg_sync_reason", null)
                failedStep = p.getString("last_bg_sync_step", null)
                authRejected = p.getBoolean("bg_sync_auth_rejected", false)
                pushError = p.getString("last_push_reg_error", null)
                if (key != "last_push_reg_error") queued = null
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

    val hasSyncError = attempt >= success && errorCode != null
    val network = rememberInternetReadiness()

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Device sync", style = MaterialTheme.typography.titleSmall)
            EmiStatusIndicator(
                label = when { network != InternetReadiness.VALIDATED -> "Offline / no internet"; queued == true -> "Queued"; hasSyncError -> "Attention"; success > 0 -> "Last sync succeeded"; else -> "Pending" },
                tone = if (hasSyncError || network != InternetReadiness.VALIDATED) EmiBadgeTone.WARNING else if (queued == true) EmiBadgeTone.INFO else if (success > 0) EmiBadgeTone.SUCCESS else EmiBadgeTone.NEUTRAL,
                tokens = tokens,
            )
        }
        Text(
            if (success > 0) "Last successful sync · ${DateFormat.getDateTimeInstance().format(Date(success))}"
            else "No successful sync recorded yet",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (attempt > 0) Text(
            "Last attempted sync · ${DateFormat.getDateTimeInstance().format(Date(attempt))}",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (hasSyncError) {
            val summaryText = if (errorCode == "PendingRetry") {
                "Some updates are pending. Android will retry in the background."
            } else {
                syncErrorSummary(errorCode!!, failedStep, authRejected, failureReason)
            }
            Surface(
                shape = RoundedCornerShape(EmiRadius.sm),
                color = tokens.warningSoft,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(summaryText, modifier = Modifier.padding(10.dp), style = MaterialTheme.typography.bodySmall, color = tokens.warning)
            }
        }
        pushError?.let {
            Text("Push registration is pending.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (!BuildConfig.PUSH_CONFIGURED) {
            Text("Periodic checks only · Push messaging is not configured", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        OutlinedButton(
            enabled = queued != true,
            shape = RoundedCornerShape(EmiRadius.md),
            border = BorderStroke(1.dp, tokens.border),
            modifier = Modifier.fillMaxWidth().heightIn(min = EmiSpacing.minTouchTarget),
            onClick = {
                prefs.edit().putBoolean("bg_sync_auth_rejected", false).apply()
                queued = runCatching { DeviceSyncJobService.wake(context) }.getOrDefault(false)
            },
        ) {
            EmiIcon(EmiIconKind.REFRESH, MaterialTheme.colorScheme.onSurface, 16.dp)
            Spacer(Modifier.width(6.dp))
            Text(if (queued == true) "Sync queued…" else "Sync now")
        }
        if (queued == false) {
            Text("Unable to queue sync. Check enrollment and try again.", style = MaterialTheme.typography.bodySmall, color = tokens.danger)
        }
    }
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