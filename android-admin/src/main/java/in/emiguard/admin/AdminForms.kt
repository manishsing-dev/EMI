package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

internal enum class AdminDeviceCommand(val title: String, val cta: String, val destructive: Boolean) {
    LOCK("Lock Device", "Confirm Lock", true),
    UNLOCK("Unlock Device", "Confirm Unlock", false),
    RING("Ring Device Alarm", "Ring Now", false),
    REMINDER("Send Payment Reminder", "Send Reminder", false),
    THEFT_MODE("Enable Lost / Theft Mode", "Activate Theft Mode", true),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RecordPaymentSheet(
    customerName: String,
    suggestedAmountPaise: Long,
    onDismiss: () -> Unit,
    onSubmit: (amountPaise: Long, mode: String, reference: String) -> Unit,
) {
    val tokens = adminTokens()
    var amountRupees by remember {
        mutableStateOf(if (suggestedAmountPaise > 0L) (suggestedAmountPaise / 100L).toString() else "")
    }
    var mode by remember { mutableStateOf("UPI") }
    var reference by remember { mutableStateOf("") }

    val amountPaise = (amountRupees.toLongOrNull() ?: 0L) * 100L
    val valid = amountPaise > 0L

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Record EMI Payment", style = MaterialTheme.typography.titleLarge)
                Text(customerName, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            OutlinedTextField(
                value = amountRupees,
                onValueChange = { amountRupees = it.filter { c -> c.isDigit() }.take(7) },
                label = { Text("Amount received (₹)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            )

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("UPI", "Cash", "Bank").forEach { option ->
                    FilterChip(
                        selected = mode == option,
                        onClick = { mode = option },
                        label = { Text(option) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            OutlinedTextField(
                value = reference,
                onValueChange = { reference = it.take(64) },
                label = { Text("UTR / Receipt note (optional)") },
                singleLine = true,
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            )

            Button(
                enabled = valid,
                shape = RoundedCornerShape(AdminRadius.md),
                colors = ButtonDefaults.buttonColors(containerColor = tokens.success, contentColor = Color.White),
                modifier = Modifier.fillMaxWidth().height(50.dp),
                onClick = {
                    onSubmit(amountPaise, mode, reference.trim().ifBlank { "$mode-${System.currentTimeMillis() % 10000}" })
                },
            ) {
                AdminIcon(AdminIconKind.CHECK, Color.White, 18.dp)
                Spacer(Modifier.width(8.dp))
                Text("Confirm ${if (valid) formatAdminInr(amountPaise) else "Payment"}", style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DeviceActionConfirmSheet(
    customerName: String,
    deviceModel: String,
    command: AdminDeviceCommand,
    onDismiss: () -> Unit,
    onConfirm: (note: String) -> Unit,
) {
    val tokens = adminTokens()
    var note by remember { mutableStateOf("") }
    var doubleChecked by remember { mutableStateOf(command != AdminDeviceCommand.THEFT_MODE) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(command.title, style = MaterialTheme.typography.titleLarge)
            Surface(
                shape = RoundedCornerShape(AdminRadius.md),
                color = if (command.destructive) tokens.dangerSoft else tokens.subtleSurface,
                border = BorderStroke(1.dp, if (command.destructive) tokens.danger.copy(alpha = 0.3f) else tokens.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("$customerName · $deviceModel", style = MaterialTheme.typography.titleSmall)
                    Text(
                        when (command) {
                            AdminDeviceCommand.LOCK -> "Applies device lock policy on next sync. Emergency numbers (112/100/108) stay active."
                            AdminDeviceCommand.UNLOCK -> "Restores normal device access immediately on next sync."
                            AdminDeviceCommand.RING -> "Triggers an audible locate chime on the handset."
                            AdminDeviceCommand.REMINDER -> "Queues a polite payment due reminder notification."
                            AdminDeviceCommand.THEFT_MODE -> "Switches the handset to stark Lost/Theft recovery screen with return instructions only."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            OutlinedTextField(
                value = note,
                onValueChange = { note = it.take(160) },
                label = { Text("Audit reason / note (optional)") },
                singleLine = true,
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth(),
            )

            if (command == AdminDeviceCommand.THEFT_MODE) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Checkbox(checked = doubleChecked, onCheckedChange = { doubleChecked = it })
                    Text(
                        "I confirm this handset was reported lost or stolen.",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = onDismiss,
                    shape = RoundedCornerShape(AdminRadius.md),
                    modifier = Modifier.weight(0.45f).height(50.dp),
                ) { Text("Cancel") }
                Button(
                    enabled = doubleChecked,
                    onClick = { onConfirm(note.trim()) },
                    shape = RoundedCornerShape(AdminRadius.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (command.destructive) tokens.danger else tokens.dealerTeal,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier.weight(1f).height(50.dp),
                ) { Text(command.cta, style = MaterialTheme.typography.labelLarge) }
            }
        }
    }
}
