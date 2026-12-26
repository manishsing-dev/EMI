package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

internal data class AdminDispute(
    val id: String,
    val loanId: String,
    val reason: String,
    val opened: String,
    val resolution: String,
) {
    val isOpen: Boolean get() = resolution.isBlank()
}

private fun disputeDate(value: String): String =
    runCatching {
        OffsetDateTime.parse(value).atZoneSameInstant(ZoneId.of("Asia/Kolkata"))
            .format(DateTimeFormatter.ofPattern("dd MMM yyyy, h:mm a", Locale.ENGLISH)) + " IST"
    }.getOrElse { value }

private fun Agreement.disputeLabel(): String =
    listOf(name, model, branch).filter { it.isNotBlank() }.joinToString(" · ")

@Composable
private fun DisputeNotice(title: String, detail: String) {
    val tokens = adminTokens()
    Surface(
        shape = RoundedCornerShape(AdminRadius.md),
        border = BorderStroke(1.dp, tokens.border),
        color = tokens.subtleSurface,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
internal fun AdminDisputesPanel(
    workspace: Workspace,
    owner: Boolean,
    busy: Boolean,
    error: String?,
    onOpen: (Agreement, String) -> Unit,
    onResolve: (AdminDispute, String) -> Unit,
) {
    if (workspace.shop.branch != null || !workspace.canSeeAgreements) {
        DisputeNotice("Dispute register unavailable", "This session does not have access to the shop's full dispute register.")
        return
    }
    val canManage = owner && workspace.shop.role == "owner"
    val loans = workspace.agreements.associateBy { it.id }
    val disputes = workspace.disputes
    val opened = disputes.count { it.isOpen }
    var query by rememberSaveable(workspace.shop.id) { mutableStateOf("") }
    var filter by rememberSaveable(workspace.shop.id) { mutableStateOf("All") }
    var openForm by rememberSaveable(workspace.shop.id) { mutableStateOf(false) }
    var resolveId by rememberSaveable(workspace.shop.id) { mutableStateOf<String?>(null) }
    var visibleLimit by rememberSaveable(workspace.shop.id, query, filter) { mutableStateOf(30) }
    val needle = query.trim()
    val visible = disputes.filter { row ->
        val loan = loans[row.loanId]
        val matchesStatus = when (filter) {
            "Open" -> row.isOpen
            "Resolved" -> !row.isOpen
            else -> true
        }
        matchesStatus && (needle.isEmpty() || listOf(
            loan?.name.orEmpty(), loan?.model.orEmpty(), row.loanId, row.id, row.reason, row.resolution,
        ).any { it.contains(needle, ignoreCase = true) })
    }.sortedByDescending { it.opened }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
            Text("Disputes", style = MaterialTheme.typography.titleLarge)
            Text(
                "Open cases pause collections for review. Resolving a case does not prove device release.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            DisputeMetric("Open", opened, Modifier.weight(1f))
            DisputeMetric("Resolved", disputes.size - opened, Modifier.weight(1f))
        }
        if (canManage) {
            Button(
                onClick = { openForm = true },
                enabled = !busy && workspace.agreements.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                shape = RoundedCornerShape(AdminRadius.md),
            ) { Text("Open a dispute") }
        }
        if (!error.isNullOrBlank()) DisputeNotice("Needs attention", error)
        OutlinedTextField(
            value = query,
            onValueChange = { query = it.take(200) },
            label = { Text("Search disputes") },
            placeholder = { Text("Customer, agreement, reason") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(AdminRadius.md),
        )
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
        ) {
            listOf("All", "Open", "Resolved").forEach { status ->
                FilterChip(
                    selected = filter == status,
                    onClick = { filter = status },
                    label = { Text(status) },
                    modifier = Modifier.heightIn(min = 48.dp),
                )
            }
        }
        Text(
            "Showing ${minOf(visibleLimit, visible.size)} of ${visible.size} matches · ${disputes.size} loaded",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (visible.isEmpty()) {
            DisputeNotice(
                if (disputes.isEmpty()) "No disputes in this register" else "No matching disputes",
                if (disputes.isEmpty()) "Cases from the current shop snapshot appear here." else "Try another search or status filter.",
            )
        } else {
            visible.take(visibleLimit).forEach { dispute ->
                key(dispute.id) {
                    DisputeCard(dispute, loans[dispute.loanId], canManage, busy) { resolveId = dispute.id }
                }
            }
            if (visibleLimit < visible.size) {
                OutlinedButton(
                    onClick = { visibleLimit += 30 },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    shape = RoundedCornerShape(AdminRadius.md),
                ) { Text("Show more disputes") }
            }
        }
    }

    if (canManage && openForm) {
        DisputeActionSheet(
            workspace = workspace,
            caseId = null,
            busy = busy,
            error = error,
            onDismiss = { openForm = false },
            onOpen = onOpen,
            onResolve = onResolve,
        )
    }
    if (canManage && resolveId != null) {
        DisputeActionSheet(
            workspace = workspace,
            caseId = resolveId,
            busy = busy,
            error = error,
            onDismiss = { resolveId = null },
            onOpen = onOpen,
            onResolve = onResolve,
        )
    }
}

@Composable
private fun DisputeMetric(label: String, value: Int, modifier: Modifier = Modifier) {
    val tokens = adminTokens()
    Surface(
        modifier = modifier,
        color = tokens.subtleSurface,
        border = BorderStroke(1.dp, tokens.border),
        shape = RoundedCornerShape(AdminRadius.md),
    ) {
        Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value.toString(), style = MaterialTheme.typography.titleLarge)
        }
    }
}

