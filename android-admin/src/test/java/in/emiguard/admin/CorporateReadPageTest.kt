package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test

class CorporateReadPageTest {
    private val company = Shop("company-a", "Synthetic", "owner", managementMode = "corporate_mdm")
    private val fleet = CorporateReadRequest(company.scope, CorporateReadSection.FLEET)
    private fun asset(n: Int) = mapOf("asset_tag" to "F-$n", "display_name" to "Fixture $n",
        "assigned" to true, "enrollment" to "bound", "employee_code" to "private")
    @Test fun pageUsesExactBoundaryAndMinimalProjection() {
        val page = projectCorporateReadPage(fleet, (1..26).map(::asset))
        assertEquals(25, page.rows.size)
        assertEquals("F-25", page.next)
        assertFalse(page.rows.toString().contains("private"))
        assertNull(projectCorporateReadPage(fleet, listOf(asset(1))).next)
    }
    @Test fun rejectMalformedOrDuplicateRows() {
        assertTrue(runCatching { projectCorporateReadPage(fleet, listOf(asset(1), asset(1))) }.isFailure)
        assertTrue(runCatching { projectCorporateReadPage(fleet, listOf(asset(1) + ("assigned" to "yes"))) }.isFailure)
        assertTrue(runCatching { projectCorporateReadPage(fleet, (1..27).map(::asset)) }.isFailure)
    }
    @Test fun supportIsOnlyAggregateAndRejectsForeignScope() {
        val request = CorporateReadRequest(company.scope, CorporateReadSection.SUPPORT)
        val row = mapOf("company_id" to "company-a", "id" to "case-1", "state" to "open", "subject" to "private", "updated_at" to "2026-01-01T00:00:00Z")
        val page = projectCorporateReadPage(request, listOf(row))
        assertEquals("1", page.rows.first().status)
        assertFalse(page.toString().contains("private"))
        assertTrue(runCatching { projectCorporateReadPage(request, listOf(row + ("company_id" to "company-b"))) }.isFailure)
    }
    @Test fun evidenceCannotCrossCompanyRoleOrFilter() {
        val evidence = CorporateReadEvidence(fleet, projectCorporateReadPage(fleet, listOf(asset(1))), java.time.Instant.EPOCH)
        val workspace = Workspace(company, emptyList(), emptyList(), emptyList(), emptyList(), null, false)
        val state = AdminState(true, verified = true, selected = company, workspace = workspace, corporatePage = evidence)
        assertEquals(evidence, state.currentCorporatePage(fleet))
        assertNull(state.copy(verified = false).currentCorporatePage(fleet))
        assertNull(state.copy(selected = company.copy(id = "company-b")).currentCorporatePage(fleet))
        assertNull(state.currentCorporatePage(fleet.copy(filter = "assigned")))
        assertNull(state.withoutWorkspace().corporatePage)
    }
}
