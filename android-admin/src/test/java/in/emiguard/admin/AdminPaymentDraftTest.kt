package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test

class AdminPaymentDraftTest {
    @Test fun suggestedCashRetainsPaiseAndNeverExceedsBalance() {
        assertEquals("10.01", initialCashDraft(1001, 2000))
        assertEquals("0.99", initialCashDraft(1001, 99))
        assertEquals("", initialCashDraft(1001, 0))
        assertEquals("", initialCashDraft(0, 1001))
    }

    @Test fun userCashRejectsOverpaymentAndMalformedNumbers() {
        assertEquals(1001L, boundedCashDraft("10.01", 1001))
        assertNull(boundedCashDraft("10.02", 1001))
        assertNull(boundedCashDraft("1.234", 1001))
        assertNull(boundedCashDraft("-1.00", 1001))
        assertNull(boundedCashDraft("0", 1001))
        assertNull(boundedCashDraft("1,000", 100000))
    }

    @Test fun referenceIsExplicitAndFitsBackendLimit() {
        val reference = newCashReference()
        assertTrue(reference.startsWith("CASH-"))
        assertTrue(reference.length in 3..100)
        assertNotEquals(reference, newCashReference())
    }
}
