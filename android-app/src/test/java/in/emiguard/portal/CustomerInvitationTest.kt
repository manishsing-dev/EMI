package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CustomerInvitationTest {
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
