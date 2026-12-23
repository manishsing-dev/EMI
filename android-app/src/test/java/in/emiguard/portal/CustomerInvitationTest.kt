package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CustomerInvitationTest {
    @Test fun privateAlertsSuppressInitialAndDuplicateSnapshots() {
        assertEquals(false, AccountAlerts.changed(null, "one"))
        assertEquals(false, AccountAlerts.changed("one", "one"))
        assertEquals(true, AccountAlerts.changed("one", "two"))
    }
    @Test fun assistanceCooldownAndFixAgeUseElapsedTime() {
        assertEquals(true, AssistanceRules.canStart(null, 0))
        assertEquals(false, AssistanceRules.canStart(1000, 60999))
        assertEquals(true, AssistanceRules.canStart(1000, 61000))
        assertEquals(false, AssistanceRules.recent(-1))
        assertEquals(false, AssistanceRules.recent(60001))
        assertEquals(true, AssistanceRules.recent(0))
    }

    @Test fun selectionFollowsRedeemedIdAndNeverSubstitutesAnotherStatement() {
        assertEquals(1, CustomerInvitation.statementIndex(listOf("a", "b"), "b"))
        assertEquals(0, CustomerInvitation.statementIndex(listOf("b", "a"), "b"))
        assertNull(CustomerInvitation.statementIndex(listOf("a"), "b"))
        assertNull(CustomerInvitation.statementIndex(emptyList(), "b"))
        assertNull(CustomerInvitation.statementIndex(listOf(""), ""))
    }

    @Test fun acceptsCurrentAndLegacyCustomerInvitation() {
        val code = "ab".repeat(32)
        assertEquals(code, CustomerInvitation.code(" EMIGUARD:CUSTOMER:1:$code "))
        assertEquals(code, CustomerInvitation.code(code))
    }

    @Test fun rejectsWrongPayloadKinds() {
        val code = "ab".repeat(32)
        listOf("", "00000000-0000-0000-0000-000000000000", "https://example.invalid/#$code",
            """{"loan_id":"example"}""", "EMIGUARD:REG:1:$code", "EMIGUARD:CUSTOMER:2:$code")
            .forEach { assertNull(CustomerInvitation.code(it)) }
    }
}
