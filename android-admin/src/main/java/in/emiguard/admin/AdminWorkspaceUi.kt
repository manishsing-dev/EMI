package `in`.emiguard.admin

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

internal fun Agreement.toAdminUi(workspace: Workspace, today: java.time.LocalDate?): AdminAgreementUi {
    val firstUnpaid = schedule.firstOrNull { it.remaining > 0L }
    val customerRec = workspace.customers.firstOrNull { it.id == customer }
    val deviceRec = workspace.devices.firstOrNull { it.model == model && (branch.isEmpty() || it.branch == branch) }
    val dueSoon = today != null && firstUnpaid != null &&
        firstUnpaid.date >= today && firstUnpaid.date <= today.plusDays(7)
    val uiStatus = when {
        closed || release == "confirmed" -> AdminAgreementStatus.RELEASED
        onHold -> AdminAgreementStatus.LOCKED
        dpd > 0L -> AdminAgreementStatus.OVERDUE
        dueSoon -> AdminAgreementStatus.DUE_SOON
        else -> AdminAgreementStatus.ACTIVE
    }
    return AdminAgreementUi(
        id = id,
        customerName = name,
        phone = customerRec?.phoneTail.orEmpty(),
        deviceModel = model,
        imeiTail = deviceRec?.serialTail?.takeLast(4)?.ifBlank { id.takeLast(4) } ?: id.takeLast(4),
        paidCount = schedule.count { it.remaining == 0L },
        totalCount = schedule.size,
        nextDuePaise = firstUnpaid?.remaining ?: 0L,
        balancePaise = balance,
        nextDueDate = firstUnpaid?.date?.toString() ?: "Settled",
        dpd = dpd.toInt(),
        status = uiStatus,
        lastSyncLabel = enrolled.replace('_', ' ').ifBlank { "not synced" },
    )
}

internal fun SaleDraft.toSale(workspace: Workspace, today: java.time.LocalDate): Sale? {
    val normalizedPhone = customerPhone(phone) ?: return null
    val existingCustomer = workspace.customers.firstOrNull {
        it.phoneTail.isNotEmpty() && normalizedPhone.endsWith(it.phoneTail)
    }
    val device = workspace.devices.firstOrNull {
        !it.sold && !it.archived && it.model.equals(deviceModel.trim(), ignoreCase = true)
    } ?: workspace.devices.firstOrNull { !it.sold && !it.archived } ?: return null
    val terms = Terms(
        price = sellingPricePaise,
        deposit = downPaymentPaise,
        fee = 0L,
        bps = 0,
        months = tenureMonths,
        method = "Flat",
        firstDue = today.plusMonths(1),
    )
    return Sale(
        customer = existingCustomer,
        name = customerName.trim(),
        phone = normalizedPhone,
        device = device,
        signer = customerName.trim(),
        terms = terms,
    )
}

internal enum class AdminAgreementStatus { ACTIVE, DUE_SOON, OVERDUE, LOCKED, RELEASED }

internal enum class AdminFilter(val label: String) {
    ALL("All"),
    OVERDUE("Overdue"),
    DUE_SOON("Due soon"),
    LOCKED("Locked"),
    OFFLINE("Offline 48h+"),
}

