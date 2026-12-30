package `in`.emiguard.admin

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.Instant

internal fun Shop.canReviewCorporateOverview(): Boolean =
    branch == null && role == "owner" && managementMode == "corporate_mdm"

internal val corporateOverviewFieldNames = listOf(
    "asset_read", "employee_read", "assets", "assigned", "enrolled", "pending_enrollment", "employees",
)
internal data class AdminCorporateOverview(
    val scope: AdminWorkspaceScope,
    val assets: Long?, val assigned: Long?, val enrolled: Long?, val pending: Long?, val employees: Long?,
)
internal data class AdminCorporateEvidence(val overview: AdminCorporateOverview, val receivedAt: Instant)

/** Only server-authorized aggregate counts; no individual employee or device information. */
internal fun corporateOverviewFromFields(scope: AdminWorkspaceScope, values: Map<String, Any?>): AdminCorporateOverview {
    fun count(name: String, permitted: Boolean): Long? =
        if (!permitted) null else when (val value = values[name]) {
            is Long -> value.takeIf { it >= 0 }
            is Int -> value.toLong().takeIf { it >= 0 }
            else -> null
        }
    val assetRead = values["asset_read"] == true
    val employeeRead = values["employee_read"] == true
    return AdminCorporateOverview(scope, count("assets", assetRead), count("assigned", assetRead),
        count("enrolled", assetRead), count("pending_enrollment", assetRead), count("employees", employeeRead))
}

internal fun AdminState.currentCorporateOverview(): AdminCorporateEvidence? =
    selected?.takeIf { it.canReviewCorporateOverview() && authorizedWorkspace() != null }
        ?.let { shop -> corporateOverview?.takeIf { it.overview.scope == shop.scope } }

@Composable
internal fun AdminCorporateOverviewCard(evidence: AdminCorporateEvidence?, busy: Boolean, onLoad: () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(AdminSpacing.lg), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
            Text("Company fleet overview", style = MaterialTheme.typography.titleLarge)
            Text("Read-only company totals, as permitted by your enterprise role. No employee or device-level records.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (evidence != null) {
                val overview = evidence.overview
                listOf("Assets" to overview.assets, "Active assignments" to overview.assigned,
                    "Enrolled devices" to overview.enrolled, "Pending enrollment" to overview.pending,
                    "Active employees" to overview.employees).forEach { (title, count) ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(title, modifier = Modifier.weight(1f))
                        Text(count?.toString() ?: "Unavailable")
                    }
                }
                Text("Received: ${evidence.receivedAt} · Not live device status",
                    style = MaterialTheme.typography.labelSmall)
            } else Text("Load the current authorized summary.", style = MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick = onLoad, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text(if (evidence == null) "Load company overview" else "Refresh company overview")
            }
        }
    }
}
