package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class AdminInvitePayloadTest {
    // Synthetic format fixtures only: never request or embed a server credential.
    private val loan = "12345678-0000-4000-8000-123456789abc"
    private val syntheticCode = "0".repeat(64)

    @Test fun distinctPayloadsMatchTheCustomerParsers() {
        assertEquals("EMIGUARD:ACT:1:$loan:$syntheticCode", deviceInvitePayload(loan, syntheticCode))
        assertEquals("EMIGUARD:CUSTOMER:1:$syntheticCode", customerInvitePayload(syntheticCode))
    }

    @Test fun rejectsMalformedAgreementAndNonServerCodes() {
        assertTrue(runCatching { deviceInvitePayload("bad-id", syntheticCode) }.isFailure)
        assertTrue(runCatching { deviceInvitePayload(loan, syntheticCode.dropLast(1)) }.isFailure)
        assertTrue(runCatching { customerInvitePayload("f".repeat(63) + ":") }.isFailure)
        assertTrue(runCatching { customerInvitePayload("EMIGUARD:CUSTOMER:1:$syntheticCode") }.isFailure)
    }

    @Test fun expiresAtOrBeforeDeadlineAndFailsClosedOnInvalidExpiry() {
        val now = Instant.parse("2026-01-01T10:00:00Z")
        assertFalse(adminInviteExpired(null, now))
        assertFalse(adminInviteExpired("2026-01-01T15:30:01+05:30", now))
        assertTrue(adminInviteExpired("2026-01-01T15:30:00+05:30", now))
        assertTrue(adminInviteExpired("2026-01-01T09:59:59Z", now))
        assertTrue(adminInviteExpired("unparseable", now))
    }

    @Test fun invitationStringNeverContainsPayloadOrAgreementId() {
        val invite = AdminInvite(loan, AdminInviteKind.DEVICE, deviceInvitePayload(loan, syntheticCode))
        assertFalse(invite.toString().contains(syntheticCode))
        assertFalse(invite.toString().contains(loan))
    }
}
