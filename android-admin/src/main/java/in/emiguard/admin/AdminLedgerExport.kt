package `in`.emiguard.admin

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal fun canExportAdminLedger(workspace: Workspace): Boolean =
    workspace.shop.branch == null &&
        workspace.shop.role in setOf("owner", "cashier") &&
        workspace.canSeeAgreements && workspace.collect && workspace.today != null &&
        workspace.page == 0 && !workspace.hasMore

/** Quote all text and neutralize spreadsheet formulas without changing integer paise values. */
internal fun ledgerCsvCell(value: String): String {
    val leading = value.trimStart { it.isWhitespace() || it.isISOControl() || it == '\uFEFF' }.firstOrNull()
    val potentiallyExecutable = leading in listOf('=', '+', '-', '@') ||
        value.firstOrNull() in listOf('\t', '\r', '\n')
    val safe = if (potentiallyExecutable) "'$value" else value
    return "\"${safe.replace("\"", "\"\"")}\""
}

internal fun adminLedgerCsv(receipts: List<Receipt>): String = buildString {
    append("loan_id,receipt_id,date,amount_paise,mode,reference\r\n")
    receipts.forEach { receipt ->
        append(ledgerCsvCell(receipt.loan))
        append(',')
        append(ledgerCsvCell(receipt.id))
        append(',')
        append(ledgerCsvCell(receipt.date.toString()))
        append(',')
        append(receipt.amount)
        append(',')
        append(ledgerCsvCell(receipt.method))
        append(',')
        append(ledgerCsvCell(receipt.reference))
        append("\r\n")
    }
}

private data class PendingLedgerExport(
    val shopId: String,
    val role: String,
    val receipts: List<Receipt>,
)

@Composable
internal fun AdminLedgerExportButton(workspace: Workspace, enabled: Boolean) {
    // The branch workspace returns only summary records, so never export it as a ledger.
    if (!canExportAdminLedger(workspace)) return
    val resolver = LocalContext.current.applicationContext.contentResolver
    val scope = rememberCoroutineScope()
    val currentWorkspace by rememberUpdatedState(workspace)
    var pending by remember(workspace.shop.id, workspace.shop.role) { mutableStateOf<PendingLedgerExport?>(null) }
    var writing by remember(workspace.shop.id, workspace.shop.role) { mutableStateOf(false) }
    var notice by remember(workspace.shop.id, workspace.shop.role) { mutableStateOf<String?>(null) }
    var failed by remember(workspace.shop.id, workspace.shop.role) { mutableStateOf(false) }

    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        val chosen = pending
        pending = null
        if (uri == null) {
            notice = "Export cancelled."
            failed = false
        } else if (chosen == null ||
            !canExportAdminLedger(currentWorkspace) ||
            chosen.shopId != currentWorkspace.shop.id || chosen.role != currentWorkspace.shop.role
        ) {
            notice = "The export was not written because the selected workspace changed. Please retry."
            failed = true
        } else {
            writing = true
            scope.launch {
                val result = withContext(Dispatchers.IO) {
                    runCatching {
                        val stream = resolver.openOutputStream(uri, "wt")
                            ?: error("Unable to open the selected document.")
                        stream.bufferedWriter(Charsets.UTF_8).use { writer ->
                            writer.write(adminLedgerCsv(chosen.receipts))
                        }
                    }
                }
                writing = false
                failed = result.isFailure
                notice = if (result.isSuccess) {
                    "Saved ${chosen.receipts.size} loaded ledger entries to the selected CSV file."
                } else {
                    "Could not finish writing the CSV. The selected file may be incomplete; please retry."
                }
            }
        }
    }

    Column(
        Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
    ) {
        OutlinedButton(
            onClick = {
                notice = null
                pending = PendingLedgerExport(workspace.shop.id, workspace.shop.role, workspace.receipts.toList())
                try {
                    save.launch("emiguard-ledger-${workspace.today}.csv")
                } catch (_: Exception) {
                    pending = null
                    failed = true
                    notice = "No document save location is available. Please retry."
                }
            },
            enabled = enabled && pending == null && !writing,
            shape = RoundedCornerShape(AdminRadius.md),
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (writing) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                ) {
                    CircularProgressIndicator(Modifier.size(AdminSpacing.lg))
                    Text("Writing ledger CSV…")
                }
            } else Text("Save loaded ledger CSV")
        }
        Text(
            "${workspace.receipts.size} loaded entries · Loan and receipt identifiers, date, amount in paise, mode and reference. Choose where to save.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        notice?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodyMedium,
                color = if (failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
