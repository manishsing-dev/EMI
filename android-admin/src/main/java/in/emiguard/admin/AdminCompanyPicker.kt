package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

private const val WORKSPACE_PAGE_SIZE = 30

/** Only presents memberships returned by the existing authenticated API. */
@Composable
internal fun AdminCompanyPicker(
    shops: List<Shop>,
    busy: Boolean,
    onSelect: (Shop) -> Unit,
    onReload: () -> Unit,
    onSignOut: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var visible by remember(query, shops) { mutableIntStateOf(WORKSPACE_PAGE_SIZE) }
    val all = remember(shops) { adminWorkspaceChoices(shops) }
    val matches = remember(shops, query) { adminWorkspaceChoices(shops, query) }.choices
    val duplicateNames = remember(all) {
        all.choices.groupBy { it.name.trim().lowercase() }.filterValues { rows ->
            rows.map { it.id }.distinct().size > 1
        }.keys
    }
    val tokens = adminTokens()

    Text("Company workspaces", style = MaterialTheme.typography.titleLarge)
    Text("Choose the exact company, branch and access role. Switching clears the previous workspace.",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    OutlinedTextField(query, { query = it }, label = { Text("Search company, branch or role") },
        singleLine = true, enabled = !busy, modifier = Modifier.fillMaxWidth())
    Text("${matches.size} matching · ${all.choices.size} available", style = MaterialTheme.typography.labelMedium)
    if (all.ambiguous > 0) {
        Text("${all.ambiguous} workspace scope(s) have inconsistent membership details. Reload or contact your administrator.",
            color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }
    if (matches.isEmpty() && !busy) {
        Text(if (all.choices.isEmpty()) "No active workspaces are available." else "No workspaces match your search.",
            style = MaterialTheme.typography.bodySmall)
    }
    matches.take(visible).forEach { shop ->
        key(shop.scope) {
            Surface(shape = RoundedCornerShape(AdminRadius.md), color = tokens.subtleSurface,
                border = BorderStroke(1.dp, tokens.border),
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(AdminRadius.md))
                    .clickable(enabled = !busy, role = Role.Button) { onSelect(shop) }) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(shop.name, style = MaterialTheme.typography.titleMedium)
                    Text(shop.scopeLabel() + if (shop.managementMode == "corporate_mdm") " · Enterprise" else "", style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (shop.name.trim().lowercase() in duplicateNames) {
                        Text("Company ID: ${shop.id}", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
    if (visible < matches.size) {
        OutlinedButton({ visible += WORKSPACE_PAGE_SIZE }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text("Show more workspaces")
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextButton(onReload, enabled = !busy) { Text("Reload access") }
        TextButton(onSignOut, enabled = !busy) { Text("Sign out") }
    }
}
