package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.math.BigDecimal
import java.util.UUID

/** Exact, prefilled cash amount, bounded by the last reported agreement balance. */
internal fun initialCashDraft(suggestedAmountPaise: Long, balancePaise: Long): String =
    minOf(suggestedAmountPaise, balancePaise)
        .takeIf { it > 0 }
        ?.let { BigDecimal.valueOf(it, 2).toPlainString() }
        .orEmpty()

internal fun boundedCashDraft(input: String, balancePaise: Long): Long? =
    cashPaise(input)?.takeIf { it <= balancePaise }

internal fun newCashReference(): String = "CASH-${UUID.randomUUID()}"

@Composable
private fun FormNotice(title: String, message: String) {
    val tokens = adminTokens()
    Surface(
        shape = RoundedCornerShape(AdminRadius.md),
        color = tokens.subtleSurface,
        border = BorderStroke(1.dp, tokens.border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            Modifier.padding(AdminSpacing.md),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs),
        ) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text(
                message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RecordPaymentSheet(
    customerName: String,
    suggestedAmountPaise: Long,
    balancePaise: Long,
    allowExternalMethods: Boolean,
    busy: Boolean,
    error: String?,
    receipt: String?,
    onDismiss: () -> Unit,
    onSubmit: (Long, String, String) -> Unit,
    paymentTitle: String = "Record EMI payment",
) {
    var amountRupees by rememberSaveable(customerName) {
        mutableStateOf(initialCashDraft(suggestedAmountPaise, balancePaise))
    }
    // Always show the stable reference before submission. It never changes automatically on retry.
    val cashReference = rememberSaveable(customerName) { newCashReference() }
    var reference by rememberSaveable(customerName) { mutableStateOf(cashReference) }
    var mode by rememberSaveable(customerName) { mutableStateOf("cash") }
    var verified by rememberSaveable(customerName) { mutableStateOf(false) }
    var submitted by rememberSaveable(customerName) { mutableStateOf(false) }
    var confirmDismiss by remember { mutableStateOf(false) }
    val confirmed = !receipt.isNullOrBlank()
    val amountPaise = boundedCashDraft(amountRupees, balancePaise)
    val referenceValid = reference.trim().length in 3..100
    val allowedModes = if (allowExternalMethods) listOf("cash", "upi", "bank_transfer") else listOf("cash")
    val methodValid = mode in allowedModes
    val methodName = when (mode) { "upi" -> "UPI"; "bank_transfer" -> "Bank transfer"; else -> "Cash" }
    val editable = !busy && !submitted && !confirmed
    val safeToSwipe by rememberUpdatedState(!busy && (!submitted || confirmed))
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { it != SheetValue.Hidden || safeToSwipe },
    )
    val requestDismiss: () -> Unit = {
        if (!busy) {
            if (submitted && !confirmed) confirmDismiss = true else onDismiss()
        }
    }

    ModalBottomSheet(
        onDismissRequest = requestDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = AdminRadius.xl, topEnd = AdminRadius.xl),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AdminSpacing.xl)
                .padding(bottom = AdminSpacing.xxl),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                Text(paymentTitle, style = MaterialTheme.typography.titleLarge)
                Text(customerName, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            FormNotice(
                title = "Balance: ${money(balancePaise)}",
                message = if (allowExternalMethods)
                    "Record cash or a verified UPI/bank transfer already received. This form does not initiate or transfer money."
                else "Record only cash already received. UPI and bank transfers are not supported for this branch. This form does not transfer money.",
            )
            OutlinedTextField(
                value = amountRupees,
                onValueChange = { amountRupees = it.take(18); verified = false },
                enabled = editable,
                label = { Text("Amount received (₹)") },
                singleLine = true,
                isError = amountRupees.isNotBlank() && amountPaise == null && !submitted,
                supportingText = {
                    Text(
                        if (cashPaise(amountRupees) != null && amountPaise == null) "Amount exceeds the available balance."
                        else "Enter rupees with no more than two decimal places.",
                    )
                },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            )
            if (allowExternalMethods) {
                Column(
                    modifier = Modifier.selectableGroup(),
                    verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs),
                ) {
                    Text("Payment method", style = MaterialTheme.typography.labelLarge)
                    allowedModes.forEach { option ->
                        val label = when (option) { "upi" -> "UPI"; "bank_transfer" -> "Bank transfer"; else -> "Cash" }
                        Row(
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                .selectable(selected = mode == option, enabled = editable, role = Role.RadioButton, onClick = {
                                    if (mode != option) {
                                        mode = option
                                        reference = if (option == "cash") cashReference else ""
                                        verified = false
                                    }
                                }),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                        ) {
                            RadioButton(selected = mode == option, onClick = null, enabled = editable)
                            Text(label, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            } else {
                Text("Payment method: Cash", style = MaterialTheme.typography.labelLarge)
            }
            OutlinedTextField(
                value = reference,
                onValueChange = { reference = it.take(100); verified = false },
                enabled = editable,
                label = { Text(if (mode == "cash") "Receipt reference" else "Verified transaction reference (UTR)") },
                singleLine = true,
                isError = !referenceValid && !submitted,
                supportingText = { Text("Required, 3–100 characters. Keep this same reference and amount if a request needs retrying.") },
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    .toggleable(value = verified, enabled = editable, role = Role.Checkbox, onValueChange = { verified = it }),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
            ) {
                Checkbox(checked = verified, onCheckedChange = null, enabled = editable)
                Text(
                    if (mode == "cash") "I received and counted the cash."
                    else "I verified that this transfer was received and the reference is correct.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (!methodValid) {
                FormNotice("Payment method unavailable", "This payment method is not supported for the selected branch. Check the ledger before recording another payment.")
            }
            if (confirmed) {
                FormNotice("Payment recorded", "Confirmed receipt: $receipt")
            } else if (submitted && !error.isNullOrBlank()) {
                FormNotice("Check the ledger before retrying", "$error\n\nIf the payment is not present, retry with the same amount and receipt reference.")
            } else if (!error.isNullOrBlank()) {
                FormNotice("Unable to record payment", error)
            } else if (submitted) {
                Text("Waiting for a confirmed receipt…", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Button(
                enabled = !busy && !confirmed && amountPaise != null && referenceValid && methodValid && verified && (!submitted || !error.isNullOrBlank()),
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                onClick = {
                    if (!busy && !confirmed && (!submitted || !error.isNullOrBlank())) {
                        amountPaise?.takeIf { referenceValid && methodValid && verified }?.let { amount ->
                            submitted = true
                            onSubmit(amount, mode, reference.trim())
                        }
                    }
                },
            ) {
                if (busy) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = MaterialTheme.colorScheme.onPrimary,
                        strokeWidth = 2.dp,
                    )
                    Spacer(Modifier.width(AdminSpacing.sm))
                }
                Text(when {
                    confirmed -> "Receipt confirmed"
                    busy -> "Recording…"
                    submitted -> "Retry same payment"
                    amountPaise != null -> "Record ${money(amountPaise)} · $methodName"
                    else -> "Record payment"
                })
            }
            OutlinedButton(
                onClick = requestDismiss,
                enabled = !busy,
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(if (confirmed) "Done" else "Close") }
        }
    }
    if (confirmDismiss) {
        AlertDialog(
            onDismissRequest = { confirmDismiss = false },
            title = { Text("Leave payment form?") },
            text = { Text("No receipt has been confirmed. Check the ledger before another attempt, and keep the same amount and reference: $reference") },
            confirmButton = {
                TextButton(onClick = { confirmDismiss = false; onDismiss() }) { Text("Close form") }
            },
            dismissButton = {
                TextButton(onClick = { confirmDismiss = false }) { Text("Keep form") }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ReleaseRequestSheet(
    customerName: String,
    deviceModel: String,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var reason by rememberSaveable(customerName, deviceModel) { mutableStateOf("") }
    var confirmed by rememberSaveable(customerName, deviceModel) { mutableStateOf(false) }
    val currentBusy by rememberUpdatedState(busy)
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { it != SheetValue.Hidden || !currentBusy },
    )
    val reasonValid = reason.trim().length in 3..500

    ModalBottomSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = AdminRadius.xl, topEnd = AdminRadius.xl),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AdminSpacing.xl)
                .padding(bottom = AdminSpacing.xxl),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
        ) {
            Text("Request device release", style = MaterialTheme.typography.titleLarge)
            FormNotice(
                "$customerName · $deviceModel",
                "This submits a release request for a settled agreement. It is not an immediate unlock or proof the device has been released. Check the device's verified release status afterward.",
            )
            OutlinedTextField(
                value = reason,
                onValueChange = { reason = it.take(500); confirmed = false },
                enabled = !busy,
                label = { Text("Release reason") },
                supportingText = { Text("Required, 3–500 characters.") },
                isError = reason.isNotBlank() && !reasonValid,
                shape = RoundedCornerShape(AdminRadius.md),
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .toggleable(value = confirmed, enabled = !busy, role = Role.Checkbox, onValueChange = { confirmed = it }),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
            ) {
                Checkbox(checked = confirmed, onCheckedChange = null, enabled = !busy)
                Text("I confirm this settled agreement is the correct device for release.", style = MaterialTheme.typography.bodyMedium)
            }
            if (!error.isNullOrBlank()) FormNotice("Release not confirmed", "$error\nCheck the current release status before submitting another request.")
            Button(
                enabled = !busy && confirmed && reasonValid,
                onClick = { if (!busy && confirmed && reasonValid) onConfirm(reason.trim()) },
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                if (busy) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = MaterialTheme.colorScheme.onPrimary,
                        strokeWidth = 2.dp,
                    )
                    Spacer(Modifier.width(AdminSpacing.sm))
                }
                Text(if (busy) "Submitting request…" else "Request release")
            }
            OutlinedButton(
                onClick = onDismiss,
                enabled = !busy,
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text("Cancel") }
        }
    }
}

