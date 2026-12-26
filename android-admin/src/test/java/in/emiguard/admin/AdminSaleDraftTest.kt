package `in`.emiguard.admin

import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class AdminSaleDraftTest {
    private val today = LocalDate.of(2026, 12, 26)
    private val first = Customer("customer-1", "Alex Example", "1234", false)
    private val second = Customer("customer-2", "Chris Example", "1234", false)
    private val stockA = Device("device-a", "Same model", "Main", "9876", false, false)
    private val stockB = Device("device-b", "Same model", "Main", "9876", false, false)
    private val workspace = Workspace(
        Shop("shop", "Test shop", "owner"), emptyList(), listOf(first, second),
        listOf(stockA, stockB), emptyList(), today, true,
    )
    private val draft = SaleDraft(
        customerId = second.id,
        customerName = second.name,
        phone = "9800011234",
        email = "",
        deviceId = stockB.id,
        sellingPricePaise = 100_001,
        downPaymentPaise = 10_000,
        tenureMonths = 3,
        signer = second.name,
        imei = "123456789012345",
    )

    @Test fun onlyExplicitIdsSelectExistingRecordsEvenWithIdenticalMaskedTails() {
        val sale = requireNotNull(draft.toSale(workspace, today))
        assertEquals(second.id, sale.customer?.id)
        assertEquals(stockB.id, sale.device.id)
        assertEquals("9800011234", sale.phone)
        assertEquals("123456789012345", sale.imei)
        assertNull(draft.copy(customerId = "missing").toSale(workspace, today))
        assertNull(draft.copy(deviceId = "missing").toSale(workspace, today))
        assertNull(draft.copy(deviceId = "").toSale(workspace, today))
    }

    @Test fun newCustomerKeepsEmailAndDoesNotAutomaticallyMatchPhoneSuffix() {
        val sale = requireNotNull(draft.copy(customerId = null, customerName = "New Example",
            email = "new@example.test").toSale(workspace, today))
        assertNull(sale.customer)
        assertEquals("new@example.test", sale.email)
        assertEquals("New Example", sale.name)
        assertNull(draft.copy(email = "ignored@example.test").toSale(workspace, today))
        assertNull(draft.copy(phone = "9800019999").toSale(workspace, today))
        assertNull(draft.copy(imei = "1234").toSale(workspace, today))
    }

    @Test fun unavailableStockAndRoleAreRejectedWithoutFallback() {
        assertNull(draft.toSale(workspace.copy(devices = listOf(stockA, stockB.copy(sold = true))), today))
        assertNull(draft.toSale(workspace.copy(devices = listOf(stockA, stockB.copy(archived = true))), today))
        assertNull(draft.toSale(workspace.copy(customers = listOf(first, second.copy(archived = true))), today))
        assertNull(draft.toSale(workspace.copy(shop = workspace.shop.copy(role = "cashier")), today))
        assertNull(draft.toSale(workspace.copy(shop = workspace.shop.copy(branch = "Main")), today))
        assertNull(draft.toSale(workspace.copy(shop = workspace.shop.copy(inventoryEnabled = false)), today))
    }

    @Test fun exactPaiseAndServerQuoteStayBoundToTerms() {
        val sale = requireNotNull(draft.toSale(workspace, today))
        val terms = sale.terms
        assertEquals(100_001L, terms.price)
        assertEquals(10_000L, terms.deposit)
        val due = terms.firstDue
        val exact = listOf(
            Instalment(due, 30_000, 30_000),
            Instalment(due.plusMonths(1), 30_000, 30_000),
            Instalment(due.plusMonths(2), 30_001, 30_001),
        )
        assertTrue(terms.matchesZeroInterestQuote(exact))
        assertFalse(terms.matchesZeroInterestQuote(exact.dropLast(1)))
        assertFalse(terms.copy(deposit = 10_001).matchesZeroInterestQuote(exact))
        assertFalse(terms.matchesZeroInterestQuote(exact.map { it.copy(date = it.date.plusDays(1)) }))
        assertFalse(terms.matchesZeroInterestQuote(null))
        assertNull(draft.copy(downPaymentPaise = draft.sellingPricePaise).toSale(workspace, today))
        assertNull(draft.copy(sellingPricePaise = 1_000_000_001L).toSale(workspace, today))
        assertNull(draft.copy(sellingPricePaise = 10_002L).toSale(workspace, today))
        assertNull(draft.copy(signer = "").toSale(workspace, today))
    }
}
