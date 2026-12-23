package `in`.emiguard.admin

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate

@Composable
internal fun SaleForm(workspace: Workspace, state: AdminState, model: AdminModel, close: () -> Unit) {
    var stage by remember { mutableIntStateOf(0) }
    var customer by remember { mutableStateOf<Customer?>(null) }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var device by remember { mutableStateOf<Device?>(null) }
    var search by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }
    var deposit by remember { mutableStateOf("0") }
    var fee by remember { mutableStateOf("0") }
    var rate by remember { mutableStateOf("0") }
    var months by remember { mutableStateOf("") }
    var method by remember { mutableStateOf("Reducing") }
    var date by remember { mutableStateOf(workspace.today?.plusMonths(1)?.toString().orEmpty()) }
    var signer by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    var submitted by remember { mutableStateOf(false) }
    val customerName = customer?.name ?: name.trim()
    val terms = runCatching {
        Terms(checkNotNull(cashPaise(price)), nonnegative(deposit), nonnegative(fee),
            Math.toIntExact(nonnegative(rate)), months.toInt(), method, LocalDate.parse(date))
    }.getOrNull()?.takeIf { it.price > it.deposit && it.months in 1..120 && it.bps in 0..10_000 }
    fun back() {
        if (stage == 0 || submitted) close()
        else {
            if (stage == 3) model.clearQuote()
            search = ""
            stage--
        }
    }
    BackHandler(!state.busy) { back() }
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            TextButton(::back, enabled = !state.busy) { Text(if (submitted) "Close" else "Back") }
            Text("New agreement", style = MaterialTheme.typography.headlineSmall)
            if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
        val created = state.created
        if (created != null) {
            item { Text("Agreement created"); Text(created) }
        } else when (stage) {
            0 -> {
                item {
                    Text("Customer", style = MaterialTheme.typography.titleLarge)
                    OutlinedTextField(search, { search = it }, label = { Text("Find existing customer") }, singleLine = true)
                    TextButton({ customer = null; stage++; search = "" }) { Text("Enter a new customer") }
                }
                items(workspace.customers.filter { !it.archived && it.name.contains(search, true) }.take(50)) {
                    TextButton({ customer = it; stage++; search = "" }) {
                        Text(if (it.phoneTail.isBlank()) it.name else "${it.name} · •••• ${it.phoneTail}")
                    }
                }
            }
            1 -> {
                if (customer == null) item {
                    Field(name, { name = it }, "Customer name")
                    Field(phone, { phone = it }, "Mobile number", KeyboardType.Phone)
                }
                item {
                    Text("Inventory device", style = MaterialTheme.typography.titleLarge)
                    Field(search, { search = it }, "Search inventory")
                }
                val choices = workspace.devices.filter { !it.archived && !it.sold && it.model.contains(search, true) }
                if (choices.isEmpty()) item { Text("No available devices match your search.") }
                items(choices.take(50)) {
                    TextButton({ device = it; stage++ }, enabled = customer != null ||
                        name.trim().length in 1..120 && customerPhone(phone) != null) {
                        Text(listOf(it.model, it.branch, it.serialTail).filter(String::isNotBlank).joinToString(" · "))
                    }
                }
            }
            2 -> item {
                Text("Financing terms", style = MaterialTheme.typography.titleLarge)
                Field(price, { price = it }, "Sale price (INR)", KeyboardType.Decimal)
                Field(deposit, { deposit = it }, "Down payment (INR)", KeyboardType.Decimal)
                Field(fee, { fee = it }, "Disclosed fee (INR)", KeyboardType.Decimal)
                Field(rate, { rate = it }, "Annual interest (%)", KeyboardType.Decimal)
                Field(months, { months = it }, "Months", KeyboardType.Number)
                Field(date, { date = it }, "First due date (YYYY-MM-DD)")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Reducing", "Flat").forEach { option ->
                        FilterChip(method == option, { method = option }, { Text(option) })
                    }
                }
                Button({ model.quote(checkNotNull(terms)); stage++ }, enabled = terms != null && !state.busy) {
                    Text("Calculate repayment schedule")
                }
            }
            3 -> {
                item {
                    Text("Review and record acceptance", style = MaterialTheme.typography.titleLarge)
                    Text(customerName)
                    Text(checkNotNull(device).model)
                    state.quote?.let { Text("${money(it.sumOf(Instalment::amount))} total scheduled repayment") }
                }
                items(state.quote.orEmpty()) { row -> Text("${row.date} · ${money(row.amount)}") }
                if (state.quote != null) item {
                    Field(signer, { signer = it }, "Customer's full name", enabled = !state.busy && !submitted)
                    Row {
                        Checkbox(consent, { consent = it }, enabled = !state.busy && !submitted)
                        Text("The customer accepted these financing terms and the repayment schedule.")
                    }
                    if (submitted && !state.busy) {
                        Text("Check the agreement list before submitting again.")
                    }
                    Button({
                        submitted = true
                        model.createSale(Sale(customer, customerName, customerPhone(phone).orEmpty(),
                            checkNotNull(device), signer.trim(), checkNotNull(terms)))
                    }, enabled = consent && signer.trim() == customerName && !state.busy && !submitted) {
                        Text("Create agreement")
                    }
                }
            }
        }
    }
}

