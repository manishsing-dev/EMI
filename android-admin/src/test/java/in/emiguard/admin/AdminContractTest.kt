package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test

class AdminContractTest {
    @Test fun onlyTheExactCustomerIdIsAcceptedFromServerLookup() {
        assertTrue(saleCustomerMatches("customer-a", true, "customer-a", false))
        assertFalse(saleCustomerMatches("customer-a", true, "customer-b", false))
        assertFalse(saleCustomerMatches("customer-a", false, null, false))
        assertFalse(saleCustomerMatches(null, true, "customer-a", false))
        assertFalse(saleCustomerMatches(null, false, null, true))
        assertTrue(saleCustomerMatches(null, false, null, false))
    }

    @Test fun inventoryIdentifierCannotSelectAnotherSoldOrUnknownDevice() {
        assertTrue(saleStockMatches("device-a", "available_inventory", "device-a"))
        assertFalse(saleStockMatches("device-a", "available_inventory", "device-b"))
        assertFalse(saleStockMatches("device-a", "duplicate_sold", "device-a"))
        assertFalse(saleStockMatches("device-a", "none", null))
    }

    @Test fun shopPaymentMethodsUseTheirActualContractAndBranchIsCashOnly() {
        assertEquals("post_cash", adminPaymentContract(null, "cash"))
        assertEquals("post_payment", adminPaymentContract(null, "upi"))
        assertEquals("post_payment", adminPaymentContract(null, "bank_transfer"))
        assertEquals("branch_workspace", adminPaymentContract("Main", "cash"))
        assertNull(adminPaymentContract("Main", "upi"))
        assertNull(adminPaymentContract("Main", "bank_transfer"))
        assertNull(adminPaymentContract(null, "unknown"))
    }
}
