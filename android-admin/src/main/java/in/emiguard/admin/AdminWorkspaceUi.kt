package `in`.emiguard.admin

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate

internal enum class AdminAgreementStatus(val label: String) {
    ACTIVE("Active"), DUE_SOON("Due soon"), OVERDUE("Overdue"), DISPUTED("Dispute hold"),
    SETTLED("Settled · release unconfirmed"), CLOSED("Closed · review release"), RELEASED("Release confirmed"),
}
internal fun Agreement.adminStatus(today: LocalDate?): AdminAgreementStatus = when {
    onHold -> AdminAgreementStatus.DISPUTED
    release.equals("confirmed", true) -> AdminAgreementStatus.RELEASED
    closed -> AdminAgreementStatus.CLOSED
    balance == 0L -> AdminAgreementStatus.SETTLED
    dpd > 0L -> AdminAgreementStatus.OVERDUE
    today != null && schedule.firstOrNull { it.remaining > 0L }?.date?.let {
        it >= today && it <= today.plusDays(7)
    } == true -> AdminAgreementStatus.DUE_SOON
    else -> AdminAgreementStatus.ACTIVE
}
internal fun Agreement.linkedDevice(workspace: Workspace): Device? =
    deviceId.takeIf(String::isNotBlank)?.let { id -> workspace.devices.singleOrNull { it.id == id } }
private fun maskTail(value: String): String =
    value.trim().takeIf { it.isNotEmpty() && it != "null" }?.let { "•••• " + it.takeLast(4) } ?: "Unavailable"