@Composable
private fun DisputeCard(
    dispute: AdminDispute,
    agreement: Agreement?,
    canManage: Boolean,
    busy: Boolean,
    onResolve: () -> Unit,
) {
    val tokens = adminTokens()
    Surface(
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
        shape = RoundedCornerShape(AdminRadius.lg),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                verticalAlignment = Alignment.Top,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                    Text(agreement?.name?.takeIf { it.isNotBlank() } ?: "Agreement ${dispute.loanId.take(8)}", style = MaterialTheme.typography.titleMedium)
                    if (agreement != null) {
                        Text(
                            listOf(agreement.model, agreement.branch, "Ref ${agreement.id.take(8)}").filter { it.isNotBlank() }.joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Surface(
                    color = if (dispute.isOpen) tokens.warningSoft else tokens.successSoft,
                    shape = RoundedCornerShape(AdminRadius.pill),
                ) {
                    Text(
                        if (dispute.isOpen) "Open" else "Resolved",
                        color = if (dispute.isOpen) tokens.warning else tokens.success,
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(horizontal = AdminSpacing.sm, vertical = AdminSpacing.xs),
                    )
                }
            }
            if (dispute.opened.isNotBlank()) Text(
                "Opened ${disputeDate(dispute.opened)}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text("Reason", style = MaterialTheme.typography.labelLarge)
            Text(dispute.reason, style = MaterialTheme.typography.bodyMedium)
            if (!dispute.isOpen) {
                Text("Resolution", style = MaterialTheme.typography.labelLarge)
                Text(dispute.resolution, style = MaterialTheme.typography.bodyMedium)
            }
            if (canManage && dispute.isOpen) {
                OutlinedButton(
                    onClick = onResolve,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    shape = RoundedCornerShape(AdminRadius.md),
                ) { Text("Review and resolve") }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DisputeActionSheet(
    workspace: Workspace,
    caseId: String?,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onOpen: (Agreement, String) -> Unit,
    onResolve: (AdminDispute, String) -> Unit,
) {
    val resolving = caseId != null
    val dispute = workspace.disputes.singleOrNull { it.id == caseId }
    var agreementId by rememberSaveable(caseId) { mutableStateOf("") }
    var agreementQuery by rememberSaveable(caseId) { mutableStateOf("") }
    var note by rememberSaveable(caseId) { mutableStateOf("") }
    var confirmed by rememberSaveable(caseId) { mutableStateOf(false) }
    var submitted by rememberSaveable(caseId) { mutableStateOf(false) }
    var baseline by rememberSaveable(caseId) { mutableStateOf(arrayListOf<String>()) }
    val targetLoanId = if (resolving) dispute?.loanId else agreementId
    val agreement = workspace.agreements.singleOrNull { it.id == targetLoanId }
    val available = if (resolving) dispute?.isOpen == true else agreement != null
    val editable = !busy && !submitted
    val currentBusy by rememberUpdatedState(busy)
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { it != SheetValue.Hidden || !currentBusy },
    )

    // Close only when the refreshed authorized snapshot confirms this exact change.
    LaunchedEffect(workspace.disputes, submitted, busy) {
        if (submitted && !busy) {
            val recorded = if (resolving) dispute != null && !dispute.isOpen && dispute.resolution == note.trim()
            else workspace.disputes.any {
                it.id !in baseline && it.loanId == agreementId && it.reason == note.trim() && it.isOpen
            }
            if (recorded) onDismiss()
        }
    }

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
            Text(if (resolving) "Resolve dispute" else "Open dispute", style = MaterialTheme.typography.titleLarge)
            if (resolving) {
                DisputeNotice(
                    agreement?.disputeLabel()?.ifBlank { "Agreement ${dispute?.loanId?.take(8).orEmpty()}" }
                        ?: "Agreement ${dispute?.loanId?.take(8).orEmpty()}",
                    "Case ${caseId?.take(8).orEmpty()} · ${dispute?.reason.orEmpty()}",
                )
                if (dispute == null || !dispute.isOpen) {
                    DisputeNotice("Case is no longer open", "Review the register for its current recorded status before taking any further action.")
                }
                Text(
                    "The resolution is recorded in the register. Collections remain paused if another open dispute exists.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                DisputeNotice("Select the exact agreement", "Opening a dispute pauses collections while the case is reviewed.")
                if (agreement != null) {
                    DisputeNotice("Selected agreement", "${agreement.disputeLabel()} · Ref ${agreement.id.take(8)}")
                }
                OutlinedTextField(
                    value = agreementQuery,
                    onValueChange = { agreementQuery = it.take(200) },
                    enabled = editable,
                    label = { Text("Find an agreement") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(AdminRadius.md),
                )
                val matching = workspace.agreements.filter {
                    val needle = agreementQuery.trim()
                    needle.isEmpty() || listOf(it.id, it.name, it.model, it.branch).any { field -> field.contains(needle, ignoreCase = true) }
                }
                Column(Modifier.fillMaxWidth().selectableGroup(), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                    matching.take(12).forEach { row ->
                        key(row.id) {
                            Surface(
                                shape = RoundedCornerShape(AdminRadius.md),
                                color = if (agreementId == row.id) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, adminTokens().border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                        .selectable(selected = agreementId == row.id, enabled = editable, role = Role.RadioButton, onClick = {
                                            agreementId = row.id
                                            confirmed = false
                                        })
                                        .padding(AdminSpacing.sm),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                                ) {
                                    RadioButton(selected = agreementId == row.id, onClick = null, enabled = editable)
                                    Column(Modifier.weight(1f)) {
                                        Text(row.disputeLabel().ifBlank { "Agreement" }, style = MaterialTheme.typography.bodyMedium)
                                        Text("Ref ${row.id.take(8)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                    if (matching.size > 12) Text("Showing 12 of ${matching.size} matches. Narrow the search to find another agreement.", style = MaterialTheme.typography.bodySmall)
                    if (matching.isEmpty()) Text("No loaded agreements match this search.", style = MaterialTheme.typography.bodySmall)
                }
            }
            OutlinedTextField(
                value = note,
                onValueChange = { note = it.take(500); confirmed = false },
                enabled = editable && available,
                label = { Text(if (resolving) "Resolution details" else "Dispute reason") },
                supportingText = { Text("Required, up to 500 characters.") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AdminRadius.md),
            )
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    .toggleable(value = confirmed, enabled = editable && available, role = Role.Checkbox, onValueChange = { confirmed = it }),
                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(checked = confirmed, onCheckedChange = null, enabled = editable && available)
                Text(
                    if (resolving) "I confirm these resolution details are correct for this open case."
                    else "I confirm the selected agreement and dispute reason are correct.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (submitted) DisputeNotice(
                "Verify the register",
                if (!error.isNullOrBlank()) "$error\nRefresh the register before another attempt to avoid duplicate cases."
                else "Waiting for the updated register to confirm this request.",
            ) else if (!error.isNullOrBlank()) DisputeNotice("Needs attention", error)

            Button(
                enabled = editable && available && confirmed && note.isNotBlank(),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                shape = RoundedCornerShape(AdminRadius.md),
                onClick = {
                    if (editable && available && confirmed && note.isNotBlank()) {
                        baseline = ArrayList(workspace.disputes.map { it.id })
                        submitted = true
                        if (resolving) dispute?.takeIf { it.isOpen }?.let { onResolve(it, note.trim()) }
                        else agreement?.let { onOpen(it, note.trim()) }
                    }
                },
            ) {
                Text(when {
                    busy -> "Submitting…"
                    submitted -> "Awaiting confirmation"
                    resolving -> "Confirm resolution"
                    else -> "Submit dispute"
                })
            }
            OutlinedButton(
                onClick = onDismiss,
                enabled = !busy,
                shape = RoundedCornerShape(AdminRadius.md),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(if (submitted) "Close and review register" else "Cancel") }
        }
    }
}
