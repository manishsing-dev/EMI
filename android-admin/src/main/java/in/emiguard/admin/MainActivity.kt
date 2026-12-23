package `in`.emiguard.admin

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            val colors = if (isSystemInDarkTheme()) darkColorScheme(
                primary = Color(0xFFEBC479), background = Color(0xFF141414), surface = Color(0xFF1D1D1D)
            ) else lightColorScheme(
                primary = Color(0xFF775412), background = Color(0xFFFAF8F4), surface = Color(0xFFFFFCF8)
            )
            MaterialTheme(colorScheme = colors) {
                Surface(Modifier.fillMaxSize()) {
                    if (!state.verified || state.selected == null) Entry(state, model)
                    else key(state.selected) { Console(state, model) }
                }
            }
        }
    }
}

@Composable
private fun Entry(state: AdminState, model: AdminModel) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var factor by remember(state.factors) { mutableIntStateOf(0) }
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        contentPadding = PaddingValues(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("EMIGuard Admin", style = MaterialTheme.typography.headlineMedium)
            Text(BuildConfig.DISTRIBUTION, style = MaterialTheme.typography.labelLarge)
        }
        if (state.busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        state.error?.let { item { ErrorText(it) } }
        when {
            !state.configured -> item { Text("This build needs an authorized Supabase configuration.") }
            state.verified -> {
                item { Text("Workspaces", style = MaterialTheme.typography.titleLarge) }
                items(state.shops) { shop ->
                    Record(shop.name, listOfNotNull(shop.branch, label(shop.role)).joinToString(" · ")) {
                        model.select(shop)
                    }
                }
                if (state.shops.isEmpty() && !state.busy) item {
                    Text("No active staff workspaces are available.")
                }
                item {
                    TextButton(model::shops, enabled = !state.busy) { Text("Reload workspaces") }
                    TextButton(model::logout, enabled = !state.busy) { Text("Sign out") }
                }
            }
            state.factors.isNotEmpty() -> item {
                Text("Authenticator verification", style = MaterialTheme.typography.titleLarge)
                state.factors.forEachIndexed { index, _ ->
                    FilterChip(index == factor, { factor = index }, { Text("Authenticator ${index + 1}") })
                }
                OutlinedTextField(code, { code = it.take(6) }, label = { Text("Six-digit code") },
                    singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
                Button({
                    model.verify(state.factors[factor], code)
                    code = ""
                }, enabled = !state.busy && code.matches(Regex("[0-9]{6}"))) { Text("Verify") }
                TextButton(model::logout, enabled = !state.busy) { Text("Use another account") }
            }
            else -> item {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(email, { email = it }, label = { Text("Staff email") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                    OutlinedTextField(password, { password = it }, label = { Text("Password") }, singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                    Button({
                        model.signIn(email, password)
                        password = ""
                    }, enabled = !state.busy && email.isNotBlank() && password.isNotEmpty()) { Text("Sign in") }
                    Text("Use the management website for password recovery and authenticator setup.")
                    if (state.error != null) TextButton(model::restore, enabled = !state.busy) { Text("Retry saved session") }
                }
            }
        }
    }
}

private enum class Tab(val title: String, val symbol: String) {
    HOME("Home", "⌂"), AGREEMENTS("Agreements", "▤"), COLLECTIONS("Collections", "₹"),
    DEVICES("Devices", "▣"), MORE("More", "⋯"),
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
            if (wide) NavigationRail(Modifier.safeDrawingPadding()) {
                Tab.entries.forEach { destination ->
                    NavigationRailItem(tab == destination, { navigate(destination) },
                        icon = { Text(destination.symbol) }, label = { Text(destination.title) })
                }
            }
            Scaffold(
                topBar = {
                    TopAppBar(title = {
                        Column {
                            Text(if (active != null) "Agreement" else section.ifEmpty { tab.title })
                            Text(listOfNotNull(shop.name, shop.branch).joinToString(" · "),
                                style = MaterialTheme.typography.labelMedium)
                        }
                    }, actions = {
                        TextButton({ model.refresh() }, enabled = !state.busy) { Text("Refresh") }
                    })
                },
                bottomBar = {
                    if (!wide) NavigationBar {
                        Tab.entries.forEach { destination ->
                            NavigationBarItem(tab == destination, { navigate(destination) },
                                icon = { Text(destination.symbol) },
                                label = { Text(destination.title, maxLines = 1) })
                        }
                    }
                },
            ) { padding ->
                PullToRefreshBox(
                    isRefreshing = state.busy,
                    onRefresh = { model.refresh() },
                    modifier = Modifier.padding(padding).fillMaxSize(),
                ) {
                    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        state.error?.let { item { ErrorText(it) } }
                        state.updated?.let { time ->
                            item {
                                val local = DateTimeFormatter.ofPattern("d MMM, HH:mm").withZone(ZoneId.systemDefault()).format(time)
                                Text("Last synchronized $local", style = MaterialTheme.typography.labelMedium)
                            }
                        }
                        if (workspace == null) {
                            item { if (!state.busy) TextButton(model::shops) { Text("Back to workspaces") } }
                        } else if (active != null) {
                            item { TextButton({ selectedId = "" }) { Text("Back") } }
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
                                item { OutlinedButton({ model.events(active) }, enabled = !state.busy) { Text("Check device command history") } }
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
    item { Text("Portfolio", style = MaterialTheme.typography.titleLarge) }
    if (workspace.canSeeAgreements) {
        if (workspace.shop.branch != null) item {
            Text("Showing page ${workspace.page + 1}", style = MaterialTheme.typography.labelMedium)
        }
        item { Record("Outstanding", money(active.sumOf(Agreement::balance))) }
        item { Record("Overdue agreements", active.count { it.dpd > 0 }.toString(), collections) }
        item { Record("Active agreements", active.count { it.balance > 0 }.toString()) }
        item { Record("Settled agreements", active.count { it.balance == 0L }.toString()) }
        if (workspace.today != null) {
            val ids = agreements.map(Agreement::id).toSet()
            val receipts = workspace.receipts.filter { branch.isEmpty() || it.loan in ids }
            item { Record("Total financed", money(agreements.sumOf { it.financed ?: 0 })) }
            item { Record("Total net collections", money(receipts.sumOf(Receipt::amount))) }
            item { Record("Today's net collections", money(receipts.filter { it.date == workspace.today }.sumOf(Receipt::amount))) }
            item { Record("Monthly net collections", money(receipts.filter {
                it.date.year == workspace.today.year && it.date.month == workspace.today.month
            }.sumOf(Receipt::amount))) }
            if (branch.isEmpty()) item {
                Record("Customers", workspace.customers.count { !it.archived }.toString())
            }
        }
        item { Record("Task centre", "Overdue accounts, holds, enrollment and release status", tasks) }
    } else item { Text("Select Devices to see inventory available to your role.") }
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
        Record("Outstanding", money(agreement.balance))
        agreement.paid?.let { Record("Net payments", money(it)) }
    }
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
    val modifier = if (open == null) Modifier else Modifier.clickable(onClick = open)
    Card(Modifier.fillMaxWidth().then(modifier)) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            if (detail.isNotBlank()) Text(detail, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun Search(value: String, edit: (String) -> Unit, label: String) {
    OutlinedTextField(value, edit, modifier = Modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true,
        trailingIcon = { if (value.isNotEmpty()) TextButton({ edit("") }) { Text("Clear") } })
}

@Composable
private fun ErrorText(text: String) { Text(text, color = MaterialTheme.colorScheme.error) }

private fun label(value: String) = value.replace('_', ' ').replaceFirstChar { it.uppercase() }