private enum class Section(val title: String, val icon: AdminIconKind) {
    OVERVIEW("Overview", AdminIconKind.SHIELD), USERS("Users", AdminIconKind.PHONE),
    SALES("Sales", AdminIconKind.RUPEE), STOCK("Stock", AdminIconKind.DEVICE),
    PAYMENTS("Payments", AdminIconKind.CHECK), MORE("More", AdminIconKind.BELL),
}
private enum class DetailTab(val title: String) {
    SUMMARY("Summary"), PAYMENTS("Payments"), DEVICE("Device status"), HISTORY("History"), ENROLLMENT("Enrollment QR"),
}
private enum class MoreSection(val title: String) {
    REPORTS("Reports"), DISPUTES("Disputes"), STAFF("Staff"), SETTINGS("Settings"),
}
private data class Metric(val label: String, val value: String, val tint: Color)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AdminWorkspace(
    state: AdminState,
    appearance: AdminAppearance,
    onAppearanceChange: (AdminAppearance) -> Unit,
    onRefresh: () -> Unit,
    onLoadCorporateOverview: () -> Unit,
    onChangeShop: () -> Unit,
    onNewSale: () -> Unit,
    onRecordPayment: (Agreement, Long, String, String) -> Unit,
    onPaymentDismiss: () -> Unit,
    onRetailPayment: (RetailSale, Long, String, String) -> Unit,
    onRetailReverse: (RetailSale, RetailReceipt, String, String) -> Unit,
    onLoadDevice: (Agreement) -> Unit,
    onRequestRelease: (Agreement, String) -> Unit,
    onLoadStaff: () -> Unit,
    onUpdateStaff: (String, String) -> Unit,
    onOpenDispute: (Agreement, String) -> Unit,
    onResolveDispute: (AdminDispute, String) -> Unit,
    onCreateCustomer: (String, String) -> Unit,
    onArchiveCustomer: (Customer, String) -> Unit,
    onPage: (Int) -> Unit,
    onRegisterInventory: (InventoryRegistration) -> Unit,
    onIssueInvite: (Agreement, AdminInviteKind) -> Unit,
    onClearInvite: () -> Unit,
    onSignOut: () -> Unit,
) {
    val shop = state.selected ?: return
    val workspace = state.authorizedWorkspace()
    val tokens = adminTokens()
    val owner = shop.branch == null && shop.role == "owner"
    val retail = shop.branch == null && shop.role in setOf("owner", "cashier")
    val canCreateSale = owner && shop.inventoryEnabled && workspace?.canSeeInventory == true
    val canSeeCustomers = retail && workspace != null
    val canSeeAgreements = workspace?.canSeeAgreements == true
    val canSeeStock = workspace?.canSeeInventory == true && shop.inventoryEnabled
    val canRegisterInventory = shop.branch == null && shop.role in setOf("owner", "clerk") && canSeeStock
    val canSeePayments = canSeeAgreements && (retail || workspace?.collect == true)
    val available = buildList {
        add(Section.OVERVIEW)
        if (canSeeCustomers) add(Section.USERS)
        if (canSeeAgreements) add(Section.SALES)
        if (canSeeStock) add(Section.STOCK)
        if (canSeePayments) add(Section.PAYMENTS)
        add(Section.MORE)
    }
    var section by rememberSaveable(shop.id, shop.branch, shop.role) { mutableStateOf(Section.OVERVIEW) }
    var query by rememberSaveable(shop.id, shop.branch, shop.role, section) { mutableStateOf("") }
    var filter by rememberSaveable(shop.id, shop.branch, shop.role, section) { mutableStateOf("All") }
    var detailId by rememberSaveable(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var detailTab by rememberSaveable(shop.id, shop.branch, shop.role, detailId) { mutableStateOf(DetailTab.SUMMARY) }
    var paymentId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var cashPaymentId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var cashHistoryId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var reverseReceiptId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var releaseId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var submittedRelease by remember(shop.id, shop.branch, shop.role) { mutableStateOf(false) }
    var customerId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var customerForm by remember(shop.id, shop.branch, shop.role) { mutableStateOf(false) }
    var archiveId by remember(shop.id, shop.branch, shop.role) { mutableStateOf<String?>(null) }
    var moreSection by rememberSaveable(shop.id, shop.branch, shop.role) { mutableStateOf(MoreSection.REPORTS) }
    val moreSections = buildList {
        add(MoreSection.REPORTS)
        if (retail && canSeeAgreements) add(MoreSection.DISPUTES)
        if (owner) add(MoreSection.STAFF)
        add(MoreSection.SETTINGS)
    }
    LaunchedEffect(moreSections) { if (moreSection !in moreSections) moreSection = MoreSection.REPORTS }
    var inventoryForm by remember(shop.id, shop.branch, shop.role) { mutableStateOf(false) }
    val agreement = workspace?.agreements?.singleOrNull { it.id == detailId }
    val selectedCustomer = workspace?.customers?.singleOrNull { it.id == customerId }
    // Invitations are short-lived credentials, not saved UI state. Clear when this panel
    // is no longer displayed, its workspace/role changes, or the activity leaves composition.
    val clearInviteLatest by rememberUpdatedState(onClearInvite)
    if (detailTab == DetailTab.ENROLLMENT && agreement != null && canSeeAgreements && owner) {
        DisposableEffect(shop.id, shop.branch, shop.role, agreement.id) {
            onDispose { clearInviteLatest() }
        }
    }
    LaunchedEffect(state.invite, detailTab, agreement?.id, shop.id, shop.branch, shop.role) {
        if (state.invite != null && (!owner || !canSeeAgreements || detailTab != DetailTab.ENROLLMENT ||
                state.invite.agreementId != agreement?.id)) onClearInvite()
    }
    val payment = workspace?.agreements?.singleOrNull { it.id == paymentId }
    val cashPayment = workspace?.retailSales?.singleOrNull { it.id == cashPaymentId && it.standalone }
    val reverseReceipt = workspace?.retailReceipts?.singleOrNull { it.id == reverseReceiptId }
    val reverseSale = workspace?.retailSales?.singleOrNull { it.id == reverseReceipt?.saleId && it.standalone }
    val release = workspace?.agreements?.singleOrNull { it.id == releaseId }
    val archivedCustomer = workspace?.customers?.singleOrNull { it.id == archiveId }
    LaunchedEffect(available) { if (section !in available) section = Section.OVERVIEW }
    LaunchedEffect(detailId) { if (detailId != null) detailTab = DetailTab.SUMMARY }
    val selectAgreement: (Agreement) -> Unit = { detailId = it.id; detailTab = DetailTab.SUMMARY }
    BackHandler(agreement != null || selectedCustomer != null || section != Section.OVERVIEW) {
        when {
            agreement != null -> detailId = null
            selectedCustomer != null -> customerId = null
            else -> { section = Section.OVERVIEW; query = ""; filter = "All" }
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Column(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = AdminSpacing.lg, vertical = AdminSpacing.sm)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    if (agreement != null || selectedCustomer != null) {
                        IconButton(onClick = { detailId = null; customerId = null }, modifier = Modifier.size(48.dp)) {
                            Box(Modifier.semantics { contentDescription = "Go back" }) { AdminIcon(AdminIconKind.BACK, MaterialTheme.colorScheme.onSurface, 22.dp) }
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        Text(when { agreement != null -> "Agreement"; selectedCustomer != null -> "Customer"; else -> section.title },
                            style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
                        Text(shop.name, style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(shop.scopeLabel(), style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = onRefresh, enabled = !state.busy, modifier = Modifier.size(48.dp)) {
                        Box(Modifier.semantics { contentDescription = "Refresh workspace" }) {
                            AdminIcon(AdminIconKind.REFRESH, MaterialTheme.colorScheme.onSurface, 22.dp)
                        }
                    }
                }
                if (agreement == null && selectedCustomer == null) {
                    TextButton(onClick = onChangeShop, enabled = !state.busy, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text("Switch company or branch")
                    }
                }
                if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        },
        bottomBar = {
            if (agreement == null && selectedCustomer == null) {
                Surface(tonalElevation = 2.dp) {
                    BoxWithConstraints(Modifier.fillMaxWidth().navigationBarsPadding()) {
                        val itemWidth = (maxWidth / available.size).coerceAtLeast(60.dp)
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup(),
                            horizontalArrangement = Arrangement.Center) {
                            available.forEach { tab ->
                                val active = section == tab
                                val tint = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                Column(Modifier.width(itemWidth).heightIn(min = 64.dp)
                                    .selectable(selected = active, role = Role.Tab, onClick = {
                                        section = tab; query = ""; filter = "All"
                                    }).padding(vertical = AdminSpacing.sm),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                                    Box(Modifier.width(46.dp).height(30.dp).clip(RoundedCornerShape(AdminRadius.pill))
                                        .background(if (active) tokens.brandSoft else Color.Transparent), contentAlignment = Alignment.Center) {
                                        AdminIcon(tab.icon, tint, 20.dp)
                                    }
                                    Text(tab.title, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, color = tint)
                                }
                            }
                        }
                    }
                }
            }
        },
        floatingActionButton = {
            if (agreement == null && selectedCustomer == null && !state.busy) {
                when {
                    section == Section.SALES && canCreateSale -> ExtendedFloatingActionButton(onClick = onNewSale,
                        icon = { AdminIcon(AdminIconKind.PLUS, MaterialTheme.colorScheme.onPrimaryContainer) }, text = { Text("New sale") })
                    section == Section.STOCK && canRegisterInventory -> ExtendedFloatingActionButton(onClick = { inventoryForm = true },
                        icon = { AdminIcon(AdminIconKind.PLUS, MaterialTheme.colorScheme.onPrimaryContainer) }, text = { Text("New device") })
                    section == Section.USERS && owner -> ExtendedFloatingActionButton(onClick = { customerForm = true },
                        icon = { AdminIcon(AdminIconKind.PLUS, MaterialTheme.colorScheme.onPrimaryContainer) }, text = { Text("New customer") })
                }
            }
        },
    ) { inset ->
        Box(Modifier.fillMaxSize().padding(inset), contentAlignment = Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max = 840.dp).fillMaxSize(),
                contentPadding = PaddingValues(start = AdminSpacing.lg, end = AdminSpacing.lg, top = AdminSpacing.sm, bottom = 92.dp),
                verticalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
                state.error?.let { message -> item("error") { WorkspaceNotice(message, tokens, error = true) } }
                state.notice?.let { message -> item("notice") { WorkspaceNotice(message, tokens) } }
                if (workspace == null) {
                    item("workspace-empty") {
                        WorkspaceNotice(if (state.busy) "Loading authorized workspace…" else "Workspace is not available. Refresh to try again.", tokens)
                    }
                    if (section == Section.MORE) item("account-actions") { AccountActions(shop, appearance, onAppearanceChange, onChangeShop, onSignOut) }
                    return@LazyColumn
                }
                state.updated?.let { stamp ->
                    item("updated") { Text("Last successful refresh: ${stamp.toString()}", style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
                if (agreement != null && canSeeAgreements) {
                    item("agreement-header") {
                        AgreementHero(if (state.release?.takeIf { it.first == agreement.id }?.second?.status == "confirmed") agreement.copy(release = "confirmed") else agreement, workspace, tokens)
                    }
                    item("detail-tabs") {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup(),
                            horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                            DetailTab.entries.forEach { tab ->
                                FilterChip(selected = detailTab == tab, onClick = {
                                    detailTab = tab
                                    if ((tab == DetailTab.DEVICE || tab == DetailTab.HISTORY) && retail && !state.busy) onLoadDevice(agreement)
                                }, label = { Text(tab.title) }, modifier = Modifier.heightIn(min = 48.dp))
                            }
                        }
                    }
                    when (detailTab) {
                        DetailTab.SUMMARY -> {
                            item("summary") {
                                WorkspaceCard {
                                    DetailLine("Agreement ID", agreement.id)
                                    DetailLine("Customer", agreement.name)
                                    DetailLine("Device", agreement.model)
                                    DetailLine("Branch", agreement.branch.ifBlank { "Not supplied" })
                                    DetailLine("Linked serial tail", maskTail(agreement.linkedDevice(workspace)?.serialTail.orEmpty()))
                                    DetailLine("Repayment guidance", agreement.paymentGuidance(workspace.today))
                                    agreement.financed?.let { DetailLine("Financed", money(it)) }
                                    agreement.paid?.let { DetailLine("Recorded payments", money(it)) }
                                }
                            }
                            if (workspace.collect && !agreement.closed && !agreement.onHold && agreement.balance > 0L) item("record") {
                                Button(onClick = { paymentId = agreement.id }, enabled = !state.busy && state.receipt == null, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                                    Text("Record payment")
                                }
                            }
                        }
                        DetailTab.PAYMENTS -> {
                            item("payment-overview") { WorkspaceNotice("Only confirmed ledger entries appear here. Do not duplicate an unconfirmed payment.", tokens) }
                            if (workspace.collect && !agreement.closed && !agreement.onHold && agreement.balance > 0L) item("record") {
                                Button(onClick = { paymentId = agreement.id }, enabled = !state.busy && state.receipt == null, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Record payment") }
                            }
                            item("schedule-title") { WorkspaceHeading("Installment schedule") }
                            if (agreement.schedule.isEmpty()) item("no-schedule") { WorkspaceNotice("No schedule supplied for this workspace.", tokens) }
                            items(agreement.schedule) { row ->
                                WorkspaceCard {
                                    DetailLine(row.date.toString(), money(row.amount))
                                    DetailLine("Remaining", money(row.remaining))
                                }
                            }
                            item("receipts-title") { WorkspaceHeading("Recorded receipts") }
                            val receipts = workspace.receipts.filter { it.loan == agreement.id }
                            if (receipts.isEmpty()) item("no-receipts") { WorkspaceNotice("No receipt records returned for this agreement.", tokens) }
                            items(receipts, key = { "detail-receipt-${it.id}" }) { ReceiptCard(it, workspace) }
                        }
                        DetailTab.DEVICE -> {
                            item("device") {
                                DeviceDetails(agreement, workspace, state, tokens, retail, owner, onLoadDevice = { onLoadDevice(agreement) },
                                    onRelease = { submittedRelease = false; releaseId = agreement.id })
                            }
                        }
                        DetailTab.ENROLLMENT -> {
                            item("enrollment") {
                                AdminInvitePanel(agreement = agreement,
                                    invite = state.invite?.takeIf { owner && it.agreementId == agreement.id },
                                    owner = owner, busy = state.busy, error = state.error,
                                    onIssue = { kind ->
                                        if (owner && canSeeAgreements && !state.busy) onIssueInvite(agreement, kind)
                                    }, onClear = onClearInvite)
                            }
                        }
                        DetailTab.HISTORY -> {
                            item("history-title") { WorkspaceHeading("Device event history") }
                            if (retail) item("load-history") {
                                OutlinedButton(onClick = { onLoadDevice(agreement) }, enabled = !state.busy,
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Refresh device history") }
                            }
                            val events = state.events?.takeIf { it.first == agreement.id }?.second
                            if (events.isNullOrEmpty()) item("no-events") {
                                WorkspaceNotice(if (!retail) "Device history is not available for this role." else if (events == null) "Load history to view server records." else "No recorded device events.", tokens)
                            }
                            items(events.orEmpty(), key = { "event-${it.id}" }) { event ->
                                WorkspaceCard {
                                    DetailLine("Event", event.kind.replace('_', ' '))
                                    DetailLine("Server status", event.status)
                                    DetailLine("Queued", event.queued.ifBlank { "Not recorded" })
                                    DetailLine("Acknowledgment", event.acknowledgement.ifBlank { "Not recorded" })
                                }
                            }
                        }
                    }
                    return@LazyColumn
                }
                if (selectedCustomer != null && canSeeCustomers) {
                    val linked = workspace.agreements.filter { it.customer == selectedCustomer.id }
                    item("customer-header") { CustomerCard(selectedCustomer, linked, tokens, null) }
                    item("customer-meta") { WorkspaceCard { DetailLine("Customer ID", selectedCustomer.id); DetailLine("Phone tail", maskTail(selectedCustomer.phoneTail)) } }
                    if (owner) item("archive") {
                        OutlinedButton(onClick = { archiveId = selectedCustomer.id }, enabled = !state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                            Text(if (selectedCustomer.archived) "Restore customer" else "Archive customer")
                        }
                    }
                    item("customer-sales") { WorkspaceHeading("Linked agreements") }
                    if (linked.isEmpty()) item("no-linked") { WorkspaceNotice("No linked agreements returned.", tokens) }
                    items(linked, key = { "customer-loan-${it.id}" }) { AgreementCard(it, workspace, tokens) { selectAgreement(it) } }
                    return@LazyColumn
                }
                val agreements = if (canSeeAgreements) workspace.agreements else emptyList()
                val q = query.trim()
                when (section) {
                    Section.OVERVIEW -> {
                        item("overview-hero") {
                            Surface(shape = RoundedCornerShape(AdminRadius.xl), color = Color.Transparent) {
                                Column(Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(tokens.commandHeader, tokens.commandHeader.copy(alpha = 0.88f))))
                                    .padding(AdminSpacing.xl), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                                    Text("Workspace", color = tokens.commandMuted, style = MaterialTheme.typography.labelLarge)
                                    Text(shop.name, color = tokens.onCommandHeader, style = MaterialTheme.typography.headlineMedium)
                                    Text(shop.scopeLabel(), color = tokens.onCommandHeader, style = MaterialTheme.typography.bodyMedium)
                                    if (canSeeAgreements) {
                                        Text("Outstanding · loaded records", color = tokens.commandMuted)
                                        Text(money(agreements.filterNot { it.closed }.sumOf { it.balance }), color = tokens.onCommandHeader, style = MaterialTheme.typography.headlineLarge)
                                    }
                                    if (canCreateSale) Button(onClick = onNewSale, enabled = !state.busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("New sale") }
                                }
                            }
                        }
                        if (shop.canReviewCorporateOverview()) item("corporate-overview") {
                            AdminCorporateOverviewCard(state.currentCorporateOverview(), state.busy, onLoadCorporateOverview)
                        }
                        item("overview-metrics") { MetricRail(metrics(workspace, canSeeAgreements, canSeeStock, canSeeCustomers, canSeePayments, tokens), tokens) }
                        if (canSeeAgreements) {
                            item("review-title") { WorkspaceHeading("Agreements needing attention") }
                            val review = agreements.filter { !it.closed && (it.onHold || it.dpd > 0) }
                            if (review.isEmpty()) item("review-empty") { WorkspaceNotice("No overdue or dispute-held agreements on this loaded page.", tokens) }
                            items(review.take(6), key = { "review-${it.id}" }) { AgreementCard(it, workspace, tokens) { selectAgreement(it) } }
                            item("all-sales") { TextButton(onClick = { section = Section.SALES }, modifier = Modifier.heightIn(min = 48.dp)) { Text("View all agreements") } }
                        }
                    }
                    Section.USERS -> {
                        item("user-metrics") { MetricRail(listOf(Metric("Customers", workspace.customers.size.toString(), tokens.brandAccent),
                            Metric("Active", workspace.customers.count { !it.archived }.toString(), tokens.success),
                            Metric("Archived", workspace.customers.count { it.archived }.toString(), tokens.warning)), tokens) }
                        item("user-filter") { SearchFilters(query, { query = it }, filter, { filter = it }, listOf("All", "Active", "Archived"), "Search name or phone tail") }
                        val customers = workspace.customers.filter {
                            (filter == "All" || (filter == "Archived") == it.archived) &&
                                (q.isEmpty() || it.name.contains(q, true) || it.phoneTail.takeLast(4).contains(q))
                        }
                        if (customers.isEmpty()) item("users-empty") { WorkspaceNotice("No matching customers.", tokens) }
                        items(customers, key = { "user-${it.id}" }) { customer ->
                            CustomerCard(customer, agreements.filter { it.customer == customer.id }, tokens) { customerId = customer.id }
                        }
                    }
                    Section.SALES -> {
                        item("sales-metrics") { MetricRail(metrics(workspace, true, false, false, false, tokens), tokens) }
                        item("sales-search") { SearchFilters(query, { query = it }, filter, { filter = it },
                            listOf("All", "Active", "Due soon", "Overdue", "Dispute hold", "Settled", "Closed", "Released"), "Search customer, model or reference") }
                        val rows = agreements.filter { row ->
                            val status = row.adminStatus(workspace.today)
                            val match = when (filter) {
                                "Active" -> status == AdminAgreementStatus.ACTIVE
                                "Due soon" -> status == AdminAgreementStatus.DUE_SOON
                                "Overdue" -> status == AdminAgreementStatus.OVERDUE
                                "Dispute hold" -> status == AdminAgreementStatus.DISPUTED
                                "Settled" -> status == AdminAgreementStatus.SETTLED
                                "Closed" -> status == AdminAgreementStatus.CLOSED
                                "Released" -> status == AdminAgreementStatus.RELEASED
                                else -> true
                            }
                            match && (q.isEmpty() || listOf(row.name, row.model, row.id,
                                row.linkedDevice(workspace)?.serialTail.orEmpty().takeLast(4), row.linkedDevice(workspace)?.imei1Tail.orEmpty().takeLast(4), row.linkedDevice(workspace)?.imei2Tail.orEmpty().takeLast(4)).any { it.contains(q, true) })
                        }
                        if (rows.isEmpty()) item("sales-empty") { WorkspaceNotice("No matching agreements on this page.", tokens) }
                        items(rows, key = { "sale-${it.id}" }) { AgreementCard(it, workspace, tokens) { selectAgreement(it) } }
                        // Cash sales are independent retail records, not financing ledger balances.
                        if (retail && filter == "All") {
                            val cash = workspace.retailSales.filter { it.standalone &&
                                (q.isEmpty() || listOf(it.customerName, it.modelSummary, it.id, it.branch).any { value -> value.contains(q, true) }) }
                            item("cash-sales-title") { WorkspaceHeading("Standalone cash sales") }
                            if (cash.isEmpty()) item("cash-sales-empty") { WorkspaceNotice("No matching standalone cash sales returned.", tokens) }
                            items(cash, key = { "cash-sale-${it.id}" }) { row ->
                                WorkspaceCard {
                                    Text(row.customerName.ifBlank { "Customer name not supplied" }, style = MaterialTheme.typography.titleMedium)
                                    Text(row.modelSummary.ifBlank { "Model not supplied" }, style = MaterialTheme.typography.bodySmall)
                                    DetailLine("Sale type", row.type)
                                    DetailLine("Recorded status", row.status)
                                    DetailLine("Total", money(row.total))
                                    DetailLine("Recorded paid", money(row.paid))
                                    DetailLine("Outstanding", money(row.balance))
                                    DetailLine("Sold at", row.soldAt)
                                    DetailLine("Branch", row.branch)
                                    if (retail && row.openLedger && row.balance > 0) {
                                        Button(onClick = { onPaymentDismiss(); cashPaymentId = row.id }, enabled = !state.busy && state.receipt == null,
                                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Record sale payment") }
                                    }
                                    TextButton(onClick = { cashHistoryId = if (cashHistoryId == row.id) null else row.id },
                                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                                        Text(if (cashHistoryId == row.id) "Hide payment history" else "View payment history")
                                    }
                                    if (cashHistoryId == row.id) {
                                        val entries = workspace.retailReceipts.filter { it.saleId == row.id }
                                        if (entries.isEmpty()) Text("No payment entries returned.", style = MaterialTheme.typography.bodySmall)
                                        entries.forEach { entry ->
                                            HorizontalDivider()
                                            Text(money(entry.amount), style = MaterialTheme.typography.titleMedium)
                                            DetailLine("Recorded date", entry.day)
                                            DetailLine("Payment type", entry.kind.replace('_', ' '))
                                            DetailLine("Method", entry.method.replace('_', ' '))
                                            DetailLine("Reference", entry.reference)
                                            if (entries.any { it.undoId == entry.id }) Text("Reversed", style = MaterialTheme.typography.labelMedium)
                                            if (canReverseRetailPayment(shop, row, entry, workspace.retailReceipts)) {
                                                OutlinedButton(onClick = { onPaymentDismiss(); reverseReceiptId = entry.id },
                                                    enabled = !state.busy && state.receipt == null,
                                                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Reverse this entry") }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Section.STOCK -> {
                        item("stock-metrics") { MetricRail(listOf(Metric("Loaded stock", workspace.devices.size.toString(), tokens.brandAccent),
                            Metric("Available", workspace.devices.count { !it.sold && !it.archived }.toString(), tokens.success),
                            Metric("Sold", workspace.devices.count { it.sold && !it.archived }.toString(), tokens.warning)), tokens) }
                        item("stock-search") { SearchFilters(query, { query = it }, filter, { filter = it }, listOf("All", "Available", "Sold", "Archived"), "Search model, branch or serial tail") }
                        val devices = workspace.devices.filter {
                            (when (filter) { "Available" -> !it.sold && !it.archived; "Sold" -> it.sold && !it.archived; "Archived" -> it.archived; else -> true }) &&
                                (q.isEmpty() || listOf(it.model, it.branch, it.serialTail.takeLast(4), it.imei1Tail.takeLast(4), it.imei2Tail.takeLast(4)).any { value -> value.contains(q, true) })
                        }
                        if (devices.isEmpty()) item("stock-empty") { WorkspaceNotice("No matching stock records on this page.", tokens) }
                        items(devices, key = { "stock-${it.id}" }) { device ->
                            val linked = agreements.singleOrNull { it.deviceId == device.id && !it.closed }
                            WorkspaceCard {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md), verticalAlignment = Alignment.CenterVertically) {
                                    Avatar("D", tokens, AdminIconKind.DEVICE)
                                    Column(Modifier.weight(1f)) {
                                        Text(device.model.ifBlank { "Device model not supplied" }, style = MaterialTheme.typography.titleMedium)
                                        Text("Serial ${maskTail(device.serialTail)}", color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                DetailLine("Status", if (device.archived) "Archived" else if (device.sold) "Sold" else "Available")
                                DetailLine("IMEI 1 tail", maskTail(device.imei1Tail))
                                DetailLine("IMEI 2 tail", maskTail(device.imei2Tail))
                                DetailLine("Branch", device.branch.ifBlank { "Not supplied" })
                                if (device.condition.isNotBlank()) DetailLine("Condition", device.condition)
                                if (device.lifecycleStatus.isNotBlank()) DetailLine("Lifecycle", device.lifecycleStatus)
                                if (linked != null) TextButton(onClick = { selectAgreement(linked) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("View linked agreement") }
                            }
                        }
                    }
                    Section.PAYMENTS -> {
                        if (shop.branch == null) item("payment-metrics") { MetricRail(listOf(Metric("Recorded payments", workspace.receipts.size.toString(), tokens.brandAccent),
                            Metric("Recorded total", money(workspace.receipts.sumOf { it.amount }), tokens.success)), tokens) }
                        item("payments-search") { SearchFilters(query, { query = it }, filter, { filter = it }, listOf("All"), "Search receipt or agreement") }
                        val receipts = workspace.receipts.filter { receipt ->
                            q.isEmpty() || listOf(receipt.reference, receipt.loan, receipt.id,
                                agreements.firstOrNull { it.id == receipt.loan }?.name.orEmpty()).any { it.contains(q, true) }
                        }.sortedByDescending { it.date }
                        if (receipts.isEmpty()) item("payments-empty") {
                            WorkspaceNotice(if (shop.branch != null) "Receipt history is not supplied for this branch workspace. Open an agreement to record permitted cash payments." else "No matching recorded receipts.", tokens)
                        }
                        items(receipts, key = { "receipt-${it.id}" }) { receipt ->
                            ReceiptCard(receipt, workspace)
                            agreements.singleOrNull { it.id == receipt.loan }?.let { row ->
                                TextButton(onClick = { selectAgreement(row) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("View agreement") }
                            }
                        }
                        if (workspace.collect) item("payments-sales") {
                            OutlinedButton(onClick = { section = Section.SALES; filter = "All"; query = "" }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                                Text("Find agreement to record payment")
                            }
                        }
                    }
                    Section.MORE -> {
                        item("more-navigation") {
                            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup(),
                                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                                moreSections.forEach { destination ->
                                    FilterChip(selected = destination == moreSection,
                                        onClick = { moreSection = destination }, label = { Text(destination.title) },
                                        modifier = Modifier.heightIn(min = 48.dp))
                                }
                            }
                        }
                        when (moreSection) {
                            MoreSection.REPORTS -> {
                                item("reports-title") { WorkspaceHeading("Reports · loaded records") }
                                item("reports") { MetricRail(metrics(workspace, canSeeAgreements, canSeeStock, canSeeCustomers, canSeePayments, tokens), tokens) }
                                item("reports-note") { WorkspaceNotice("Reports summarize only the authorized records loaded into this workspace; totals are not full-business figures unless all records have loaded.", tokens) }
                                if (retail && canSeeAgreements) item("ledger-export") {
                                    AdminLedgerExportButton(workspace, enabled = !state.busy)
                                }
                            }
                            MoreSection.DISPUTES -> {
                                if (retail && canSeeAgreements) item("disputes-panel") {
                                    AdminDisputesPanel(workspace, owner, state.busy, state.error,
                                        { agreement, reason ->
                                            if (owner && !state.busy && workspace.agreements.any { it.id == agreement.id }) onOpenDispute(agreement, reason)
                                        },
                                        { dispute, reason ->
                                            if (owner && !state.busy) onResolveDispute(dispute, reason)
                                        })
                                }
                            }
                            MoreSection.STAFF -> {
                                if (owner) item("staff-panel") {
                                    WorkspaceHeading("Staff access")
                                    AdminStaffAccessPanel(state.staff, state.busy, state.error, onLoadStaff,
                                        { email, role -> if (owner && !state.busy) onUpdateStaff(email, role) })
                                }
                            }
                            MoreSection.SETTINGS -> item("account") {
                                AccountActions(shop, appearance, onAppearanceChange, onChangeShop, onSignOut)
                            }
                        }
                    }
                }
                if (shop.branch != null && (section == Section.SALES || section == Section.STOCK || section == Section.OVERVIEW)) {
                    item("page") {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            TextButton(enabled = workspace.page > 0 && !state.busy, onClick = { onPage(workspace.page - 1) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Previous") }
                            Text("Page ${workspace.page + 1}")
                            TextButton(enabled = workspace.hasMore && !state.busy, onClick = { onPage(workspace.page + 1) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Next") }
                        }
                    }
                    item("page-scope") { Text("Search and filters apply to the loaded page.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }
    }
    // Action sheets always resolve the exact current authorized record, never a similarly named one.
    if (payment != null && workspace?.collect == true) {
        RecordPaymentSheet(customerName = payment.name, suggestedAmountPaise = payment.schedule.firstOrNull { it.remaining > 0L }?.remaining ?: payment.balance,
            balancePaise = payment.balance, allowExternalMethods = workspace.shop.branch == null && workspace.collect, busy = state.busy, error = state.error, receipt = state.receipt,
            onDismiss = { paymentId = null; onPaymentDismiss() },
            onSubmit = { amount, mode, reference ->
                if (!state.busy && !payment.onHold && !payment.closed && amount in 1L..payment.balance) onRecordPayment(payment, amount, mode, reference)
            })
    }
    if (cashPayment != null && retail && payment == null) {
        RecordPaymentSheet(customerName = cashPayment.customerName, suggestedAmountPaise = cashPayment.balance,
            balancePaise = cashPayment.balance, allowExternalMethods = true, busy = state.busy, error = state.error,
            receipt = state.receipt, paymentTitle = "Record sale payment",
            onDismiss = { cashPaymentId = null; onPaymentDismiss() },
            onSubmit = { amount, mode, reference ->
                if (!state.busy && canPostRetailPayment(shop, cashPayment, amount, mode, reference))
                    onRetailPayment(cashPayment, amount, mode, reference)
            })
    }
    if (reverseReceipt != null && reverseSale != null && owner && workspace != null) {
        RetailReversalDialog(sale = reverseSale, receipt = reverseReceipt, busy = state.busy, error = state.error,
            confirmed = state.receipt, eligible = canReverseRetailPayment(shop, reverseSale, reverseReceipt, workspace.retailReceipts),
            onDismiss = { reverseReceiptId = null; onPaymentDismiss() },
            onConfirm = { ref, reason -> onRetailReverse(reverseSale, reverseReceipt, ref, reason) })
    }
    if (release != null && owner && release.balance == 0L && !release.closed && !release.onHold) {
        ReleaseRequestSheet(customerName = release.name, deviceModel = release.model, busy = state.busy, error = state.error,
            onDismiss = { releaseId = null },
            onConfirm = { reason -> if (!state.busy && reason.isNotBlank() && state.release?.takeIf { it.first == release.id }?.second?.eligible == true) {
                submittedRelease = true; onRequestRelease(release, reason)
            } })
        LaunchedEffect(state.busy, state.release, state.error) {
            if (submittedRelease && !state.busy && state.error == null && state.release?.first == release.id) { releaseId = null; submittedRelease = false }
        }
    }
    if (customerForm && owner) CustomerEntryDialog(state.busy, state.error, { customerForm = false }, onCreateCustomer)
    if (archivedCustomer != null && owner) CustomerArchiveDialog(archivedCustomer, state.busy, state.error, { archiveId = null }, onArchiveCustomer)
    if (inventoryForm && canRegisterInventory) AdminInventoryRegistrationSheet(branches = shop.branches,
        busy = state.busy, error = state.error, onDismiss = { inventoryForm = false }, onSubmit = onRegisterInventory)
    LaunchedEffect(state.notice, state.created) {
        val message = (state.notice ?: state.created)?.trimEnd('.')
        if (message == "Customer created") customerForm = false
        if (message == "Customer archived" || message == "Customer restored") archiveId = null
        if (message == "Inventory device registered") inventoryForm = false
    }
}

private fun metrics(workspace: Workspace, agreements: Boolean, stock: Boolean, customers: Boolean, payments: Boolean, tokens: AdminSemanticColors): List<Metric> = buildList {
    if (agreements) {
        add(Metric("Agreements", workspace.agreements.size.toString(), tokens.brandAccent))
        add(Metric("Outstanding", money(workspace.agreements.filterNot { it.closed }.sumOf { it.balance }), tokens.brandAccent))
        add(Metric("Overdue", workspace.agreements.count { !it.closed && !it.onHold && it.dpd > 0 }.toString(), tokens.danger))
        add(Metric("Disputes", workspace.agreements.count { !it.closed && it.onHold }.toString(), tokens.warning))
    }
    if (stock) add(Metric("Available stock", workspace.devices.count { !it.sold && !it.archived }.toString(), tokens.success))
    if (customers) add(Metric("Active customers", workspace.customers.count { !it.archived }.toString(), tokens.dealerTeal))
    if (payments && workspace.shop.branch == null) add(Metric("Recorded payments", money(workspace.receipts.sumOf { it.amount }), tokens.success))
}
@Composable
private fun MetricRail(metrics: List<Metric>, tokens: AdminSemanticColors) {
    if (metrics.isEmpty()) return
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
        metrics.forEach { metric ->
            Surface(shape = RoundedCornerShape(AdminRadius.lg), color = Color.Transparent,
                border = BorderStroke(1.dp, tokens.border), modifier = Modifier.widthIn(min = 134.dp, max = 220.dp)) {
                Column(Modifier.background(Brush.verticalGradient(listOf(metric.tint.copy(alpha = 0.09f), MaterialTheme.colorScheme.surface)))
                    .padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                    Text(metric.label, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
                    Text(metric.value, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}
@Composable
private fun WorkspaceCard(content: @Composable ColumnScope.() -> Unit) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(AdminRadius.lg), color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, adminTokens().border)) {
        Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm), content = content)
    }
}
@Composable
private fun WorkspaceNotice(message: String, tokens: AdminSemanticColors, error: Boolean = false) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(AdminRadius.md),
        color = if (error) tokens.dangerSoft else tokens.subtleSurface) {
        Text(message, Modifier.padding(AdminSpacing.md), style = MaterialTheme.typography.bodyMedium,
            color = if (error) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
@Composable
private fun WorkspaceHeading(title: String) =
    Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
@Composable
private fun DetailLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md), verticalAlignment = Alignment.Top) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value.ifBlank { "Not supplied" }, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.End)
    }
}
@Composable
private fun Avatar(initial: String, tokens: AdminSemanticColors, icon: AdminIconKind? = null) {
    Box(Modifier.size(46.dp).clip(CircleShape).background(tokens.brandSoft), contentAlignment = Alignment.Center) {
        if (icon != null) AdminIcon(icon, MaterialTheme.colorScheme.primary, 22.dp)
        else Text(initial.take(2).uppercase().ifBlank { "?" }, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
    }
}
@Composable
private fun StatusBadge(status: AdminAgreementStatus, tokens: AdminSemanticColors) {
    val background = when (status) {
        AdminAgreementStatus.OVERDUE -> tokens.dangerSoft
        AdminAgreementStatus.DISPUTED, AdminAgreementStatus.DUE_SOON -> tokens.warningSoft
        AdminAgreementStatus.RELEASED, AdminAgreementStatus.ACTIVE -> tokens.successSoft
        else -> tokens.subtleSurface
    }
    Surface(shape = RoundedCornerShape(AdminRadius.pill), color = background) {
        Text(status.label, Modifier.padding(horizontal = AdminSpacing.sm, vertical = AdminSpacing.xs),
            style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
    }
}
@Composable
private fun AgreementCard(row: Agreement, workspace: Workspace, tokens: AdminSemanticColors, onClick: () -> Unit) {
    Surface(Modifier.fillMaxWidth().clip(RoundedCornerShape(AdminRadius.lg)).clickable(role = Role.Button, onClick = onClick),
        shape = RoundedCornerShape(AdminRadius.lg), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, tokens.border)) {
        Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md), verticalAlignment = Alignment.CenterVertically) {
                Avatar(row.name, tokens)
                Column(Modifier.weight(1f)) {
                    Text(row.name.ifBlank { "Customer name not supplied" }, style = MaterialTheme.typography.titleMedium)
                    Text(row.model.ifBlank { "Device not supplied" }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val customer = workspace.customers.singleOrNull { it.id == row.customer }
                    if (customer != null && customer.phoneTail.isNotBlank()) Text("Phone ${maskTail(customer.phoneTail)}", style = MaterialTheme.typography.labelSmall)
                }
            }
            StatusBadge(row.adminStatus(workspace.today), tokens)
            HorizontalDivider(color = tokens.border)
            val due = row.schedule.firstOrNull { it.remaining > 0L }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
                Column(Modifier.weight(1f)) {
                    Text("Remaining balance", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(money(row.balance), style = MaterialTheme.typography.titleMedium)
                }
                Column(Modifier.weight(1f)) {
                    Text("Next EMI", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(due?.let { money(it.remaining) } ?: "Not supplied", style = MaterialTheme.typography.titleMedium)
                    if (due != null) Text(due.date.toString(), style = MaterialTheme.typography.labelSmall)
                }
            }
            Text("View details", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        }
    }
}
@Composable
private fun CustomerCard(customer: Customer, agreements: List<Agreement>, tokens: AdminSemanticColors, onClick: (() -> Unit)?) {
    val modifier = if (onClick == null) Modifier.fillMaxWidth() else Modifier.fillMaxWidth()
        .clip(RoundedCornerShape(AdminRadius.lg)).clickable(role = Role.Button, onClick = onClick)
    Surface(modifier, shape = RoundedCornerShape(AdminRadius.lg), color = Color.Transparent, border = BorderStroke(1.dp, tokens.border)) {
        Column(Modifier.background(Brush.verticalGradient(listOf(tokens.brandSoft, MaterialTheme.colorScheme.surface))).padding(AdminSpacing.md),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md), verticalAlignment = Alignment.CenterVertically) {
                Avatar(customer.name, tokens)
                Column(Modifier.weight(1f)) {
                    Text(customer.name.ifBlank { "Customer name not supplied" }, style = MaterialTheme.typography.titleMedium)
                    Text("Phone ${maskTail(customer.phoneTail)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(if (customer.archived) "Archived" else "Active", style = MaterialTheme.typography.labelSmall)
                }
            }
            val active = agreements.filterNot { it.closed }
            val due = active.flatMap { it.schedule }.filter { it.remaining > 0 }.minByOrNull { it.date }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
                Column(Modifier.weight(1f)) {
                    Text("Balance · loaded agreements", style = MaterialTheme.typography.labelMedium)
                    Text(money(active.sumOf { it.balance }), style = MaterialTheme.typography.titleMedium)
                }
                Column(Modifier.weight(1f)) {
                    Text("Upcoming EMI", style = MaterialTheme.typography.labelMedium)
                    Text(due?.let { money(it.remaining) } ?: "Not supplied", style = MaterialTheme.typography.titleMedium)
                    if (due != null) Text(due.date.toString(), style = MaterialTheme.typography.labelSmall)
                }
            }
            if (onClick != null) Text("View customer", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        }
    }
}
@Composable
private fun AgreementHero(row: Agreement, workspace: Workspace, tokens: AdminSemanticColors) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(AdminRadius.xl), color = Color.Transparent) {
        Column(Modifier.background(Brush.linearGradient(listOf(tokens.commandHeader, tokens.commandHeader.copy(alpha = 0.86f)))).padding(AdminSpacing.xl),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Text(row.name, color = tokens.onCommandHeader, style = MaterialTheme.typography.titleLarge)
            Text(row.model, color = tokens.commandMuted, style = MaterialTheme.typography.bodyMedium)
            Text("Remaining balance", color = tokens.commandMuted, style = MaterialTheme.typography.labelLarge)
            Text(money(row.balance), color = tokens.onCommandHeader, style = MaterialTheme.typography.headlineLarge)
            Text(row.adminStatus(workspace.today).label, color = tokens.onCommandHeader, style = MaterialTheme.typography.bodyMedium)
            if (row.schedule.isNotEmpty()) {
                val complete = row.schedule.count { it.remaining == 0L }
                LinearProgressIndicator(progress = { complete.toFloat() / row.schedule.size }, modifier = Modifier.fillMaxWidth(),
                    color = tokens.onCommandHeader, trackColor = tokens.commandMuted.copy(alpha = 0.35f))
                Text("$complete of ${row.schedule.size} installments completed", color = tokens.onCommandHeader, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
@Composable
private fun SearchFilters(query: String, onQuery: (String) -> Unit, filter: String, onFilter: (String) -> Unit, filters: List<String>, hint: String) {
    OutlinedTextField(value = query, onValueChange = onQuery, modifier = Modifier.fillMaxWidth(), singleLine = true,
        label = { Text(hint) }, leadingIcon = { AdminIcon(AdminIconKind.SEARCH, MaterialTheme.colorScheme.onSurfaceVariant) },
        shape = RoundedCornerShape(AdminRadius.md))
    if (filters.size > 1) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
        filters.forEach { value -> FilterChip(selected = filter == value, onClick = { onFilter(value) }, label = { Text(value) },
            modifier = Modifier.heightIn(min = 48.dp)) }
    }
}
@Composable
private fun ReceiptCard(receipt: Receipt, workspace: Workspace) {
    WorkspaceCard {
        Text(money(receipt.amount), style = MaterialTheme.typography.titleLarge)
        workspace.agreements.singleOrNull { it.id == receipt.loan }?.let { Text(it.name, style = MaterialTheme.typography.titleMedium) }
        DetailLine("Recorded date", receipt.date.toString())
        DetailLine("Method", receipt.method.replace('_', ' '))
        DetailLine("Reference", receipt.reference)
        DetailLine("Agreement", receipt.loan)
    }
}
@Composable
private fun DeviceDetails(row: Agreement, workspace: Workspace, state: AdminState, tokens: AdminSemanticColors,
                          retail: Boolean, owner: Boolean, onLoadDevice: () -> Unit, onRelease: () -> Unit) {
    val check = state.checkIn?.takeIf { it.first == row.id }?.second
    val release = state.release?.takeIf { it.first == row.id }?.second
    WorkspaceCard {
        WorkspaceHeading("Device identity")
        DetailLine("Model", row.model)
        DetailLine("Serial tail", maskTail(row.linkedDevice(workspace)?.serialTail.orEmpty()))
        DetailLine("IMEI 1 tail", maskTail(row.linkedDevice(workspace)?.imei1Tail.orEmpty()))
        DetailLine("IMEI 2 tail", maskTail(row.linkedDevice(workspace)?.imei2Tail.orEmpty()))
        DetailLine("Enrollment status", row.enrolled.replace('_', ' '))
        DetailLine("Release status", release?.status ?: row.release.ifBlank { "No confirmation supplied" })
        if (release != null) {
            DetailLine("Server eligibility", if (release.eligible) "Eligible" else "Not eligible")
            DetailLine("Reference", release.reference)
            DetailLine("Confirmed at", release.confirmedAt)
        }
    }
    if (retail) {
        OutlinedButton(onClick = onLoadDevice, enabled = !state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Refresh device status") }
        WorkspaceCard {
            WorkspaceHeading("Last verified check-in")
            if (check == null) Text("No check-in loaded. Refresh to request server records.", style = MaterialTheme.typography.bodyMedium)
            else {
                Text(check.recency(Instant.now()), style = MaterialTheme.typography.titleSmall)
                DetailLine("Recorded at", check.timestamp)
                DetailLine("App version", check.version)
                DetailLine("Battery", check.battery)
                DetailLine("Recorded network", check.network)
                DetailLine("Applied state at check-in", check.applied.replace('_', ' '))
            }
        }
    } else WorkspaceNotice("Device check-ins are not available for this role.", tokens)
    // A zero balance is not proof of release. The server remains the authority.
    if (owner && !row.closed && !row.onHold && row.balance == 0L &&
        !row.release.equals("confirmed", true) && release?.status?.equals("confirmed", true) != true && release?.eligible == true) {
        WorkspaceNotice("An authorized release request requires server confirmation. This does not directly unlock a handset.", tokens)
        OutlinedButton(onClick = onRelease, enabled = !state.busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Request device release") }
    }
}
@Composable
private fun AccountActions(shop: Shop, appearance: AdminAppearance, onAppearanceChange: (AdminAppearance) -> Unit,
                           onChangeShop: () -> Unit, onSignOut: () -> Unit) {
    WorkspaceCard {
        WorkspaceHeading("Settings & account")
        DetailLine("Workspace", shop.name)
        DetailLine("Access scope", shop.scopeLabel())
        Text("Appearance", style = MaterialTheme.typography.titleSmall)
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            AdminAppearance.entries.forEach { option ->
                FilterChip(selected = option == appearance, onClick = { onAppearanceChange(option) },
                    label = { Text(option.name.lowercase().replaceFirstChar { it.uppercaseChar() }) }, modifier = Modifier.heightIn(min = 48.dp))
            }
        }
        OutlinedButton(onClick = onChangeShop, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Switch workspace") }
        OutlinedButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Sign out") }
    }
}
@Composable
private fun CustomerEntryDialog(busy: Boolean, error: String?, onDismiss: () -> Unit, onSubmit: (String, String) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    AlertDialog(onDismissRequest = { if (!busy) onDismiss() }, title = { Text("New customer") }, text = {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            OutlinedTextField(name, { name = it }, label = { Text("Customer name") }, enabled = !busy, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(phone, { phone = it }, label = { Text("Mobile number") }, enabled = !busy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = {
        TextButton(onClick = { customerPhone(phone)?.let { onSubmit(name.trim(), it) } }, enabled = !busy && name.isNotBlank() && customerPhone(phone) != null) { Text("Create") }
    }, dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } })
}
@Composable
private fun CustomerArchiveDialog(customer: Customer, busy: Boolean, error: String?, onDismiss: () -> Unit, onSubmit: (Customer, String) -> Unit) {
    var reason by rememberSaveable { mutableStateOf("") }
    val action = if (customer.archived) "Restore" else "Archive"
    AlertDialog(onDismissRequest = { if (!busy) onDismiss() }, title = { Text("$action customer?") }, text = {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Text(customer.name)
            Text("This request changes the customer's archive status. Existing financial records are not edited here.")
            OutlinedTextField(reason, { reason = it }, label = { Text("Reason (required)") }, enabled = !busy, modifier = Modifier.fillMaxWidth())
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = {
        TextButton(onClick = { onSubmit(customer, reason.trim()) }, enabled = !busy && reason.isNotBlank()) { Text(action) }
    }, dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } })
}
