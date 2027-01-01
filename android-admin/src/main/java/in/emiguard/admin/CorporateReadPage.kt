package `in`.emiguard.admin

import java.time.Instant

internal enum class CorporateReadSection(val title: String, val limit: Int, val filters: Set<String>, val paginated: Boolean = true) {
    FLEET("Fleet", 25, setOf("all", "assigned", "available", "reserved", "bound", "expired")),
    COMPLIANCE("Compliance", 50, setOf("all", "exceptions")),
    SUPPORT("Support", 50, setOf("all"), false),
    EMPLOYEES("Employees", 50, setOf("all", "active", "offboarded")),
    ASSIGNMENTS("Assignments", 25, setOf("assigned")),
    ACTIVITY("Activity", 30, setOf("all"), false),
    HISTORY("Assignment history", 50, setOf("all"), false),
}
internal data class CorporateReadRequest(val scope: AdminWorkspaceScope, val section: CorporateReadSection,
                                        val filter: String = "all", val after: String? = null, val assetId: String? = null) {
    init {
        require(scope.company.isNotBlank() && scope.role == "owner" && scope.branch == null)
        require(filter in section.filters && (after == null || after.isNotBlank() && after.length <= 100))
        require(section.paginated || after == null)
        require((section == CorporateReadSection.HISTORY) == (assetId != null))
        require(assetId == null || corporateUuid(assetId))
    }
}
internal data class CorporateReadRow(val key: String, val title: String, val detail: String, val status: String, val assetId: String? = null)
internal data class CorporateReadPage(val rows: List<CorporateReadRow>, val next: String? = null)
internal data class CorporateReadEvidence(val request: CorporateReadRequest, val page: CorporateReadPage, val receivedAt: Instant)

internal fun AdminState.currentCorporatePage(request: CorporateReadRequest): CorporateReadEvidence? =
    selected?.takeIf { it.canReviewCorporateOverview() && authorizedWorkspace() != null && it.scope == request.scope }
        ?.let { corporatePage?.takeIf { it.request == request } }

private fun corporateUuid(value: String) = Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}").matches(value)
private fun corporateDate(value: String): Instant = Instant.parse(value)
internal fun AdminState.currentCorporateHistory(request: CorporateReadRequest): CorporateReadEvidence? =
    selected?.takeIf { it.canReviewCorporateOverview() && authorizedWorkspace() != null && it.scope == request.scope }
        ?.let { corporateHistory?.takeIf { it.request == request && canReadCorporateHistory(request) } }
internal fun AdminState.canReadCorporateHistory(request: CorporateReadRequest): Boolean =
    request.section == CorporateReadSection.HISTORY && corporatePage?.let { evidence ->
        evidence.request.section == CorporateReadSection.ASSIGNMENTS &&
        currentCorporatePage(evidence.request) != null && evidence.request.scope == request.scope &&
        evidence.page.rows.any { it.assetId == request.assetId }
    } == true

/** Minimal projection: employee codes are retained only for permitted directory/assignment screens.
 * No contact fields, support subjects/messages, audit resource IDs, or employee UUIDs displayed. */
internal fun projectCorporateReadPage(request: CorporateReadRequest, data: List<Map<String, Any?>>): CorporateReadPage {
    val section = request.section
    require(data.size <= section.limit + if (section.paginated) 1 else 0)
    fun Map<String, Any?>.text(name: String, max: Int = 160): String =
        (get(name) as? String)?.takeIf { it.isNotBlank() && it.length <= max } ?: error("Invalid corporate response")
    if (section == CorporateReadSection.SUPPORT) {
        val seen = mutableSetOf<String>()
        val statuses = data.mapIndexed { index, row ->
            require(row.text("company_id", 36).equals(request.scope.company, ignoreCase = true))
            require(seen.add(row.text("id", 36)))
            val status = row.text("state", 20).also { state -> require(state in setOf("open", "resolved")) }
            val date = corporateDate(row.text("updated_at", 50))
            CorporateReadRow("case-$index", "Case ${index + 1}", "Updated: $date", status)
        }
        return CorporateReadPage(listOf(
            CorporateReadRow("open", "Open cases", "Latest authorized case list (up to 50)", statuses.count { it.status == "open" }.toString()),
            CorporateReadRow("resolved", "Resolved cases", "Latest authorized case list (up to 50)", statuses.count { it.status == "resolved" }.toString()),
        ) + statuses)
    }
    if (section == CorporateReadSection.ACTIVITY) {
        val seen = mutableSetOf<String>()
        var previous = Instant.MAX
        return CorporateReadPage(data.mapIndexed { index, row ->
            require(seen.add(row.text("id", 36)))
            val action = row.text("action", 80)
            require(action.matches(Regex("[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*){1,3}")))
            val occurred = corporateDate(row.text("occurred_at", 50))
            require(occurred <= previous); previous = occurred
            CorporateReadRow("activity-$index", action.replace('.', ' '), occurred.toString(), "Recorded")
        })
    }
    if (section == CorporateReadSection.HISTORY) {
        var previous = Instant.MAX
        return CorporateReadPage(data.mapIndexed { index, row ->
            val assigned = corporateDate(row.text("assigned_at", 50))
            require(row.containsKey("returned_at"))
            val returned = row["returned_at"]?.let { corporateDate(it as? String ?: error("Invalid return date")) }
            require(assigned <= previous && (returned == null || returned >= assigned)); previous = assigned
            CorporateReadRow("history-$index", row.text("employee_code", 100), "Assigned: $assigned" + (returned?.let { " · Returned: $it" } ?: ""), if (returned == null) "No return recorded" else "Returned")
        })
    }
    val seen = mutableSetOf<String>()
    val rows = data.map { row ->
        val tag = row.text(if (section == CorporateReadSection.EMPLOYEES) "employee_code" else "asset_tag", 100)
        require(seen.add(tag) && tag != request.after)
        when (section) {
            CorporateReadSection.FLEET -> {
                val assigned = row["assigned"] as? Boolean ?: error("Invalid assignment state")
                val enrollment = row.text("enrollment", 30).also { require(it in setOf("inventory", "reserved", "bound", "expired")) }
                CorporateReadRow(tag, row.text("display_name"), tag + " · " + if (assigned) "Assigned" else "Unassigned", enrollment)
            }
            CorporateReadSection.COMPLIANCE -> CorporateReadRow(tag, row.text("device_name"),
                tag + " · " + row.text("enrollment", 50) + " · Notice " + row.text("acknowledgement", 50),
                row.text("provider_status", 50))
            CorporateReadSection.EMPLOYEES -> {
                val active = row["active"] as? Boolean ?: error("Invalid employee status")
                CorporateReadRow(tag, row.text("name"), tag, if (active) "Active" else "Offboarded")
            }
            CorporateReadSection.ASSIGNMENTS -> {
                require(row["assigned"] == true)
                val assetId = row.text("id", 36).also { require(corporateUuid(it)) }
                val code = row["employee_code"]?.let { row.text("employee_code", 100) } ?: "Employee code unavailable"
                val enrollment = row.text("enrollment", 30).also { require(it in setOf("inventory", "reserved", "bound", "expired")) }
                CorporateReadRow(tag, row.text("display_name"), "$tag · $code", enrollment, assetId)
            }
            else -> error("Unexpected section")
        }
    }
    return CorporateReadPage(rows.take(section.limit), if (section.paginated && rows.size > section.limit) rows[section.limit - 1].key else null)
}