@Composable
internal fun CustomerDialog(customer: Customer?, state: AdminState, model: AdminModel, close: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    val action = when (customer?.archived) {
        true -> "Restore customer"
        false -> "Archive customer"
        null -> "Create customer"
    }
    AlertDialog(onDismissRequest = { if (!state.busy) close() }, title = { Text(action) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (customer == null) {
                Field(name, { name = it }, "Customer name", enabled = !state.busy)
                Field(phone, { phone = it }, "Mobile number", KeyboardType.Phone, !state.busy)
            } else {
                Text(customer.name)
                Field(reason, { reason = it }, "Reason", enabled = !state.busy)
            }
            state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = {
        val valid = if (customer == null) name.trim().length in 1..120 && customerPhone(phone) != null
            else reason.trim().length in 5..500
        Button({
            if (customer == null) model.createCustomer(name.trim(), checkNotNull(customerPhone(phone)))
            else model.archive(customer, reason.trim())
        }, enabled = !state.busy && valid) { Text(action) }
    }, dismissButton = { TextButton(close, enabled = !state.busy) { Text("Close") } })
}

@Composable
private fun Field(value: String, edit: (String) -> Unit, label: String, type: KeyboardType = KeyboardType.Text,
                  enabled: Boolean = true) {
    OutlinedTextField(value, { edit(it.take(500)) }, modifier = Modifier.fillMaxWidth(), enabled = enabled,
        label = { Text(label) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = type))
}

private fun nonnegative(value: String): Long = if (value.trim().matches(Regex("0+([.]0{1,2})?"))) 0L
    else requireNotNull(cashPaise(value))

@Composable
internal fun ReleaseDialog(agreement: Agreement, busy: Boolean, close: () -> Unit, submit: (String) -> Unit) {
    var reason by remember { mutableStateOf("") }
    var confirmed by remember { mutableStateOf(false) }
    AlertDialog(onDismissRequest = close, title = { Text("Review permanent device release") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("${agreement.name} · ${agreement.model}")
            Text("Release requests removal of device management. A device acknowledgement confirms completion. The agreement and payment history are retained.")
            Field(reason, { reason = it }, "Release reason")
            Row {
                Checkbox(confirmed, { confirmed = it })
                Text("I authorize permanent release for this agreement.")
            }
        }
    }, confirmButton = {
        Button({ submit(reason.trim()) }, enabled = !busy && confirmed && reason.trim().length in 3..500) {
            Text("Request release")
        }
    }, dismissButton = { TextButton(close) { Text("Close") } })
}
