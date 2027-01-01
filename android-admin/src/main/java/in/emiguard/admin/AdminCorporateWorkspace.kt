package `in`.emiguard.admin

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** Dedicated corporate presentation; operations remain server-authorized and read-only. */
@Composable
internal fun AdminCorporateWorkspace(
    state: AdminState, appearance: AdminAppearance, onAppearanceChange: (AdminAppearance) -> Unit,
    onRefresh: () -> Unit, onOverview: () -> Unit, onPage: (CorporateReadRequest) -> Unit,
    onChangeCompany: () -> Unit, onLogout: () -> Unit,
) {
    val shop = checkNotNull(state.selected)
    var tab by remember(shop.scope) { mutableIntStateOf(0) }
    val sections = CorporateReadSection.entries.filter { it != CorporateReadSection.HISTORY }
    val section = sections.getOrNull(tab - 1)
    var filter by remember(shop.scope, tab) { mutableStateOf(section?.filters?.firstOrNull() ?: "all") }
    var cursors by remember(shop.scope, tab, filter) { mutableStateOf(listOf<String?>(null)) }
    val authorized = shop.canReviewCorporateOverview() && state.authorizedWorkspace() != null
    val request = if (authorized && section != null) CorporateReadRequest(shop.scope, section, filter, cursors.last()) else null
    val evidence = request?.let { state.currentCorporatePage(it) }
    var historyAsset by remember(shop.scope, tab, filter, cursors, evidence?.request) { mutableStateOf<String?>(null) }
    val historyRequest = historyAsset?.let { CorporateReadRequest(shop.scope, CorporateReadSection.HISTORY, assetId = it) }
        ?.takeIf { state.canReadCorporateHistory(it) }
    if (historyRequest != null) {
        val history = state.currentCorporateHistory(historyRequest)
        AlertDialog(
            onDismissRequest = { historyAsset = null },
            title = { Text("Assignment history") },
            text = {
                LazyColumn(Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    item { Text("Latest 50 assignment records; not current device activity.", style = MaterialTheme.typography.bodySmall) }
                    if (state.busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
                    if (history == null && !state.busy) item { Text(state.error ?: "No current result. Retry.") }
                    if (history?.page?.rows?.isEmpty() == true) item { Text("No recorded assignments.") }
                    items(history?.page?.rows.orEmpty(), key = { it.key }) { row ->
                        Text(row.title, style = MaterialTheme.typography.titleSmall)
                        Text(row.detail, style = MaterialTheme.typography.bodySmall)
                        Text(row.status, style = MaterialTheme.typography.labelMedium)
                    }
                }
            },
            confirmButton = { TextButton(onClick = { historyAsset = null }) { Text("Close") } },
            dismissButton = { TextButton(onClick = { onPage(historyRequest) }, enabled = !state.busy) { Text("Refresh") } },
        )
    }
    Scaffold { inset ->
        LazyColumn(
            Modifier.fillMaxSize().padding(inset).safeDrawingPadding(),
            contentPadding = PaddingValues(AdminSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
        ) {
            item {
                Text("FleetAegis Admin", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
                Text(shop.name, style = MaterialTheme.typography.titleLarge)
                Text(shop.scopeLabel(), style = MaterialTheme.typography.bodySmall)
                Text("Corporate workspace · read-only", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    OutlinedButton(onClick = onChangeCompany, enabled = !state.busy) { Text("Switch company") }
                    TextButton(onClick = onLogout, enabled = !state.busy) { Text("Sign out") }
                }
            }
            if (state.busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            state.error?.let { error -> item { Text(error, color = MaterialTheme.colorScheme.error) } }
            if (!authorized) {
                item {
                    Text("Corporate overview unavailable. A verified company-owner workspace is required.")
                    OutlinedButton(onClick = onRefresh, enabled = !state.busy) { Text("Retry workspace") }
                }
            } else {
                item {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                        (listOf("Overview") + sections.map { it.title }).forEachIndexed { index, label ->
                            FilterChip(selected = tab == index, onClick = { tab = index }, label = { Text(label) }, enabled = !state.busy)
                        }
                    }
                }
                if (section == null) {
                    item { AdminCorporateOverviewCard(state.currentCorporateOverview(), state.busy, onOverview) }
                } else if (request != null) {
                    item {
                        Text(section.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                        Text(when(section) {
                            CorporateReadSection.FLEET -> "Assignment and enrollment records, not live device status."
                            CorporateReadSection.COMPLIANCE -> "Latest recorded provider and notice evidence; not proof of current device state."
                            CorporateReadSection.SUPPORT -> "Latest 50 case counts and status/date metadata only. Manage cases in the authorized web workspace."
                            CorporateReadSection.EMPLOYEES -> "Company directory, read-only. Contact details are not displayed."
                            CorporateReadSection.ASSIGNMENTS -> "Currently assigned assets and permitted employee codes; enrollment is recorded evidence."
                            CorporateReadSection.ACTIVITY -> "Latest 30 server-recorded operational events, not live device activity."
                            CorporateReadSection.HISTORY -> "Assignment records."
                        }, style = MaterialTheme.typography.bodySmall)
                        if (section.filters.size > 1) {
                            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                                section.filters.forEach { choice ->
                                    FilterChip(selected = filter == choice, onClick = { filter = choice }, label = { Text(choice.replaceFirstChar { it.uppercase() }) }, enabled = !state.busy)
                                }
                            }
                        }
                        OutlinedButton(onClick = { onPage(request) }, enabled = !state.busy) { Text(if (evidence == null) "Load ${section.title.lowercase()}" else "Refresh") }
                        if (section.paginated) Text("Page ${cursors.size}", style = MaterialTheme.typography.labelMedium)
                        if (evidence == null && !state.busy) Text("No current result. Load this page or retry.", style = MaterialTheme.typography.bodySmall)
                        evidence?.let { Text("Received: ${it.receivedAt}", style = MaterialTheme.typography.labelSmall) }
                    }
                    if (evidence?.page?.rows?.isEmpty() == true) item { Text("No matching records.") }
                    items(evidence?.page?.rows.orEmpty(), key = { it.key }) { row ->
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                                Text(row.title, style = MaterialTheme.typography.titleMedium)
                                Text(row.detail, style = MaterialTheme.typography.bodySmall)
                                Text(row.status, style = MaterialTheme.typography.labelLarge)
                                row.assetId?.let { id ->
                                    val next = CorporateReadRequest(shop.scope, CorporateReadSection.HISTORY, assetId = id)
                                    OutlinedButton(onClick = { historyAsset = id; onPage(next) },
                                        enabled = !state.busy && state.canReadCorporateHistory(next)) { Text("Assignment history") }
                                }
                            }
                        }
                    }
                    if (section.paginated) item {
                        Row(horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                            OutlinedButton(onClick = {
                                val previous = cursors.dropLast(1)
                                cursors = previous
                                onPage(request.copy(after = previous.last()))
                            }, enabled = !state.busy && cursors.size > 1) { Text("Previous") }
                            OutlinedButton(onClick = {
                                evidence?.page?.next?.let { next ->
                                    cursors = cursors + next
                                    onPage(request.copy(after = next))
                                }
                            }, enabled = !state.busy && evidence?.page?.next != null) { Text("Next") }
                        }
                    }
                }
            }
            item {
                Text("Appearance", style = MaterialTheme.typography.titleMedium)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    AdminAppearance.entries.forEach { option ->
                        FilterChip(selected = option == appearance, onClick = { onAppearanceChange(option) }, label = { Text(option.name.lowercase().replaceFirstChar { it.uppercase() }) })
                    }
                }
            }
        }
    }
}
