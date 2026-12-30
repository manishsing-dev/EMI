package `in`.emiguard.admin

import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class AdminCorporateOverviewTest {
    private val company = Shop("company", "Fixture", "owner", managementMode = "corporate_mdm")
    @Test fun onlyExplicitCompanyOwnerWorkspaceOffersReadOnlySummary() {
        assertTrue(company.canReviewCorporateOverview())
        assertFalse(company.copy(managementMode = null).canReviewCorporateOverview())
        assertFalse(company.copy(managementMode = "emi_financing").canReviewCorporateOverview())
        assertFalse(company.copy(role = "cashier").canReviewCorporateOverview())
        assertFalse(company.copy(branch = "HQ").canReviewCorporateOverview())
        assertFalse(company.copy(managementMode = "CORPORATE_MDM").canReviewCorporateOverview())
    }
    @Test fun onlyExplicitPermissionAndNonnegativeWholeCountsAreDisplayed() {
        val result = corporateOverviewFromFields(company.scope, mapOf("asset_read" to true, "employee_read" to false,
            "assets" to 0, "assigned" to 5L, "enrolled" to -1, "pending_enrollment" to "5", "employees" to 100))
        assertEquals(0L, result.assets)
        assertEquals(5L, result.assigned)
        assertNull(result.enrolled)
        assertNull(result.pending)
        assertNull(result.employees)
        assertNull(corporateOverviewFromFields(company.scope, mapOf("asset_read" to "true", "assets" to 9)).assets)
        assertNull(corporateOverviewFromFields(company.scope, mapOf("asset_read" to true, "assets" to 1.5)).assets)
        assertEquals(12L, corporateOverviewFromFields(company.scope, mapOf("employee_read" to true, "employees" to 12)).employees)
    }
    @Test fun companySummaryNeverSurvivesScopeChangeOrUnverifiedWorkspace() {
        val overview = corporateOverviewFromFields(company.scope, mapOf("asset_read" to true, "assets" to 4))
        val evidence = AdminCorporateEvidence(overview, Instant.EPOCH)
        val workspace = Workspace(company, emptyList(), emptyList(), emptyList(), emptyList(), null, false)
        val state = AdminState(configured = true, verified = true, selected = company, workspace = workspace, corporateOverview = evidence)
        assertEquals(evidence, state.currentCorporateOverview())
        assertNull(state.copy(selected = company.copy(id = "other")).currentCorporateOverview())
        assertNull(state.copy(selected = company.copy(role = "cashier")).currentCorporateOverview())
        assertNull(state.copy(selected = company.copy(managementMode = null)).currentCorporateOverview())
        assertNull(state.copy(verified = false).currentCorporateOverview())
        assertNull(state.withoutWorkspace(selected = company).corporateOverview)
    }
}
