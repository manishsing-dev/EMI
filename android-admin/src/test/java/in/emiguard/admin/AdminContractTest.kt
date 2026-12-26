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
    @Test fun cashSalePaymentIsScopedToShopCashSaleAndOutstandingAmount() {
        val owner = Shop("shop", "Shop", "owner")
        val sale = RetailSale("sale", "Customer", "cash", "active", 10000, 4000, "Main", "Phone", "", "")
        assertTrue(canPostRetailPayment(owner, sale, 6000, "cash", "REF-1"))
        assertTrue(canPostRetailPayment(owner.copy(role = "cashier"), sale, 1, "upi", "UTR-1"))
        assertFalse(canPostRetailPayment(owner, sale, 6001, "cash", "REF-1"))
        assertFalse(canPostRetailPayment(owner, sale, 1, "card", "REF-1"))
        assertFalse(canPostRetailPayment(owner.copy(branch = "Main"), sale, 1, "cash", "REF-1"))
        assertFalse(canPostRetailPayment(owner.copy(role = "clerk"), sale, 1, "cash", "REF-1"))
        assertFalse(canPostRetailPayment(owner, sale.copy(agreementId = "loan"), 1, "cash", "REF-1"))
        assertFalse(canPostRetailPayment(owner, sale.copy(status = "returned"), 1, "cash", "REF-1"))
    }

    @Test fun reversalRequiresOwnerExactPositiveUnreversedPayment() {
        val owner = Shop("shop", "Shop", "owner")
        val sale = RetailSale("sale", "Customer", "cash", "completed", 10000, 10000, "Main", "Phone", "", "")
        val original = RetailReceipt("p", sale.id, "2026-12-26", 10000, "cash", "REF-1", "", "full_settlement")
        assertTrue(canReverseRetailPayment(owner, sale, original, listOf(original)))
        assertFalse(canReverseRetailPayment(owner.copy(role = "cashier"), sale, original, listOf(original)))
        assertFalse(canReverseRetailPayment(owner, sale.copy(id = "different"), original, listOf(original)))
        assertFalse(canReverseRetailPayment(owner, sale, original, emptyList()))
        val reversal = original.copy(id = "undo", amount = -10000, undoId = original.id, kind = "reversal")
        assertFalse(canReverseRetailPayment(owner, sale, original, listOf(original, reversal)))
        assertFalse(canReverseRetailPayment(owner, sale, reversal, listOf(original, reversal)))
    }
    @Test fun ciFixtureNeverAttemptsLiveLoginAndOnlyPublishableKeysAreAccepted() {
        assertNotNull(adminBackendIssue("https://ci-fixture.supabase.co", "sb_publishable_ci_fixture_key"))
        assertNotNull(adminBackendIssue("https://example.test", "sb_publishable_ci_fixture_key"))
        assertNotNull(adminBackendIssue("", ""))
        assertNotNull(adminBackendIssue("https://example.test", "sb_secret_fake"))
        assertNull(adminBackendIssue("https://example.test", "sb_publishable_example"))
    }
}
