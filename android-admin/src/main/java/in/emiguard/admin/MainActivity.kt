package `in`.emiguard.admin

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.activity.compose.BackHandler
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class MainActivity : ComponentActivity() {
    private val model: AdminModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            AdminTheme {
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    if (!state.verified || state.selected == null) Entry(state, model)
                    else key(state.selected) { Console(state, model) }
                }
            }
        }
    }
}

@Composable
private fun Entry(state: AdminState, model: AdminModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var factor by remember(state.factors) { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(
            modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                BrandHeader(if (state.verified) "Choose a workspace" else "Staff sign-in")
            }
            if (state.busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            state.error?.let { item { ErrorText(it) } }
            when {
                !state.configured -> item { StatusMessage("This build needs a Supabase connection.", error = true) }
                state.verified -> {
                    items(state.shops) { shop ->
                        Record(shop.name, listOfNotNull(shop.branch, label(shop.role)).joinToString(" · ")) {
                            model.select(shop)
                        }
                    }
                    if (state.shops.isEmpty() && !state.busy) item {
                        StatusMessage("No active staff workspaces are available.")
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(model::shops, enabled = !state.busy) { Text("Reload workspaces") }
                            TextButton(model::logout, enabled = !state.busy) { Text("Sign out") }
                        }
                    }
                }
                state.factors.isNotEmpty() -> item {
                    OutlinedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Authenticator verification", style = MaterialTheme.typography.titleLarge)
                            state.factors.forEachIndexed { index, _ ->
                                FilterChip(index == factor, { factor = index }, { Text("Authenticator ${index + 1}") })
                            }
                            OutlinedTextField(code, { code = it.filter(Char::isDigit).take(6) },
                                modifier = Modifier.fillMaxWidth(), label = { Text("Six-digit code") },
                                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
                            Button({
                                model.verify(state.factors[factor], code)
                                code = ""
                            }, modifier = Modifier.fillMaxWidth(),
                                enabled = !state.busy && code.matches(Regex("[0-9]{6}"))) { Text("Verify") }
                            TextButton(model::logout, enabled = !state.busy) { Text("Use another account") }
                        }
                    }
                }
                else -> item {
                    OutlinedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            OutlinedTextField(email, { email = it }, modifier = Modifier.fillMaxWidth(),
                                label = { Text("Staff email") }, leadingIcon = { Icon(Icons.Default.Email, null) },
                                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                            OutlinedTextField(password, { password = it }, modifier = Modifier.fillMaxWidth(),
                                label = { Text("Password") }, leadingIcon = { Icon(Icons.Default.Lock, null) },
                                singleLine = true, visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                            Button({
                                model.signIn(email, password)
                                password = ""
                            }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                                enabled = !state.busy && email.isNotBlank() && password.isNotEmpty()) { Text("Sign in") }
                            Text("Use the management website for password recovery and authenticator setup.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (state.error != null) {
                                TextButton(model::restore, enabled = !state.busy) { Text("Retry saved session") }
                            }
                        }
                    }
                }
            }
            if (BuildConfig.BUILD_TYPE != "release") item {
                Text("${BuildConfig.DISTRIBUTION} build", style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

private enum class Tab(val title: String) {
    HOME("Home"), AGREEMENTS("Agreements"), COLLECTIONS("Collections"), DEVICES("Devices"), MORE("More"),
}

@Composable
private fun DestinationIcon(tab: Tab) {
    when (tab) {
        Tab.HOME -> Icon(Icons.Default.Home, contentDescription = null)
        Tab.AGREEMENTS -> Icon(Icons.AutoMirrored.Filled.List, contentDescription = null)
        Tab.COLLECTIONS -> Icon(painterResource(R.drawable.ic_collections), contentDescription = null)
        Tab.DEVICES -> Icon(painterResource(R.drawable.ic_device), contentDescription = null)
        Tab.MORE -> Icon(Icons.Default.MoreVert, contentDescription = null)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun Console(state: AdminState, model: AdminModel) {
    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    var section by rememberSaveable { mutableStateOf("") }
    var selectedId by rememberSaveable { mutableStateOf("") }
    var query by rememberSaveable { mutableStateOf("") }
    var status by rememberSaveable { mutableStateOf("All") }
    var branch by rememberSaveable { mutableStateOf("") }
    var payment by rememberSaveable { mutableStateOf(false) }
    var releaseReview by rememberSaveable { mutableStateOf(false) }
    var sale by remember { mutableStateOf(false) }
    var customerDialog by remember { mutableStateOf(false) }
    var archive by remember { mutableStateOf<Customer?>(null) }
    val workspace = state.workspace
    val active = workspace?.agreements?.firstOrNull { it.id == selectedId }
    val shop = checkNotNull(state.selected)
    val search = query.trim()
    fun navigate(target: Tab) {
        tab = target
        section = ""
        selectedId = ""
        query = ""
        status = "All"
    }

    if (sale && workspace != null) {
        SaleForm(workspace, state, model) { sale = false; model.clearQuote() }
        return
    }
    if (customerDialog && state.created == null) {
        CustomerDialog(archive, state, model) { customerDialog = false; archive = null }
    }
    state.created?.let { result ->
        AlertDialog(onDismissRequest = { customerDialog = false; archive = null; model.clearQuote() },
            title = { Text(result) },
            confirmButton = { TextButton({ customerDialog = false; archive = null; model.clearQuote() }) { Text("Done") } })
    }

    BackHandler(selectedId.isNotEmpty() || section.isNotEmpty() || tab != Tab.HOME) {
        when {
            selectedId.isNotEmpty() -> selectedId = ""
            section.isNotEmpty() -> section = ""
            else -> navigate(Tab.HOME)
        }
    }

    if (payment && active != null && workspace.collect && state.receipt == null) {
        CashDialog(active, state.busy, state.error, { payment = false }, model::cash)
    }
    if (releaseReview && active != null) {
        ReleaseDialog(active, state.busy, { releaseReview = false }) { reason ->
            releaseReview = false
            model.release(active, reason)
        }
    }
    state.receipt?.let { receipt ->
        AlertDialog(onDismissRequest = { payment = false; model.clearReceipt() },
            title = { Text("Cash payment recorded") }, text = { Text("Ledger entry $receipt") },
            confirmButton = { TextButton({ payment = false; model.clearReceipt() }) { Text("Done") } })
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 720.dp
        Row(Modifier.fillMaxSize()) {
            if (wide) NavigationRail(header = { BrandMark(Modifier.size(56.dp)) }) {
                Tab.entries.forEach { destination ->
                    NavigationRailItem(tab == destination, { navigate(destination) },
                        icon = { DestinationIcon(destination) }, label = { Text(destination.title) })
                }
            }
            Scaffold(
                topBar = {
                    TopAppBar(title = {
                        Column {
                            Text(if (active != null) "Agreement" else section.ifEmpty { tab.title },
                                style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(listOfNotNull(shop.name, shop.branch).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }, navigationIcon = {
                        if (active != null || section.isNotEmpty()) {
                            IconButton(onClick = { if (active != null) selectedId = "" else section = "" }) {
                                Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back")
                            }
                        } else BrandMark(Modifier.size(44.dp))
                    }, actions = {
                        IconButton({ model.refresh() }, enabled = !state.busy) { Icon(Icons.Default.Refresh, "Refresh") }
                    })
                },
                bottomBar = {
                    if (!wide) NavigationBar {
                        Tab.entries.forEach { destination ->
                            NavigationBarItem(tab == destination, { navigate(destination) },
                                icon = { DestinationIcon(destination) },
                                label = { Text(destination.title, style = MaterialTheme.typography.labelSmall, maxLines = 1) })
                        }
                    }
                },
            ) { padding ->
                PullToRefreshBox(
                    isRefreshing = state.busy,
                    onRefresh = { model.refresh() },
                    modifier = Modifier.padding(padding).fillMaxSize(),
                ) {
                    LazyColumn(
                        modifier = Modifier.align(Alignment.TopCenter).widthIn(max = 960.dp).fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        state.error?.let { item { ErrorText(it) } }
                        state.updated?.let { time ->
                            item {
                                val local = DateTimeFormatter.ofPattern("d MMM, HH:mm").withZone(ZoneId.systemDefault()).format(time)
                                Text("Synced $local", style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        if (workspace == null) {
                            item { if (!state.busy) TextButton(model::shops) { Text("Back to workspaces") } }
                        } else if (active != null) {
                            agreementDetails(active, workspace, !state.busy) { payment = true }
                            if (shop.branch == null && workspace.canSeeAgreements) {
                                item { OutlinedButton({ model.release(active) }, enabled = !state.busy) { Text("Check verified release status") } }
                                state.release?.takeIf { it.first == active.id }?.second?.let { release ->
                                    item {
                                        val status = when (release.status) {
                                            "confirmed" -> "Release confirmed by device"
                                            "queued", "requested" -> "Awaiting device connection"
                                            "delivered" -> "Awaiting device confirmation"
                                            "failed" -> "Release failed"
                                            else -> "Release unconfirmed"
                                        }
                                        Record(status, listOf(release.reference, release.confirmedAt).filter(String::isNotBlank).joinToString(" · "))
                                        if (release.eligible) Button({ releaseReview = true }, enabled = !state.busy) {
                                            Text("Review permanent release")
                                        }
                                    }
                                }
                                item { OutlinedButton({ model.events(active) }, enabled = !state.busy) { Text("Refresh check-in and command history") } }
                                state.checkIn?.takeIf { it.first == active.id }?.second?.let { check ->
                                    item {
                                        Record("Check-in at refresh", check.recency(java.time.Instant.now()))
                                        if (check.timestamp.isNotEmpty()) {
                                            Record("Last report", listOf(check.timestamp, check.version,
                                                check.battery, check.network, check.applied).filter(String::isNotBlank).joinToString(" · "))
                                        }
                                        Text("Permissions are visible only on the customer phone. A missing check-in cannot confirm removal or reset.")
                                    }
                                }
                                val events = state.events?.takeIf { it.first == active.id }?.second
                                if (events?.isEmpty() == true) item { Text("No device commands were returned.") }
                                items(events.orEmpty(), key = DeviceEvent::id) { event ->
                                    Record(label(event.kind.lowercase()) + " · " + label(event.status.lowercase()),
                                        listOf(event.queued, event.acknowledgement).filter(String::isNotBlank).joinToString(" · "))
                                }
                            }
                        } else {
                            val branches = workspace.agreements.map { it.branch }.plus(workspace.devices.map { it.branch })
                                .filter(String::isNotBlank).distinct().sorted()
                            val agreements = workspace.agreements.filter { branch.isEmpty() || it.branch == branch }
                            val branchFilter = workspace.shop.branch == null && branches.size > 1 &&
                                (tab != Tab.MORE || section == "Inventory" || section == "Task centre")
                            if (branchFilter) item {
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilterChip(branch.isEmpty(), { branch = "" }, { Text("All branches") })
                                    branches.forEach { location ->
                                        FilterChip(branch == location, { branch = location }, { Text(location) })
                                    }
                                }
                            }
                            when (tab) {
                                Tab.HOME -> overview(workspace, agreements, branch, { navigate(Tab.COLLECTIONS) },
                                    { navigate(Tab.MORE); section = "Task centre" })
                                Tab.AGREEMENTS, Tab.COLLECTIONS -> {
                                    val filters = if (tab == Tab.AGREEMENTS) {
                                        listOf("All", "Active", "Overdue", "Settled", "On hold", "Closed")
                                    } else listOf("All", "Due today", "Due tomorrow", "Next 7 days", "Next 30 days",
                                        "Overdue", "Partially paid", "On hold", "Settled").filter {
                                        workspace.today != null || it in listOf("All", "Overdue", "On hold", "Settled")
                                    }
                                    if (workspace.canSeeAgreements) {
                                        if (tab == Tab.AGREEMENTS && shop.role == "owner" && shop.branch == null && shop.inventoryEnabled) {
                                            item { Button({ model.clearQuote(); sale = true }, enabled = !state.busy) { Text("New agreement") } }
                                        }
                                        item { Search(query, { query = it }, "Search agreements") }
                                        item {
                                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                filters.forEach { filter ->
                                                    FilterChip(status == filter, { status = filter }, { Text(filter) })
                                                }
                                            }
                                        }
                                        val rows = agreements.filter { it.matches(search) && it.matches(status, workspace) }
                                            .let { if (tab == Tab.COLLECTIONS) it.sortedByDescending(Agreement::dpd) else it }
                                        agreementList(rows) { selectedId = it.id }
                                    } else item { Text("Agreement access is unavailable for this role.") }
                                }
                                Tab.DEVICES -> {
                                    item { Search(query, { query = it }, "Search devices") }
                                    val rows = workspace.devices.filter {
                                        (branch.isEmpty() || it.branch == branch) && !it.archived &&
                                            listOf(it.model, it.serialTail, it.branch).any { field -> field.contains(search, true) }
                                    }
                                    if (rows.isEmpty()) item { Text("No matching device records.") }
                                    items(rows, key = { it.id }) {
                                        Record(it.model, listOf(it.branch, it.serialTail.takeIf(String::isNotBlank)?.let { tail -> "•••• $tail" })
                                            .filterNotNull().joinToString(" · "))
                                    }
                                }
                                Tab.MORE -> when (section) {
                                    "Customers" -> {
                                        if (shop.role == "owner") item {
                                            Button({ model.clearQuote(); archive = null; customerDialog = true }, enabled = !state.busy) { Text("New customer") }
                                        }
                                        item { Search(query, { query = it }, "Search customers") }
                                        val rows = workspace.customers.filter {
                                            it.name.contains(search, true) || it.phoneTail.contains(search)
                                        }
                                        if (rows.isEmpty()) item { Text("No matching customer records.") }
                                        items(rows, key = { it.id }) { customer ->
                                            Record(customer.name, listOfNotNull(
                                                customer.phoneTail.takeIf(String::isNotBlank)?.let { "•••• $it" },
                                                if (customer.archived) "Archived" else null,
                                                "${workspace.agreements.count { it.customer == customer.id }} agreements"
                                            ).joinToString(" · "))
                                            if (shop.role == "owner" && (customer.archived || workspace.agreements.none { it.customer == customer.id })) {
                                                TextButton({ model.clearQuote(); archive = customer; customerDialog = true }, enabled = !state.busy) {
                                                    Text(if (customer.archived) "Restore" else "Archive")
                                                }
                                            }
                                        }
                                    }
                                    "Inventory" -> {
                                        item { Search(query, { query = it }, "Search inventory") }
                                        val rows = workspace.devices.filter {
                                            (branch.isEmpty() || it.branch == branch) && !it.archived && it.model.contains(search, true)
                                        }
                                        items(rows, key = { it.id }) {
                                            Record(it.model, "${it.branch} · ${if (it.sold) "Assigned" else "Available"}")
                                        }
                                        if (rows.isEmpty()) item { Text("No matching inventory records.") }
                                    }
                                    "Task centre" -> {
                                        val tasks = agreements.filter {
                                            !it.closed && (it.dpd > 0 || it.onHold || it.release in setOf("requested", "pending", "processing", "failed")
                                                || it.enrolled in setOf("pending_scan", "qr_generated", "failed_or_skipped_with_reason"))
                                        }
                                        agreementList(tasks) { selectedId = it.id }
                                    }
                                    "Staff" -> {
                                        item { OutlinedButton(model::staff, enabled = !state.busy) { Text("Load staff directory") } }
                                        items(state.staff.orEmpty()) { member -> Record(member.email, label(member.role)) }
                                    }
                                    "Branches" -> {
                                        items(shop.branches) { location -> Record(location, "") }
                                        if (shop.branches.isEmpty()) item { Text("No branches were returned.") }
                                    }
                                    "Reports" -> report(workspace)
                                    "System health" -> item {
                                        Record("Backend", if (state.error == null) "Workspace reachable" else state.error)
                                        Record("Application", "${BuildConfig.VERSION_NAME} · ${BuildConfig.DISTRIBUTION}")
                                        Record("Authentication", "Staff session verified with an authenticator")
                                    }
                                    else -> {
                                        val sections = buildList {
                                            if (workspace.shop.branch == null && workspace.canSeeAgreements) add("Customers")
                                            if (workspace.canSeeInventory && workspace.shop.inventoryEnabled) add("Inventory")
                                            if (workspace.today != null && workspace.canSeeAgreements) add("Reports")
                                            if (workspace.canSeeAgreements) add("Task centre")
                                            if (shop.role == "owner" && shop.branch == null) add("Staff")
                                            if (shop.branch == null) add("Branches")
                                            add("System health")
                                        }
                                        items(sections) { entry -> Record(entry, "") { section = entry; query = "" } }
                                        item {
                                            TextButton(model::shops, enabled = !state.busy) { Text("Switch workspace") }
                                            TextButton(model::logout, enabled = !state.busy) { Text("Sign out") }
                                        }
                                    }
                                }
                            }
                            if (workspace.shop.branch != null && (workspace.page > 0 || workspace.hasMore)) item {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton({ model.refresh(workspace.page - 1) }, enabled = !state.busy && workspace.page > 0) { Text("Previous") }
                                    TextButton({ model.refresh(workspace.page + 1) }, enabled = !state.busy && workspace.hasMore) { Text("Next page") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun LazyListScope.overview(workspace: Workspace, agreements: List<Agreement>, branch: String,
                                   collections: () -> Unit, tasks: () -> Unit) {
    val active = agreements.filterNot(Agreement::closed)
    if (!workspace.canSeeAgreements) {
        item { StatusMessage("Select Devices to see inventory available to your role.") }
        return
    }
    val today = workspace.today
    val ids = agreements.map(Agreement::id).toSet()
    val receipts = workspace.receipts.filter { branch.isEmpty() || it.loan in ids }
    item {
        BalanceCard("Outstanding balance", money(active.sumOf(Agreement::balance)),
            if (workspace.shop.branch != null) "Branch page ${workspace.page + 1}"
            else if (today != null) "${money(receipts.filter { it.date == today }.sumOf(Receipt::amount))} net today"
            else null)
    }
    item { PortfolioMetrics(active, collections) }
    if (today != null && receipts.isNotEmpty()) {
        item { CollectionsChart(today, receipts) }
    }
    item { Record("Task centre", "Overdue accounts, disputes, enrollment and release", tasks) }
    if (today != null) {
        item { Text("Portfolio totals", style = MaterialTheme.typography.titleMedium) }
        item { Record("Total financed", money(agreements.sumOf { it.financed ?: 0 })) }
        item { Record("Total net collections", money(receipts.sumOf(Receipt::amount))) }
        item { Record("Monthly net collections", money(receipts.filter {
            it.date.year == today.year && it.date.month == today.month
        }.sumOf(Receipt::amount))) }
        if (branch.isEmpty()) item { Record("Customers", workspace.customers.count { !it.archived }.toString()) }
    }
}

private fun LazyListScope.report(workspace: Workspace) {
    item { Text("Daily net collections", style = MaterialTheme.typography.titleLarge) }
    val days = workspace.receipts.groupBy(Receipt::date).toSortedMap(reverseOrder())
    if (days.isEmpty()) item { Text("No payment entries are available.") }
    items(days.entries.toList()) { (date, receipts) ->
        Record(date.toString(), "${money(receipts.sumOf(Receipt::amount))} · ${receipts.size} ledger entries")
    }
}

private fun Agreement.matches(search: String) =
    listOf(id, name, model, branch).any { it.contains(search, ignoreCase = true) }

private fun Agreement.matches(filter: String, workspace: Workspace): Boolean {
    val today = workspace.today
    fun within(days: Long) = today != null && schedule.any {
        it.remaining > 0 && it.date > today && it.date <= today.plusDays(days)
    }
    return when (filter) {
        "Active" -> !closed && balance > 0
        "Overdue" -> !closed && dpd > 0
        "Settled" -> !closed && balance == 0L
        "On hold" -> onHold
        "Closed" -> closed
        "Due today" -> !closed && schedule.any { it.remaining > 0 && it.date == today }
        "Due tomorrow" -> !closed && schedule.any { it.remaining > 0 && it.date == today?.plusDays(1) }
        "Next 7 days" -> !closed && within(7)
        "Next 30 days" -> !closed && within(30)
        "Partially paid" -> !closed && balance > 0 && (paid ?: 0) > 0
        else -> true
    }
}

private fun LazyListScope.agreementList(agreements: List<Agreement>, open: (Agreement) -> Unit) {
    if (agreements.isEmpty()) item { Text("No matching agreements.") }
    items(agreements, key = Agreement::id) {
        val status = when {
            it.closed -> "Closed"
            it.onHold -> "On hold"
            it.dpd > 0 -> "${it.dpd} days past due"
            it.balance == 0L -> "Settled"
            else -> "Active"
        }
        Record(it.name, "${it.model} · ${money(it.balance)} · $status") { open(it) }
    }
}

private fun LazyListScope.agreementDetails(agreement: Agreement, workspace: Workspace, ready: Boolean, collect: () -> Unit) {
    item {
        Text(agreement.name, style = MaterialTheme.typography.headlineSmall)
        Text(agreement.model)
        Text(agreement.id, style = MaterialTheme.typography.bodySmall)
    }
    item {
        BalanceCard("Outstanding balance", money(agreement.balance),
            agreement.paid?.let { "${money(it)} in net payments" })
    }
    item { Record("Payment guidance", agreement.paymentGuidance(workspace.today)) }
    item { Text("Commercial restrictions disabled. Customers control local alerts and one-time sharing in Support.") }
    if (agreement.onHold) item { Text("This agreement has an unresolved dispute.") }
    if (agreement.closed) item { Text("Closed agreement") }
    if (agreement.enrolled.isNotEmpty()) item { Record("Enrollment", label(agreement.enrolled)) }
    if (agreement.release.isNotEmpty()) item { Record("Release", label(agreement.release)) }
    if (workspace.collect && !agreement.closed && !agreement.onHold && agreement.balance > 0) {
        item { Button(collect, enabled = ready) { Text("Collect cash payment") } }
    }
    if (agreement.schedule.isNotEmpty()) item { Text("Repayment schedule", style = MaterialTheme.typography.titleLarge) }
    items(agreement.schedule) {
        Record(it.date.toString(), "${money(it.amount)} scheduled · ${money(it.remaining)} remaining")
    }
    val receipts = workspace.receipts.filter { it.loan == agreement.id }
    if (receipts.isNotEmpty()) item { Text("Payment history", style = MaterialTheme.typography.titleLarge) }
    items(receipts, key = Receipt::id) {
        Record(money(it.amount), "${it.date} · ${label(it.method)} · ${it.reference}")
    }
}

@Composable
private fun CashDialog(agreement: Agreement, busy: Boolean, error: String?, close: () -> Unit,
                       post: (Agreement, Long, String) -> Unit) {
    var amount by rememberSaveable { mutableStateOf("") }
    var reference by rememberSaveable { mutableStateOf("") }
    var attempted by rememberSaveable { mutableStateOf(false) }
    val paise = cashPaise(amount)
    AlertDialog(
        onDismissRequest = { if (!busy) close() },
        title = { Text("Record cash received") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${agreement.name} · ${money(agreement.balance)} outstanding")
                Text("Use the receipt or transaction reference for this cash payment.")
                OutlinedTextField(amount, { amount = it }, label = { Text("Amount in INR") },
                    enabled = !busy && !attempted, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                OutlinedTextField(reference, { reference = it.take(120) },
                    enabled = !busy && !attempted, label = { Text("Payment reference") }, singleLine = true)
                if (attempted && error != null) ErrorText(error)
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            Button({
                attempted = true
                post(agreement, checkNotNull(paise), reference.trim())
            }, enabled = !busy && paise != null && paise <= agreement.balance && reference.isNotBlank()) {
                Text(if (attempted) "Retry same payment" else "Confirm cash payment")
            }
        },
        dismissButton = { TextButton(close, enabled = !busy) { Text("Close") } },
    )
}

@Composable
private fun Record(title: String, detail: String, open: (() -> Unit)? = null) {
    val content: @Composable () -> Unit = {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                if (detail.isNotBlank()) Text(detail, style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (open != null) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null,
                tint = MaterialTheme.colorScheme.primary)
        }
    }
    if (open == null) OutlinedCard(Modifier.fillMaxWidth(), content = { content() })
    else OutlinedCard(onClick = open, modifier = Modifier.fillMaxWidth(), content = { content() })
}

@Composable
private fun Search(value: String, edit: (String) -> Unit, label: String) {
    OutlinedTextField(value, edit, modifier = Modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true,
        leadingIcon = { Icon(Icons.Default.Search, null) },
        trailingIcon = { if (value.isNotEmpty()) TextButton({ edit("") }) { Text("Clear") } })
}

@Composable
private fun ErrorText(text: String) { StatusMessage(text, error = true) }

private fun label(value: String) = value.replace('_', ' ').replaceFirstChar { it.uppercase() }


