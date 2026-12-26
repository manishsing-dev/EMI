package `in`.emiguard.admin

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import java.math.BigDecimal
import java.util.Locale

/** Raw identifiers supplied by the authorized staff member; amounts are exact integer paise. */
internal data class InventoryRegistration(
    val brand: String,
    val model: String,
    val serial: String,
    val imei1: String,
    val imei2: String?,
    val branch: String,
    val purchasePrice: Long,
    val downPayment: Long,
)

internal fun inventoryAmountPaise(input: String): Long? =
    input.trim().takeIf { it.matches(Regex("[0-9]{1,15}([.][0-9]{1,2})?")) }
        ?.let { runCatching { BigDecimal(it).movePointRight(2).longValueExact() }.getOrNull() }

internal fun inventoryRegistrationError(
    brand: String,
    model: String,
    serial: String,
    imei1: String,
    imei2: String,
    branch: String,
    purchasePrice: String,
    downPayment: String,
    branches: List<String>,
): String? = when {
    brand.trim().length > 120 -> "Brand must be at most 120 characters."
    model.trim().length !in 1..120 -> "Enter a model name (1–120 characters)."
    !serial.trim().uppercase(Locale.ROOT).matches(Regex("[A-Z0-9-]{5,50}")) ->
        "Enter a serial number of 5–50 letters, digits or hyphens."
    imei1.isNotBlank() && !imei1.trim().matches(Regex("[0-9]{15}")) -> "IMEI 1 must contain exactly 15 digits when supplied."
    imei2.isNotBlank() && !imei2.trim().matches(Regex("[0-9]{15}")) ->
        "IMEI 2 must contain exactly 15 digits, or be left blank."
    imei2.isNotBlank() && imei1.trim() == imei2.trim() -> "The two IMEIs must be different."
    branch.isBlank() || branch !in branches -> "Select an available shop branch."
    inventoryAmountPaise(purchasePrice) == null -> "Enter a valid purchase price in rupees, with up to two decimal places."
    inventoryAmountPaise(downPayment) == null -> "Enter a valid default down payment in rupees, with up to two decimal places."
    else -> null
}