internal data class AdminAgreementUi(
    val id: String,
    val customerName: String,
    val phone: String,
    val deviceModel: String,
    val imeiTail: String,
    val paidCount: Int,
    val totalCount: Int,
    val nextDuePaise: Long,
    val balancePaise: Long,
    val nextDueDate: String,
    val dpd: Int,
    val status: AdminAgreementStatus,
    val lastSyncLabel: String,
    val offlineOver48h: Boolean = false,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AdminWorkspace(
    shopName: String,
    agreements: List<AdminAgreementUi>,
    busy: Boolean,
    errorMessage: String?,
    onRefresh: () -> Unit,
    onNewSale: () -> Unit,
    onRecordPayment: (agreementId: String, amountPaise: Long, mode: String, reference: String) -> Unit,
    onDeviceCommand: (agreementId: String, command: AdminDeviceCommand, note: String) -> Unit,
    onSignOut: () -> Unit,
) {
    val tokens = adminTokens()
    val context = LocalContext.current
    val listState = rememberLazyListState()
    val fabExpanded by remember { derivedStateOf { listState.firstVisibleItemIndex == 0 } }

    var searchQuery by rememberSaveable { mutableStateOf("") }
    var activeFilter by rememberSaveable { mutableStateOf(AdminFilter.ALL) }
    var selectedForControl by remember { mutableStateOf<AdminAgreementUi?>(null) }
    var paymentTarget by remember { mutableStateOf<AdminAgreementUi?>(null) }
    var commandConfirm by remember { mutableStateOf<Pair<AdminAgreementUi, AdminDeviceCommand>?>(null) }

    val overdueItems = remember(agreements) { agreements.filter { it.status == AdminAgreementStatus.OVERDUE || it.dpd > 0 } }
    val dueSoonItems = remember(agreements) { agreements.filter { it.status == AdminAgreementStatus.DUE_SOON } }
    val lockedCount = remember(agreements) { agreements.count { it.status == AdminAgreementStatus.LOCKED } }

    val filtered = remember(agreements, searchQuery, activeFilter) {
        val q = searchQuery.trim().lowercase()
        agreements.filter { row ->
            val matchesFilter = when (activeFilter) {
                AdminFilter.ALL -> true
                AdminFilter.OVERDUE -> row.status == AdminAgreementStatus.OVERDUE || row.dpd > 0
                AdminFilter.DUE_SOON -> row.status == AdminAgreementStatus.DUE_SOON
                AdminFilter.LOCKED -> row.status == AdminAgreementStatus.LOCKED
                AdminFilter.OFFLINE -> row.offlineOver48h
            }
            val matchesSearch = q.isEmpty() ||
                row.customerName.lowercase().contains(q) ||
                row.phone.contains(q) ||
                row.imeiTail.lowercase().contains(q) ||
                row.deviceModel.lowercase().contains(q)
            matchesFilter && matchesSearch
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(color = tokens.commandHeader, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = AdminSpacing.lg, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(
                            text = shopName.ifBlank { "EMIGuard Dealer" },
                            style = MaterialTheme.typography.titleLarge,
                            color = tokens.onCommandHeader,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = "${agreements.size} financed devices · $lockedCount locked",
                            style = MaterialTheme.typography.labelSmall,
                            color = tokens.commandMuted,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        IconButton(onClick = onRefresh, enabled = !busy) {
                            if (busy) {
                                CircularProgressIndicator(strokeWidth = 2.dp, color = tokens.onCommandHeader, modifier = Modifier.size(18.dp))
                            } else {
                                AdminIcon(AdminIconKind.REFRESH, tokens.onCommandHeader, 19.dp)
                            }
                        }
                        IconButton(onClick = onSignOut) {
                            AdminIcon(AdminIconKind.LOGOUT, tokens.commandMuted, 19.dp)
                        }
                    }
                }
            }
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNewSale,
                expanded = fabExpanded,
                containerColor = tokens.brandAccent,
                contentColor = Color.White,
                shape = RoundedCornerShape(16.dp),
                icon = { AdminIcon(AdminIconKind.PLUS, Color.White, 20.dp) },
                text = { Text("New EMI Sale", style = MaterialTheme.typography.labelLarge) },
            )
        },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(start = AdminSpacing.lg, end = AdminSpacing.lg, top = AdminSpacing.md, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
        ) {
            if (!errorMessage.isNullOrBlank()) {
                item(key = "admin-err") {
                    Surface(
                        shape = RoundedCornerShape(AdminRadius.md),
                        color = tokens.dangerSoft,
                        border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.35f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            AdminIcon(AdminIconKind.WARNING, tokens.danger, 18.dp)
                            Text(errorMessage, style = MaterialTheme.typography.bodySmall, color = tokens.danger, modifier = Modifier.weight(1f))
                            TextButton(onClick = onRefresh) { Text("Retry", color = tokens.danger) }
                        }
                    }
                }
            }

            item(key = "kpi-strip") {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    AdminKpiCard(
                        modifier = Modifier.weight(1f),
                        label = "Overdue",
                        count = "${overdueItems.size}",
                        subtext = formatAdminInr(overdueItems.sumOf { it.nextDuePaise }),
                        accent = tokens.danger,
                        softBg = tokens.dangerSoft,
                        selected = activeFilter == AdminFilter.OVERDUE,
                    ) { activeFilter = if (activeFilter == AdminFilter.OVERDUE) AdminFilter.ALL else AdminFilter.OVERDUE }

                    AdminKpiCard(
                        modifier = Modifier.weight(1f),
                        label = "Due Soon",
                        count = "${dueSoonItems.size}",
                        subtext = formatAdminInr(dueSoonItems.sumOf { it.nextDuePaise }),
                        accent = tokens.warning,
                        softBg = tokens.warningSoft,
                        selected = activeFilter == AdminFilter.DUE_SOON,
                    ) { activeFilter = if (activeFilter == AdminFilter.DUE_SOON) AdminFilter.ALL else AdminFilter.DUE_SOON }

                    AdminKpiCard(
                        modifier = Modifier.weight(1f),
                        label = "Locked",
                        count = "$lockedCount",
                        subtext = "${agreements.size - lockedCount} active",
                        accent = tokens.dealerTeal,
                        softBg = tokens.dealerTealSoft,
                        selected = activeFilter == AdminFilter.LOCKED,
                    ) { activeFilter = if (activeFilter == AdminFilter.LOCKED) AdminFilter.ALL else AdminFilter.LOCKED }
                }
            }

            item(key = "search-bar") {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("Search name, phone, model, or IMEI…") },
                    leadingIcon = { AdminIcon(AdminIconKind.SEARCH, MaterialTheme.colorScheme.onSurfaceVariant, 18.dp) },
                    singleLine = true,
                    shape = RoundedCornerShape(AdminRadius.md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = MaterialTheme.colorScheme.surface,
                        unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            item(key = "filter-chips") {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AdminFilter.entries.forEach { filter ->
                        FilterChip(
                            selected = activeFilter == filter,
                            onClick = { activeFilter = filter },
                            label = { Text(filter.label) },
                        )
                    }
                }
            }

            if (filtered.isEmpty()) {
                item(key = "empty-list") {
                    Surface(
                        shape = RoundedCornerShape(AdminRadius.lg),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(28.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            AdminIcon(AdminIconKind.DEVICE, MaterialTheme.colorScheme.onSurfaceVariant, 28.dp)
                            Text("No matching devices", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Try clearing your filter or tap + New EMI Sale to enroll a handset.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            } else {
                items(filtered, key = { it.id }) { row ->
                    AdminAgreementRowCard(
                        item = row,
                        tokens = tokens,
                        onClick = { selectedForControl = row },
                        onQuickPay = { paymentTarget = row },
                    )
                }
            }
        }
    }

    selectedForControl?.let { target ->
        ModalBottomSheet(
            onDismissRequest = { selectedForControl = null },
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(target.customerName, style = MaterialTheme.typography.titleLarge)
                        Text(
                            "${target.deviceModel} · IMEI ••••${target.imeiTail} · Synced ${target.lastSyncLabel}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    FilledTonalIconButton(
                        onClick = {
                            runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${target.phone}"))) }
                        },
                    ) {
                        AdminIcon(AdminIconKind.PHONE, MaterialTheme.colorScheme.onSurface, 18.dp)
                    }
                }

                Surface(
                    shape = RoundedCornerShape(AdminRadius.md),
                    color = tokens.subtleSurface,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text("Next due (${target.nextDueDate})", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(formatAdminInr(target.nextDuePaise), style = MaterialTheme.typography.titleMedium)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("Outstanding (${target.paidCount}/${target.totalCount} paid)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(formatAdminInr(target.balancePaise), style = MaterialTheme.typography.titleMedium)
                        }
                    }
                }

                Button(
                    onClick = {
                        selectedForControl = null
                        paymentTarget = target
                    },
                    shape = RoundedCornerShape(AdminRadius.md),
                    colors = ButtonDefaults.buttonColors(containerColor = tokens.success, contentColor = Color.White),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                ) {
                    AdminIcon(AdminIconKind.RUPEE, Color.White, 18.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Record EMI Payment", style = MaterialTheme.typography.labelLarge)
                }

                Text("Device controls", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    val isLocked = target.status == AdminAgreementStatus.LOCKED
                    ControlActionTile(
                        modifier = Modifier.weight(1f),
                        label = if (isLocked) "Unlock Device" else "Lock Device",
                        icon = if (isLocked) AdminIconKind.UNLOCK else AdminIconKind.LOCK,
                        accent = if (isLocked) tokens.success else tokens.warning,
                        bg = if (isLocked) tokens.successSoft else tokens.warningSoft,
                    ) {
                        selectedForControl = null
                        commandConfirm = target to (if (isLocked) AdminDeviceCommand.UNLOCK else AdminDeviceCommand.LOCK)
                    }
                    ControlActionTile(
                        modifier = Modifier.weight(1f),
                        label = "Ring Device",
                        icon = AdminIconKind.RING,
                        accent = MaterialTheme.colorScheme.primary,
                        bg = tokens.subtleSurface,
                    ) {
                        selectedForControl = null
                        commandConfirm = target to AdminDeviceCommand.RING
                    }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ControlActionTile(
                        modifier = Modifier.weight(1f),
                        label = "Send Reminder",
                        icon = AdminIconKind.BELL,
                        accent = tokens.dealerTeal,
                        bg = tokens.dealerTealSoft,
                    ) {
                        selectedForControl = null
                        commandConfirm = target to AdminDeviceCommand.REMINDER
                    }
                    ControlActionTile(
                        modifier = Modifier.weight(1f),
                        label = "Theft Mode",
                        icon = AdminIconKind.SHIELD,
                        accent = tokens.danger,
                        bg = tokens.dangerSoft,
                    ) {
                        selectedForControl = null
                        commandConfirm = target to AdminDeviceCommand.THEFT_MODE
                    }
                }
            }
        }
    }

    paymentTarget?.let { target ->
        RecordPaymentSheet(
            customerName = target.customerName,
            suggestedAmountPaise = target.nextDuePaise,
            onDismiss = { paymentTarget = null },
            onSubmit = { amountPaise, mode, reference ->
                onRecordPayment(target.id, amountPaise, mode, reference)
                paymentTarget = null
            },
        )
    }

    commandConfirm?.let { (target, cmd) ->
        DeviceActionConfirmSheet(
            customerName = target.customerName,
            deviceModel = target.deviceModel,
            command = cmd,
            onDismiss = { commandConfirm = null },
            onConfirm = { note ->
                onDeviceCommand(target.id, cmd, note)
                commandConfirm = null
            },
        )
    }
}

