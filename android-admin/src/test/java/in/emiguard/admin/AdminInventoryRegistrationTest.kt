package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test

class AdminInventoryRegistrationTest {
    private val branches = listOf("Main", "West")

    private fun draft(
        serial: String = "ABC-123",
        imei1: String = "012345678901234",
        imei2: String = "",
        branch: String = "Main",
        purchase: String = "1000.01",
        down: String = "0",
    ) = inventoryRegistrationDraft(" Example ", "Phone", serial, imei1, imei2, branch, purchase, down, branches)

    @Test fun preservesExactPaiseAndOptionalSecondImei() {
        val valid = requireNotNull(draft(imei2 = "987654321098765"))
        assertEquals("Example", valid.brand)
        assertEquals("012345678901234", valid.imei1)
        assertEquals("987654321098765", valid.imei2)
        assertEquals(100001L, valid.purchasePrice)
        assertEquals(0L, valid.downPayment)
        assertNull(draft()?.imei2)
    }

    @Test fun normalizesSerialAsServerDoesAndRejectsMalformedIdentifiers() {
        assertEquals("ABC-123", draft(serial = " abc-123 ")?.serial)
        assertNull(draft(serial = "bad!"))
        assertNull(draft(imei1 = "000123"))
        assertNull(draft(imei2 = "98765432109876"))
        assertNull(draft(imei2 = "012345678901234"))
    }

    @Test fun rejectsUnknownBranchAndIncorrectMoney() {
        assertNull(draft(branch = "Unknown"))
        assertNull(draft(purchase = "1.001"))
        assertNull(draft(purchase = "-1"))
        assertNull(draft(purchase = "1,000"))
        assertNull(draft(down = ""))
        assertEquals(1L, inventoryAmountPaise("0.01"))
        assertEquals(10L, inventoryAmountPaise("0.1"))
    }
}