internal fun inventoryRegistrationDraft(
    brand: String,
    model: String,
    serial: String,
    imei1: String,
    imei2: String,
    branch: String,
    purchasePrice: String,
    downPayment: String,
    branches: List<String>,
): InventoryRegistration? {
    if (inventoryRegistrationError(brand, model, serial, imei1, imei2, branch, purchasePrice, downPayment, branches) != null) return null
    return InventoryRegistration(
        brand = brand.trim(),
        model = model.trim(),
        serial = serial.trim().uppercase(Locale.ROOT),
        imei1 = imei1.trim(),
        imei2 = imei2.trim().ifBlank { null },
        branch = branch,
        purchasePrice = inventoryAmountPaise(purchasePrice) ?: return null,
        downPayment = inventoryAmountPaise(downPayment) ?: return null,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AdminInventoryRegistrationSheet(
    branches: List<String>,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSubmit: (InventoryRegistration) -> Unit,
) {
    // Keep identifiers in this form's memory, not persistent saved-instance state.
    var brand by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var serial by remember { mutableStateOf("") }
    var imei1 by remember { mutableStateOf("") }
    var imei2 by remember { mutableStateOf("") }
    var branch by remember(branches) { mutableStateOf(branches.singleOrNull().orEmpty()) }
    var purchasePrice by remember { mutableStateOf("") }
    var downPayment by remember { mutableStateOf("0") }
    var branchMenu by remember { mutableStateOf(false) }
    var attempted by remember { mutableStateOf(false) }
    var review by remember { mutableStateOf<InventoryRegistration?>(null) }
    val validation = inventoryRegistrationError(brand, model, serial, imei1, imei2, branch, purchasePrice, downPayment, branches)
    val canDismiss by rememberUpdatedState(!busy)
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { it != SheetValue.Hidden || canDismiss },
    )

    ModalBottomSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = AdminRadius.xl, topEnd = AdminRadius.xl),
    ) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AdminSpacing.xl)
                .padding(bottom = AdminSpacing.xxl),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                Text("Register inventory", style = MaterialTheme.typography.titleLarge)
                Text(
                    "Add one physical device to your available stock.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Text("Device details", style = MaterialTheme.typography.titleSmall)
            InventoryInput("Brand (optional)", brand, { brand = it }, !busy)
            InventoryInput("Model", model, { model = it }, !busy)
            InventoryInput("Serial number", serial, { serial = it }, !busy, support = "5–50 letters, digits or hyphens.")
            Text("Device identifiers", style = MaterialTheme.typography.titleSmall)
            InventoryInput("IMEI 1 (optional)", imei1, { imei1 = it }, !busy, KeyboardType.Number, support = "15 digits from the physical device.")
            InventoryInput("IMEI 2 (optional)", imei2, { imei2 = it }, !busy, KeyboardType.Number, support = "For dual-SIM devices; must differ from IMEI 1.")
            Text(
                "Format checks do not establish authenticity. Registration and duplicate checks are handled by the server.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
            Text("Stock & pricing", style = MaterialTheme.typography.titleSmall)
            Box(Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { branchMenu = true },
                    enabled = !busy && branches.isNotEmpty(),
                    shape = RoundedCornerShape(AdminRadius.md),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(branch.ifBlank { if (branches.isEmpty()) "No available branch" else "Choose a branch" })
                }
                DropdownMenu(expanded = branchMenu && !busy, onDismissRequest = { branchMenu = false }) {
                    branches.distinct().forEach { option ->
                        DropdownMenuItem(text = { Text(option) }, onClick = { branch = option; branchMenu = false })
                    }
                }
            }
            InventoryInput("Purchase price (₹)", purchasePrice, { purchasePrice = it }, !busy, KeyboardType.Decimal)
            InventoryInput("Default down payment (₹)", downPayment, { downPayment = it }, !busy, KeyboardType.Decimal)
            val notice = error?.takeIf { it.isNotBlank() } ?: validation?.takeIf { attempted }
            if (notice != null) {
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    shape = RoundedCornerShape(AdminRadius.md),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        notice,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(AdminSpacing.md),
                    )
                }
            }
            Button(
                onClick = {
                    attempted = true
                    review = inventoryRegistrationDraft(brand, model, serial, imei1, imei2, branch, purchasePrice, downPayment, branches)
                },
                enabled = !busy && branches.isNotEmpty(),
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (busy) {
                    Row(horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(AdminSpacing.lg),
                            color = MaterialTheme.colorScheme.onPrimary,
                        )
                        Text("Registering device…")
                    }
                } else Text("Review registration")
            }
            TextButton(onClick = { if (!busy) onDismiss() }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                Text("Cancel")
            }
        }
    }

    review?.let { draft ->
        AlertDialog(
            onDismissRequest = { if (!busy) review = null },
            title = { Text("Confirm registration") },
            text = {
                Column(
                    Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                ) {
                    Text("Verify these details against the physical device before adding it to stock.")
                    Text("Device: ${draft.brand} ${draft.model}".trim())
                    Text("Serial: ${draft.serial}")
                    Text("IMEI 1: ${draft.imei1.ifBlank { "Not supplied" }}")
                    draft.imei2?.let { Text("IMEI 2: $it") }
                    Text("Branch: ${draft.branch}")
                    Text("Purchase price: ${money(draft.purchasePrice)}")
                    Text("Default down payment: ${money(draft.downPayment)}")
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy && draft.branch in branches,
                    onClick = {
                        review = null
                        onSubmit(draft)
                    },
                ) { Text("Register device") }
            },
            dismissButton = {
                TextButton(enabled = !busy, onClick = { review = null }) { Text("Edit details") }
            },
        )
    }
}

@Composable
private fun InventoryInput(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    enabled: Boolean,
    keyboard: KeyboardType = KeyboardType.Text,
    support: String? = null,
) {
    val supporting: (@Composable () -> Unit)? = if (support == null) null else { { Text(support) } }
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        supportingText = supporting,
        singleLine = true,
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
        shape = RoundedCornerShape(AdminRadius.md),
        modifier = Modifier.fillMaxWidth(),
    )
}