/** Records a compensating ledger entry, not a refund or external money transfer. */
@Composable
internal fun RetailReversalDialog(sale: RetailSale, receipt: RetailReceipt, busy: Boolean, error: String?,
    confirmed: String?, eligible: Boolean, onDismiss: () -> Unit, onConfirm: (String, String) -> Unit) {
    val reference = rememberSaveable(receipt.id) { "REV-${UUID.randomUUID()}" }
    var reason by rememberSaveable(receipt.id) { mutableStateOf("") }
    var checked by rememberSaveable(receipt.id) { mutableStateOf(false) }
    var submitted by rememberSaveable(receipt.id) { mutableStateOf(false) }
    val done = !confirmed.isNullOrBlank()
    AlertDialog(
        onDismissRequest = { if (!busy && (!submitted || done)) onDismiss() },
        title = { Text(if (done) "Reversal recorded" else "Reverse recorded payment") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                Text(sale.customerName, style = MaterialTheme.typography.titleMedium)
                Text("Original: ${money(receipt.amount)} · ${receipt.reference}")
                Text("This records a compensating entry of ${money(-receipt.amount)}. It does not transfer or refund money.")
                Text("Reversal reference: $reference", style = MaterialTheme.typography.bodySmall)
                if (done) {
                    FormNotice("Confirmed ledger entry", confirmed.orEmpty())
                } else {
                    OutlinedTextField(reason, { reason = it.take(500); checked = false }, enabled = !busy && !submitted,
                        label = { Text("Reason for reversal") }, modifier = Modifier.fillMaxWidth())
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(checked,
                        enabled = !busy && !submitted, role = Role.Checkbox, onValueChange = { checked = it }),
                        verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked, null, enabled = !busy && !submitted)
                        Text("I confirm this exact ledger entry must be reversed.")
                    }
                    if (!eligible) Text("This entry is no longer eligible. Refresh and review the ledger.")
                    if (submitted && !busy) Text(error ?: "No confirmation received. Review the ledger before another attempt.")
                }
            }
        },
        confirmButton = {
            if (done) TextButton(onClick = onDismiss) { Text("Done") }
            else Button(enabled = !busy && !submitted && eligible && checked && reason.trim().length in 3..500,
                onClick = { submitted = true; onConfirm(reference, reason.trim()) }) { Text(if (busy) "Recording…" else "Confirm reversal") }
        },
        dismissButton = {
            if (!done) TextButton(enabled = !busy, onClick = onDismiss) { Text(if (submitted) "Close and review ledger" else "Cancel") }
        },
    )
}
