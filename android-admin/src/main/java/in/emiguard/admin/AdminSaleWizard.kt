package `in`.emiguard.admin

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate

internal data class SaleDraft(
    val customerId: String?,
    val customerName: String,
    val phone: String,
    val email: String,
    val deviceId: String,
    val sellingPricePaise: Long,
    val downPaymentPaise: Long,
    val tenureMonths: Int,
    val signer: String,
    val imei: String = "",
)

internal fun SaleDraft.toSale(workspace: Workspace, today: LocalDate): Sale? {
    val phoneNumber = customerPhone(phone) ?: return null
    if (workspace.shop.branch != null || workspace.shop.role != "owner" || !workspace.shop.inventoryEnabled) return null
    val customer = if (customerId == null) null else (workspace.customers.singleOrNull {
        it.id == customerId && !it.archived
    } ?: return null)
    // A masked suffix is only a consistency check after explicit selection; never a lookup key.
    if (customer != null && (customer.phoneTail.isBlank() || !phoneNumber.endsWith(customer.phoneTail.takeLast(4)))) return null
    val stock = workspace.devices.singleOrNull { it.id == deviceId && !it.sold && !it.archived } ?: return null
    if (customerName.trim().length !in 2..120 || signer.trim().length < 2 ||
        sellingPricePaise !in 1..1_000_000_000L || downPaymentPaise < 0 || downPaymentPaise >= sellingPricePaise ||
        tenureMonths !in 1..36 || sellingPricePaise - downPaymentPaise < tenureMonths.toLong()) return null
    // Existing customer information is not edited by this flow. Do not discard a typed value.
    if (customer != null && email.isNotBlank()) return null
    if (email.isNotBlank() && !email.trim().matches(Regex("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))) return null
    val identifier = imei.trim()
    if (identifier.isNotEmpty() && !identifier.matches(Regex("[0-9]{15}"))) return null
    return Sale(customer, if (customer != null) customer.name else customerName.trim(), phoneNumber,
        stock, signer.trim(),
        Terms(sellingPricePaise, downPaymentPaise, 0L, 0, tenureMonths, "Flat", today.plusMonths(1)),
        email.trim(), identifier)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AdminSaleWizard(
    workspace: Workspace,
    today: LocalDate,
    busy: Boolean,
    error: String?,
    quote: List<Instalment>?,
    createdAgreementId: String?,
    onBack: () -> Unit,
    onQuote: (Sale) -> Unit,
    onClearQuote: () -> Unit,
    onCreateSale: (Sale) -> Unit,
    onDone: () -> Unit,
) {
    val tokens = adminTokens()
    var step by rememberSaveable { mutableIntStateOf(1) }
    var customerId by rememberSaveable { mutableStateOf<String?>(null) }
    var deviceId by rememberSaveable { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    // No full identity/contact information persisted to Android's saved state.
    var phone by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var signer by remember { mutableStateOf("") }
    var imei by remember { mutableStateOf("") }
    var previewRequest by remember { mutableStateOf<Sale?>(null) }
    var price by rememberSaveable { mutableStateOf("") }
    var deposit by rememberSaveable { mutableStateOf("0") }
    var months by rememberSaveable { mutableIntStateOf(6) }
    var accepted by remember { mutableStateOf(false) }
    var showCustomerPicker by remember { mutableStateOf(false) }
    var showDevicePicker by remember { mutableStateOf(false) }
    val available = workspace.devices.filter { !it.sold && !it.archived }
    val chosenDevice = available.firstOrNull { it.id == deviceId }
    val existing = workspace.customers.firstOrNull { it.id == customerId && !it.archived }
    val pricePaise = cashPaise(price)
    val depositPaise = if (deposit.trim().matches(Regex("0+(\\.0{1,2})?"))) 0L else cashPaise(deposit)
    val emailValid = email.isBlank() || email.trim().matches(Regex("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))
    val customerValid = (existing != null || (customerId == null && name.trim().length in 2..120 && emailValid)) &&
        customerPhone(phone) != null && (existing == null || existing.phoneTail.isNotBlank() && customerPhone(phone)!!.endsWith(existing.phoneTail.takeLast(4)))
    val termsValid = pricePaise != null && depositPaise != null && pricePaise <= 1_000_000_000L && depositPaise < pricePaise && pricePaise - depositPaise >= months.toLong()
    val draft = if (pricePaise != null && depositPaise != null) SaleDraft(customerId, existing?.name ?: name,
        phone, email, deviceId, pricePaise, depositPaise, months, signer, imei).toSale(workspace,today) else null
    val quoteReady = draft != null && draft == previewRequest && draft.terms.matchesZeroInterestQuote(quote)
    fun requestPreview(sale: Sale) {
        accepted = false
        previewRequest = sale
        onClearQuote()
        onQuote(sale)
    }
    val currentScroll = rememberScrollState()
    LaunchedEffect(step) { currentScroll.scrollTo(0) }
    LaunchedEffect(createdAgreementId) { if (!createdAgreementId.isNullOrBlank()) step = 4 }
    fun back() {
        if (busy) return
        if (step == 4) onDone()
        else if (step > 1) { onClearQuote(); previewRequest = null; accepted = false; step-- }
        else onBack()
    }
    BackHandler { back() }
    Scaffold(
        topBar = {
            Surface(color = MaterialTheme.colorScheme.background) {
                Column(Modifier.statusBarsPadding().padding(AdminSpacing.lg), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = ::back, enabled = !busy) { AdminIcon(AdminIconKind.BACK, MaterialTheme.colorScheme.onSurface, 20.dp) }
                        Column(Modifier.weight(1f)) {
                            Text("New sale", style = MaterialTheme.typography.titleLarge)
                            Text("Step $step of 4", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                        listOf("User","Device","Review","Saved").forEachIndexed { i, label ->
                            Surface(modifier = Modifier.weight(1f), shape = RoundedCornerShape(AdminRadius.md),
                                color = if (i + 1 == step) tokens.brandSoft else MaterialTheme.colorScheme.surfaceVariant) {
                                Text(label, Modifier.padding(vertical = AdminSpacing.sm, horizontal = AdminSpacing.xs),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (i + 1 == step) tokens.brandAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                            }
                        }
                    }
                }
            }
        },
        bottomBar = {
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column(Modifier.navigationBarsPadding().imePadding().padding(AdminSpacing.lg),
                    verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    if (step == 2 && termsValid)
                        Text("Financed amount  ${formatAdminInr(pricePaise!! - depositPaise!!)}", style = MaterialTheme.typography.titleMedium)
                    val valid = when(step) {
                        1 -> customerValid
                        2 -> chosenDevice != null && termsValid && signer.trim().length >= 2 && draft != null
                        3 -> quoteReady && accepted
                        else -> createdAgreementId != null
                    }
                    Button(
                        modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
                        enabled = !busy && valid,
                        onClick = {
                            when(step) {
                                1 -> step = 2
                                2 -> draft?.let { requestPreview(it); step = 3 }
                                3 -> if (quoteReady && accepted) draft?.let(onCreateSale) else Unit
                                4 -> onDone()
                            }
                        },
                    ) { Text(if (busy) "Working…" else when(step) { 1 -> "Next: Device"; 2 -> "Preview server schedule"; 3 -> "Confirm and save agreement"; else -> "Back to workspace" }) }
                    if (step == 3 && !quoteReady && !busy)
                        TextButton(onClick = { draft?.let(::requestPreview) }, enabled = draft != null) { Text("Retry schedule preview") }
                }
            }
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).verticalScroll(currentScroll).padding(AdminSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
            if (!error.isNullOrBlank()) Text(error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
            when(step) {
                1 -> WizardCard("Device user", "Select an exact existing account, or add a new customer.") {
                    OutlinedButton(onClick = { showCustomerPicker = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(existing?.let { "${it.name} · •••• ${it.phoneTail.takeLast(4)}" } ?: "Choose existing customer")
                    }
                    if (customerId != null) TextButton(onClick = { customerId = null; phone = ""; name = "" }) { Text("Use a new customer instead") }
                    if (customerId == null) OutlinedTextField(name, { name = it }, label = { Text("Full name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(phone, { phone = it.filter { c -> c.isDigit() || c == '+' }.take(15) },
                        label = { Text("Full mobile number") }, supportingText = { Text("The server verifies this exact number before the repayment preview.") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
                    if (customerId == null) OutlinedTextField(
                        email, { email = it }, label = { Text("Email (optional)") },
                        isError = !emailValid, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        supportingText = { if (!emailValid) Text("Enter a valid email address.") },
                        singleLine = true, modifier = Modifier.fillMaxWidth(),
                    )
                    if (existing != null && !customerValid && phone.isNotBlank())
                        Text("Enter the full number matching this selected account.", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                2 -> {
                    WizardCard("Inventory device", "Select the exact stock unit. No automatic substitution.") {
                        OutlinedButton(onClick = { showDevicePicker = true }, modifier = Modifier.fillMaxWidth(), enabled = available.isNotEmpty()) {
                            Text(chosenDevice?.let { "${it.model} · ${it.branch} · ${maskedSerial(it.serialTail)}" } ?: "Choose a stock device")
                        }
                        if (available.isEmpty()) Text("No available stock. Register the device in the authorized management workspace first.", style = MaterialTheme.typography.bodySmall)
                        OutlinedTextField(
                            imei, { imei = it },
                            label = { Text("Full IMEI (optional verification)") },
                            supportingText = { Text("If entered, the server must match it to the selected stock ID. It does not change the stored IMEI.") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            isError = imei.isNotBlank() && !imei.trim().matches(Regex("[0-9]{15}")),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Text("Manual or ad-hoc devices are available in the authorized management workspace, not this stocked-device flow.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    WizardCard("Finance plan", "Flat zero-interest plan. The server calculates the authoritative schedule.") {
                        OutlinedTextField(price, { price = it }, label = { Text("Sale price (₹)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(deposit, { deposit = it }, label = { Text("Down payment (₹)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.fillMaxWidth())
                        if (price.isNotBlank() && !termsValid) Text(
                            "Enter valid amounts (up to two decimal places). Price must be at most ₹1 crore; the financed balance must exceed zero and cover the selected tenure.",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error,
                        )
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                            listOf(3,6,9,12).forEach { n ->
                                FilterChip(months == n, { months = n }, { Text("$n mo") }, modifier = Modifier.weight(1f))
                            }
                        }
                        OutlinedTextField(
                            signer, { signer = it }, label = { Text("Actual agreement signatory") },
                            supportingText = { Text("Enter the full name of the person accepting the agreement.") },
                            singleLine = true, modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                3 -> WizardCard("Review agreement", "Review the selected records and repayment schedule before saving.") {
                    Text(existing?.name ?: name, style = MaterialTheme.typography.titleMedium)
                    Text(chosenDevice?.let { "${it.model} · ${it.branch} · ${maskedSerial(it.serialTail)}" } ?: "Device selection unavailable")
                    Text("Phone: •••• ${phone.takeLast(4)}")
                    if (email.isNotBlank()) Text("Email included with new customer")
                    if (imei.isNotBlank()) Text("IMEI verification requested · •••• ${imei.takeLast(4)}")
                    Text("Signatory: $signer")
                    draft?.terms?.let { terms ->
                        HorizontalDivider()
                        Text("Sale price: ${formatAdminInr(terms.price)}")
                        Text("Down payment: ${formatAdminInr(terms.deposit)}")
                        Text("Plan: ${terms.months} months · zero interest · first due ${terms.firstDue}")
                    }
                    if (!quoteReady) Text(if (busy) "Verifying selection and calculating server schedule…" else "A matching server schedule is unavailable. Retry preview.")
                    else {
                        val confirmedSchedule = checkNotNull(quote)
                        Text("Total scheduled repayment: ${formatAdminInr(confirmedSchedule.sumOf { it.amount })}", style = MaterialTheme.typography.titleLarge)
                        confirmedSchedule.forEach { row -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { Text(row.date.toString()); Text(formatAdminInr(row.amount),fontWeight=FontWeight.SemiBold) } }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(accepted, { accepted = it }, enabled = !busy)
                            Text("I confirm the customer reviewed this repayment schedule, the down payment is correct, and the recorded signatory accepted the agreement.",Modifier.weight(1f))
                        }
                    }
                }
                4 -> WizardCard("Agreement saved", "Enrollment is pending. An agreement ID is not an enrollment QR.") {
                    Text(createdAgreementId.orEmpty(), style = MaterialTheme.typography.bodyMedium)
                    Text("Use Enrollment QR in the authorized management workspace to issue a real invitation. Do not scan the agreement ID.", style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
    if (showCustomerPicker) RecordPicker("Select customer", workspace.customers.filter { !it.archived }, { it.name + " · •••• " + it.phoneTail.takeLast(4) }, { c ->
        customerId = c.id; name = c.name; phone = ""; email = ""; showCustomerPicker = false
    }, { showCustomerPicker = false })
    if (showDevicePicker) RecordPicker("Select inventory device", available, { "${it.model} · ${it.branch} · ${maskedSerial(it.serialTail)}" }, { d ->
        deviceId = d.id; showDevicePicker = false
    }, { showDevicePicker = false })
}

@Composable
private fun WizardCard(title:String, caption:String, content:@Composable ColumnScope.()->Unit) {
    Surface(Modifier.fillMaxWidth(), shape=RoundedCornerShape(AdminRadius.lg), color=MaterialTheme.colorScheme.surface,
        border=BorderStroke(1.dp, adminTokens().border)) {
        Column(Modifier.padding(AdminSpacing.lg), verticalArrangement=Arrangement.spacedBy(AdminSpacing.sm)) {
            Text(title,style=MaterialTheme.typography.titleMedium)
            Text(caption,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            content()
        }
    }
}

@Composable
private fun <T> RecordPicker(title:String, records:List<T>, label:(T)->String, onSelect:(T)->Unit,onDismiss:()->Unit) {
    var search by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest=onDismiss, title={Text(title)}, text={
        Column(verticalArrangement=Arrangement.spacedBy(AdminSpacing.sm)) {
            OutlinedTextField(search,{search=it},label={Text("Search")},singleLine=true,modifier=Modifier.fillMaxWidth())
            LazyColumn(Modifier.heightIn(max=320.dp)) {
                items(records.filter{label(it).contains(search,ignoreCase=true)}) { row ->
                    TextButton(onClick={onSelect(row)},modifier=Modifier.fillMaxWidth()) { Text(label(row),modifier=Modifier.fillMaxWidth()) }
                }
            }
        }
    },confirmButton={TextButton(onClick=onDismiss){Text("Close")}})
}

internal fun maskedSerial(value:String):String = if (value.isBlank()) "Serial unavailable" else "Serial •••• ${value.takeLast(4)}"
