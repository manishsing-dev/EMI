package `in`.emiguard.portal

import `in`.emiguard.portal.ui.EmiFormat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EmiFormatTest {
    @Test
    fun formatsIndianRupeesAccurately() {
        assertEquals("₹15,900.00", EmiFormat.inr(1590000L))
        assertEquals("₹2,650.00", EmiFormat.inr(265000L))
        assertEquals("₹0.00", EmiFormat.inr(0L))
    }

    @Test
    fun summarizesSixInstallmentScheduleWithPartialAndFullPayoff() {
        val schedule = listOf(
            "2027-01-21" to 265000L,
            "2027-02-21" to 265000L,
            "2027-03-21" to 265000L,
            "2027-04-21" to 265000L,
            "2027-05-21" to 265000L,
            "2027-06-21" to 265000L,
        )
        val (partialSummary, partialRows) = EmiFormat.summarize(schedule, 300000L)
        assertEquals(1590000L, partialSummary.totalPaise)
        assertEquals(300000L, partialSummary.paidPaise)
        assertEquals(1290000L, partialSummary.balancePaise)
        assertEquals(1, partialSummary.completedCount)
        assertTrue(partialRows[0].isPaid)
        assertTrue(partialRows[1].isNextDue)
        assertEquals(230000L, partialRows[1].remainingPaise)

        val (doneSummary, doneRows) = EmiFormat.summarize(schedule, 1590000L)
        assertEquals(0L, doneSummary.balancePaise)
        assertEquals(6, doneSummary.completedCount)
        assertEquals(1f, doneSummary.progress, 0.0001f)
        assertNull(doneSummary.nextDue)
        assertTrue(doneRows.all { it.isPaid })
    }

    @Test
    fun extractsInitialsAndFirstNameSafely() {
        assertEquals("Rohan", EmiFormat.firstName("Rohan Demo Customer"))
        assertEquals("RD", EmiFormat.initials("Rohan Demo"))
        assertEquals("Customer", EmiFormat.firstName("   "))
        assertEquals("EM", EmiFormat.initials(""))
    }
}
