package `in`.emiguard.admin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class FinanceTest {
    @Test fun staleCheckInCannotClaimLiveConnectivity() {
        val now = java.time.Instant.parse("2026-12-23T10:00:00Z")
        val report = CheckIn(now.minusSeconds(1801).toString(), "", "", "", "")
        assertEquals("Check-in stale · Current connection unknown", report.recency(now))
        assertEquals("Check device clock", report.copy(timestamp=now.plusSeconds(1).toString()).recency(now))
        assertEquals("No verified check-in", report.copy(timestamp="").recency(now))
    }

    @Test fun guidanceRequiresScheduleAndHonorsHolds() {
        val day = LocalDate.of(2026, 12, 23)
        val loan = Agreement("id", "name", "phone", 40L, 0, false, "shop",
            schedule = listOf(Instalment(day, 100, 40)))
        assertEquals("Part paid · Due today", loan.paymentGuidance(day))
        assertEquals("Part paid · 30 days overdue · Review required", loan.paymentGuidance(day.plusDays(30)))
        assertEquals("On hold · Review access restoration", loan.copy(onHold = true).paymentGuidance(day))
        assertEquals("Schedule unavailable · Review required", loan.paymentGuidance(null))
    }

    @Test fun parsesCashAsExactPaise() {
        assertEquals(1001L, cashPaise("10.01"))
        assertEquals(10L, cashPaise(" 0.10 "))
        listOf("0", "-1", "1.001", "1e2", "1,000", "", "Infinity").forEach {
            assertNull(cashPaise(it))
        }
    }

    @Test fun allocatesLedgerBalanceInScheduleOrderAfterReversal() {
        val day = LocalDate.of(2027, 1, 31)
        val plan = listOf(day to 100L, day.plusMonths(1) to 100L, day.plusMonths(2) to 101L)
        assertEquals(listOf(0L, 25L, 101L), allocate(plan, 175).map(Instalment::remaining))
        assertEquals(listOf(25L, 100L, 101L), allocate(plan, 175 - 100).map(Instalment::remaining))
        assertEquals(listOf(0L, 0L, 0L), allocate(plan, 301).map(Instalment::remaining))
    }

    @Test fun normalizesSupportedStaffEnteredPhoneFormats() {
        assertEquals("9876543210", customerPhone("+91 98765 43210"))
        assertEquals("9876543210", customerPhone("00919876543210"))
        assertNull(customerPhone("123"))
    }
}
