package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class CorporateReadExtensionTest {
    private val company = Shop("company-a", "Synthetic", "owner", managementMode = "corporate_mdm")
    private val asset = "11111111-1111-1111-1111-111111111111"
    private val assignment = CorporateReadRequest(company.scope, CorporateReadSection.ASSIGNMENTS, "assigned")
    private val history = CorporateReadRequest(company.scope, CorporateReadSection.HISTORY, assetId = asset)
    private val day = "2026-01-01T00:00:00Z"
    private val newer = "2026-01-02T00:00:00Z"
    @Test fun directoryRetainsNoContactDetailsAndPaginatesByCode() {
        val request = CorporateReadRequest(company.scope, CorporateReadSection.EMPLOYEES)
        val data = (1..51).map { mapOf("employee_code" to "SYN-$it", "name" to "Fixture $it", "active" to true, "phone" to "private") }
        val result = projectCorporateReadPage(request, data)
        assertEquals(50, result.rows.size)
        assertEquals("SYN-50", result.next)
        assertFalse(result.toString().contains("private"))
    }
    @Test fun assignmentHistoryOnlyForCurrentAuthorizedAsset() {
        val page = projectCorporateReadPage(assignment, listOf(mapOf("asset_tag" to "SYN-A", "id" to asset,
            "display_name" to "Fixture", "assigned" to true, "employee_code" to "SYN-1", "enrollment" to "bound")))
        val workspace = Workspace(company, emptyList(), emptyList(), emptyList(), emptyList(), null, false)
        val state = AdminState(true, verified = true, selected = company, workspace = workspace,
            corporatePage = CorporateReadEvidence(assignment, page, Instant.EPOCH))
        assertTrue(state.canReadCorporateHistory(history))
        assertFalse(state.canReadCorporateHistory(history.copy(assetId = "22222222-2222-2222-2222-222222222222")))
        assertFalse(state.copy(verified = false).canReadCorporateHistory(history))
        assertFalse(state.withoutWorkspace().canReadCorporateHistory(history))
    }
    @Test fun historyRejectsInvalidChronologyAndNullIsNotReturned() {
        val row = mapOf("employee_code" to "SYN-1", "assigned_at" to day, "returned_at" to null)
        assertTrue(runCatching { projectCorporateReadPage(history, listOf(row - "returned_at")) }.isFailure)
        assertEquals("No return recorded", projectCorporateReadPage(history, listOf(row)).rows.single().status)
        assertEquals("Returned", projectCorporateReadPage(history, listOf(row + ("returned_at" to newer))).rows.single().status)
        assertTrue(runCatching { projectCorporateReadPage(history, listOf(row, row + ("assigned_at" to newer))) }.isFailure)
        assertTrue(runCatching { projectCorporateReadPage(history, listOf(row + ("assigned_at" to newer) + ("returned_at" to day))) }.isFailure)
    }
    @Test fun auditAndSupportAreBoundedAndExcludePrivateMetadata() {
        val activity = CorporateReadRequest(company.scope, CorporateReadSection.ACTIVITY)
        val row = mapOf("id" to "event", "resource_id" to "private", "action" to "policy.publish", "occurred_at" to day)
        val result = projectCorporateReadPage(activity, listOf(row))
        assertEquals("policy publish", result.rows.single().title)
        assertFalse(result.toString().contains("private"))
        assertTrue(runCatching { projectCorporateReadPage(activity, listOf(row + ("action" to "private text"))) }.isFailure)
        val support = CorporateReadRequest(company.scope, CorporateReadSection.SUPPORT)
        val ticket = mapOf("id" to "case", "company_id" to company.id, "subject" to "private", "state" to "open", "updated_at" to day)
        val tickets = projectCorporateReadPage(support, listOf(ticket))
        assertEquals(3, tickets.rows.size)
        assertEquals("open", tickets.rows.last().status)
        assertFalse(tickets.toString().contains("private"))
    }
}
