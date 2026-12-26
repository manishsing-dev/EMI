package `in`.emiguard.admin

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AdminWorkspaceStatusTest {
    private val day = LocalDate.of(2026, 12, 26)
    private val loan = Agreement("agreement-id", "Customer", "Same model", 100L, 0L, false, "Main",
        deviceId = "correct-device", schedule = listOf(Instalment(day.plusDays(3), 100L, 100L)))

    @Test fun statusNeverInfersReleaseFromClosedAgreementOrZeroBalance() {
        assertEquals(AdminAgreementStatus.DUE_SOON, loan.adminStatus(day))
        assertEquals(AdminAgreementStatus.DISPUTED, loan.copy(onHold = true, dpd = 50).adminStatus(day))
        assertEquals(AdminAgreementStatus.CLOSED, loan.copy(closed = true).adminStatus(day))
        assertEquals(AdminAgreementStatus.SETTLED, loan.copy(balance = 0, release = "pending").adminStatus(day))
        assertEquals(AdminAgreementStatus.RELEASED, loan.copy(release = "confirmed").adminStatus(day))
        assertEquals(AdminAgreementStatus.OVERDUE, loan.copy(dpd = 3).adminStatus(day))
    }

    @Test fun serialSourceRequiresExactUnambiguousDeviceId() {
        val other = Device("other-device", "Same model", "Main", "ABCD", false, false)
        val correct = other.copy(id = "correct-device", serialTail = "EFGH")
        val workspace = Workspace(Shop("shop", "Shop", "owner"), listOf(loan), emptyList(),
            listOf(other, correct), emptyList(), day, true)
        assertEquals(correct, loan.linkedDevice(workspace))
        assertNull(loan.copy(deviceId = "").linkedDevice(workspace))
        assertNull(loan.copy(deviceId = "missing").linkedDevice(workspace))
        assertNull(loan.linkedDevice(workspace.copy(devices = listOf(correct, correct))))
    }
}
