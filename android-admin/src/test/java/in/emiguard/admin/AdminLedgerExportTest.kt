package `in`.emiguard.admin

import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class AdminLedgerExportTest {
    @Test fun preservesIntegerPaiseAndEscapesText() {
        val receipt = Receipt(
            "receipt-1", "loan-1", LocalDate.of(2026, 12, 26), -1001,
            "payment, \"reference\"\ncontinuation", "cash",
        )
        val lines = adminLedgerCsv(listOf(receipt))
        assertEquals(
            "loan_id,receipt_id,date,amount_paise,mode,reference\r\n" +
                "\"loan-1\",\"receipt-1\",\"2026-12-26\",-1001,\"cash\",\"payment, \"\"reference\"\"\ncontinuation\"\r\n",
            lines,
        )
    }

    @Test fun neutralizesSpreadsheetFormulaPrefixesIncludingWhitespace() {
        listOf("=SUM(1,2)", "+1", "-1", "@A1", "  =1", "\t=1", "\rnormal", "\uFEFF=1").forEach {
            assertEquals("\"'$it\"", ledgerCsvCell(it))
        }
        assertEquals("\"ordinary reference\"", ledgerCsvCell("ordinary reference"))
        assertEquals("\"\"", ledgerCsvCell(""))
    }

    @Test fun headersAloneRepresentAnEmptyLoadedLedger() {
        assertEquals("loan_id,receipt_id,date,amount_paise,mode,reference\r\n", adminLedgerCsv(emptyList()))
    }

    @Test fun onlyFullShopOwnerOrCashierLedgerIsEligible() {
        fun workspace(role: String, branch: String? = null, more: Boolean = false) =
            Workspace(
                shop = Shop("shop", "Example", role, branch),
                agreements = emptyList(), customers = emptyList(), devices = emptyList(), receipts = emptyList(),
                today = LocalDate.of(2026, 12, 26), collect = role in setOf("owner", "cashier"), hasMore = more,
            )
        assertTrue(canExportAdminLedger(workspace("owner")))
        assertTrue(canExportAdminLedger(workspace("cashier")))
        assertFalse(canExportAdminLedger(workspace("owner", "West")))
        assertFalse(canExportAdminLedger(workspace("clerk")))
        assertFalse(canExportAdminLedger(workspace("owner", more = true)))
    }
}