@Composable
private fun AdminKpiCard(
    modifier: Modifier,
    label: String,
    count: String,
    subtext: String,
    accent: Color,
    softBg: Color,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.clip(RoundedCornerShape(AdminRadius.lg)).clickable(onClick = onClick),
        shape = RoundedCornerShape(AdminRadius.lg),
        color = if (selected) softBg else MaterialTheme.colorScheme.surface,
        border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) accent else MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = accent, fontWeight = FontWeight.SemiBold)
            Text(count, style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onSurface)
            Text(subtext, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun AdminAgreementRowCard(
    item: AdminAgreementUi,
    tokens: AdminSemanticColors,
    onClick: () -> Unit,
    onQuickPay: () -> Unit,
) {
    val (accent, badgeBg, badgeLabel) = when (item.status) {
        AdminAgreementStatus.LOCKED -> Triple(tokens.danger, tokens.dangerSoft, "LOCKED")
        AdminAgreementStatus.OVERDUE -> Triple(tokens.danger, tokens.dangerSoft, "OVERDUE ${item.dpd}d")
        AdminAgreementStatus.DUE_SOON -> Triple(tokens.warning, tokens.warningSoft, "DUE SOON")
        AdminAgreementStatus.RELEASED -> Triple(tokens.dealerTeal, tokens.dealerTealSoft, "RELEASED")
        AdminAgreementStatus.ACTIVE -> Triple(tokens.success, tokens.successSoft, "ACTIVE")
    }

    Surface(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(AdminRadius.lg)).clickable(onClick = onClick),
        shape = RoundedCornerShape(AdminRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Row(modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Box(modifier = Modifier.width(5.dp).fillMaxHeight().background(accent))
            Column(
                modifier = Modifier.weight(1f).padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top,
                ) {
                    Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                        Text(item.customerName, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${item.deviceModel} · ••••${item.imeiTail}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Surface(shape = RoundedCornerShape(AdminRadius.pill), color = badgeBg) {
                        Text(
                            badgeLabel,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            color = accent,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "${item.paidCount}/${item.totalCount} paid · Next ${formatAdminInr(item.nextDuePaise)} (${item.nextDueDate})",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (item.balancePaise > 0L) {
                        TextButton(
                            onClick = onQuickPay,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text("Collect ₹", style = MaterialTheme.typography.labelLarge, color = tokens.success)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ControlActionTile(
    modifier: Modifier,
    label: String,
    icon: AdminIconKind,
    accent: Color,
    bg: Color,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.height(68.dp).clip(RoundedCornerShape(AdminRadius.md)).clickable(onClick = onClick),
        shape = RoundedCornerShape(AdminRadius.md),
        color = bg,
        border = BorderStroke(1.dp, accent.copy(alpha = 0.25f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            AdminIcon(icon, accent, 20.dp)
            Text(label, style = MaterialTheme.typography.labelLarge, color = accent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
