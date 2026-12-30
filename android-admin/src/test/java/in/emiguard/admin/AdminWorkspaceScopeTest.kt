package `in`.emiguard.admin

import java.time.Instant
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class AdminWorkspaceScopeTest {
    private val a = Shop("company-a", "Jewels", "owner")
    private val b = Shop("company-b", "Jewels", "cashier")
    private val branch = a.copy(branch = "North Wing", role = "clerk")
    private val snapshot = Workspace(a, emptyList(), emptyList(), emptyList(), emptyList(), LocalDate.of(2026, 12, 30), true)

    @Test fun companyBranchAndRoleJointlyIdentifySelection() {
        assertEquals(3, setOf(a.scope, b.scope, branch.scope).size)
        assertNotEquals(a.scope, a.copy(role = "cashier").scope)
        assertEquals("Company · owner", a.scopeLabel())
        assertEquals("Branch · North Wing · clerk", branch.scopeLabel())
    }

    @Test fun searchSupportsMultipleWordsAndPreservesExactMembership() {
        val shops = listOf(b, branch, a)
        assertEquals(listOf(a, branch, b), adminWorkspaceChoices(shops).choices)
        assertEquals(listOf(branch), adminWorkspaceChoices(shops, "  jewels   north CLERK ").choices)
        assertEquals(listOf(b), adminWorkspaceChoices(shops, "company-b").choices)
        assertTrue(adminWorkspaceChoices(shops, "nonexistent").choices.isEmpty())
        assertEquals(listOf(a, branch, b), adminWorkspaceChoices(shops, " ").choices)
    }

    @Test fun duplicateScopesAreDeduplicatedOnlyWhenTheirMetadataAgrees() {
        val result = adminWorkspaceChoices(listOf(a, a, b, b.copy(name = "Conflicting company"), branch,
            a.copy(id = ""), a.copy(branch = ""), a.copy(role = "")))
        assertEquals(listOf(a, branch), result.choices)
        assertEquals(4, result.ambiguous)
        assertEquals(4, adminWorkspaceChoices(listOf(a, a, b, b.copy(name = "Conflicting company"), branch,
            a.copy(id = ""), a.copy(branch = ""), a.copy(role = ""),), "nothing").ambiguous)
    }

    @Test fun scopeSearchHandlesThousandsOfMemberships() {
        val shops = (1..5000).map { Shop("id-$it", "Company $it", "owner") }
        assertEquals(5000, adminWorkspaceChoices(shops).choices.size)
        assertEquals(listOf(shops.last()), adminWorkspaceChoices(shops, "5000 owner").choices)
    }

    @Test fun staleCompanyBranchRoleAndUnverifiedSessionsCannotRenderSnapshot() {
        val active = AdminState(configured = true, verified = true, selected = a, workspace = snapshot)
        assertSame(snapshot, active.authorizedWorkspace())
        assertNull(active.copy(selected = b).authorizedWorkspace())
        assertNull(active.copy(selected = branch).authorizedWorkspace())
        assertNull(active.copy(selected = a.copy(role = "cashier")).authorizedWorkspace())
        assertNull(active.copy(verified = false).authorizedWorkspace())
        assertNull(active.copy(selected = null).authorizedWorkspace())
    }

    @Test fun onlyAuthoritativeWorkspaceDenialsInvalidateAccess() {
        for (error in listOf(BackendError(401, "session_expired"), BackendError(403, "forbidden"),
            BackendError(400, "42501"), BackendError(400, "mfa_required"))) {
            assertTrue(isWorkspaceAccessDenied(error))
        }
        for (error in listOf(BackendError(429, "too_many_requests"), BackendError(500, "unavailable"))) {
            assertFalse(isWorkspaceAccessDenied(error))
        }
    }

    @Test fun workspaceSwitchOrDeniedRefreshClearsAllScopedRecordsAndDrafts() {
        val state = AdminState(configured = true, busy = true, verified = true, shops = listOf(a, b), selected = a,
            workspace = snapshot, updated = Instant.EPOCH, receipt = "receipt", quote = emptyList(), created = "sale",
            staff = listOf(StaffMember("fixture@example.invalid", "owner")), checkIn = "device" to CheckIn("", "", "", "", ""),
            events = "device" to emptyList(), release = "agreement" to ReleaseState("pending", false, "", ""),
            invite = AdminInvite("agreement", AdminInviteKind.DEVICE, "synthetic"), notice = "prior status")
        for (clean in listOf(state.withoutWorkspace(selected = b), state.withoutWorkspace(shops = emptyList()))) {
            assertNull(clean.authorizedWorkspace())
            assertNull(clean.workspace)
            assertNull(clean.updated)
            assertNull(clean.receipt)
            assertNull(clean.quote)
            assertNull(clean.created)
            assertNull(clean.staff)
            assertNull(clean.checkIn)
            assertNull(clean.events)
            assertNull(clean.release)
            assertNull(clean.invite)
            assertNull(clean.notice)
            assertTrue(clean.verified)
            assertTrue(clean.busy)
        }
        assertEquals(b, state.withoutWorkspace(selected = b).selected)
        assertTrue(state.withoutWorkspace(shops = emptyList()).shops.isEmpty())
        assertNull(state.withoutWorkspace(shops = emptyList()).selected)
    }
}
