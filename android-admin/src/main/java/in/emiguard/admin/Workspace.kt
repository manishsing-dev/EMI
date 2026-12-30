package `in`.emiguard.admin

import org.json.JSONObject
import java.math.BigDecimal
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

internal data class Shop(val id: String, val name: String, val role: String, val branch: String? = null, val inventoryEnabled: Boolean = true, val branches: List<String> = emptyList(), val managementMode: String? = null)

internal data class Instalment(val date: LocalDate, val amount: Long, val remaining: Long)
internal data class Receipt(val id: String, val loan: String, val date: LocalDate, val amount: Long,
                            val reference: String, val method: String)
internal data class Customer(val id: String, val name: String, val phoneTail: String, val archived: Boolean)
internal data class Device(val id: String, val model: String, val branch: String, val serialTail: String,
                           val sold: Boolean, val archived: Boolean, val imei1Tail: String = "", val imei2Tail: String = "", val condition: String = "", val lifecycleStatus: String = "")
internal data class Agreement(
    val id: String, val name: String, val model: String, val balance: Long, val dpd: Long,
    val onHold: Boolean, val branch: String, val enrolled: String = "", val release: String = "",
    val customer: String = "", val schedule: List<Instalment> = emptyList(), val paid: Long? = null,
    val financed: Long? = null, val closed: Boolean = false,
    val deviceId: String = "",
)
internal data class RetailSale(val id: String, val customerName: String, val type: String, val status: String,
    val total: Long, val paid: Long, val branch: String, val modelSummary: String, val soldAt: String, val agreementId: String) {
    val standalone get() = type == "cash" && agreementId.isBlank()
    val balance get() = (total - paid).coerceAtLeast(0L)
    val openLedger get() = standalone && status in setOf("active", "completed")
}
internal data class RetailReceipt(val id: String, val saleId: String, val day: String, val amount: Long,
    val method: String, val reference: String, val undoId: String, val kind: String)

internal fun canPostRetailPayment(shop: Shop, sale: RetailSale, amount: Long, method: String, reference: String): Boolean =
    shop.branch == null && shop.role in setOf("owner", "cashier") && sale.openLedger &&
        amount in 1L..sale.balance && method in setOf("cash", "upi", "bank_transfer") &&
        reference.trim().length in 3..100

internal fun canReverseRetailPayment(shop: Shop, sale: RetailSale, target: RetailReceipt, receipts: List<RetailReceipt>): Boolean =
    shop.branch == null && shop.role == "owner" && sale.openLedger &&
        target.saleId == sale.id && target.amount > 0L && target.undoId.isBlank() &&
        receipts.singleOrNull { it.id == target.id } == target &&
        receipts.none { it.saleId == sale.id && it.undoId == target.id }


internal data class Workspace(
    val shop: Shop, val agreements: List<Agreement>, val customers: List<Customer>, val devices: List<Device>,
    val receipts: List<Receipt>, val today: LocalDate?, val collect: Boolean, val page: Int = 0,
    val hasMore: Boolean = false, val canSeeInventory: Boolean = true, val canSeeAgreements: Boolean = true,
    val retailSales: List<RetailSale> = emptyList(),
    val disputes: List<AdminDispute> = emptyList(),
    val retailReceipts: List<RetailReceipt> = emptyList(),
) {
    companion object {
        fun shop(data: JSONObject, shop: Shop): Workspace {
            if (data.getString("role") != shop.role) throw BackendError(403, "42501")
            val today = LocalDate.parse(data.getString("today"))
            val receipts = data.rows("payments").map {
                Receipt(it.getString("id"), it.getString("loan"), LocalDate.parse(it.getString("day")),
                    it.getLong("amount"), it.text("ref"), it.text("payment_mode"))
            }
            val paidByLoan = receipts.groupBy { it.loan }
            val schedules = data.rows("plan").groupBy { it.getString("loan") }
            val holds = data.rows("cases").filter { it.isNull("resolution") }.map { it.getString("loan") }.toSet()
            val agreements = data.rows("loans").map {
                val id = it.getString("id")
                val paid = paidByLoan[id].orEmpty().sumOf(Receipt::amount)
                val plan = schedules[id].orEmpty().sortedBy { row -> row.getInt("seq") }.map { row ->
                    LocalDate.parse(row.getString("day")) to row.getLong("amount")
                }
                val schedule = allocate(plan, paid)
                val firstUnpaid = schedule.firstOrNull { row -> row.remaining > 0 }
                val dpd = firstUnpaid?.let { row -> (today.toEpochDay() - row.date.toEpochDay()).coerceAtLeast(0) } ?: 0
                Agreement(id, it.text("name"), it.text("model"), schedule.sumOf(Instalment::remaining), dpd,
                    id in holds, it.text("branch"), it.text("enrollment_status"), it.text("release_status"),
                    it.text("customer"), schedule, paid, it.getLong("price") - it.getLong("deposit"),
                    !it.isNull("return_closed_at") || !it.isNull("cancelled_at") || !it.isNull("voided_at"),
                    it.text("device"))
            }
            val devices = data.rows("devices").map {
                Device(it.getString("id"), listOf(it.text("brand"), it.text("model")).filter(String::isNotBlank).joinToString(" "),
                    it.text("branch"), it.text("serial").takeLast(4), it.optBoolean("sold"), !it.isNull("archived_at"),
                    it.text("imei1_tail").takeLast(4), it.text("imei2_tail").takeLast(4), it.text("condition"), it.text("lifecycle_status"))
            }
            val customers = data.rows("customers").map {
                Customer(it.getString("id"), it.text("name"), it.text("phone").takeLast(4), !it.isNull("archived_at"))
            }
            val retail = shop.role in setOf("owner", "cashier")
            val retailSales = data.rows("sales").map { row ->
                RetailSale(row.getString("id"), row.text("customer_name"), row.text("sale_type"), row.text("status"),
                    row.getLong("total_amount"), row.getLong("paid_amount"), row.text("branch"),
                    row.rows("items").map { item ->
                        listOf(item.text("brand"), item.text("model")).filter(String::isNotBlank).joinToString(" ").ifBlank { item.text("description") }
                    }.filter(String::isNotBlank).joinToString(" · "),
                    row.text("sold_at"), row.text("agreement_id"))
            }
            val retailReceipts = data.rows("sale_payments").map {
                RetailReceipt(it.getString("id"), it.getString("sale_id"), it.text("day"), it.getLong("amount"),
                    it.text("payment_mode"), it.text("ref"), it.text("undo_payment_id"), it.text("kind"))
            }
            val disputes = data.rows("cases").map {
                AdminDispute(it.getString("id"), it.getString("loan"), it.text("reason"), it.text("opened"), it.text("resolution"))
            }
            return Workspace(shop, agreements, customers, devices, receipts, today, collect = retail,
                canSeeAgreements = retail, retailSales = retailSales, disputes = disputes, retailReceipts = retailReceipts)
        }

        fun branch(data: JSONObject, shop: Shop, page: Int): Workspace {
            val branch = data.getString("branch")
            if (branch != shop.branch || data.getString("job") != shop.role) throw BackendError(403, "42501")
            val agreements = data.rows("agreements")
            val inventory = data.rows("inventory")
            val permissions = data.getJSONArray("permissions").let { list ->
                (0 until list.length()).map { list.getString(it) }.toSet()
            }
            return Workspace(shop, agreements.take(50).map {
                Agreement(it.getString("id"), it.text("name"), it.text("model"), it.getLong("balance"),
                    it.getLong("dpd"), it.getBoolean("on_hold"), branch)
            }, emptyList(), inventory.take(50).map {
                Device(it.getString("id"), it.text("model"), branch, it.text("serial_tail").takeLast(4), it.optBoolean("sold"), false, it.text("imei1_tail").takeLast(4), it.text("imei2_tail").takeLast(4))
            }, emptyList(), null, "collect" in permissions, page, agreements.size > 50 || inventory.size > 50,
                "inventory" in permissions, "agreements" in permissions)
        }
    }
}

internal fun allocate(plan: List<Pair<LocalDate, Long>>, paid: Long): List<Instalment> {
    var left = paid
    return plan.map { (date, amount) ->
        val applied = minOf(left, amount)
        left -= applied
        Instalment(date, amount, amount - applied)
    }
}

internal fun cashPaise(input: String): Long? =
    input.trim().takeIf { it.matches(Regex("[0-9]{1,15}([.][0-9]{1,2})?")) }
        ?.let { runCatching { BigDecimal(it).movePointRight(2).longValueExact() }.getOrNull() }
        ?.takeIf { it > 0 }

internal fun money(paise: Long): String =
    NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN")).format(BigDecimal.valueOf(paise, 2))




internal fun Agreement.paymentGuidance(today: LocalDate?): String {
    if (closed) return "Closed agreement · Review access restoration and release"
    if (onHold) return "On hold · Review access restoration"
    if (today == null || schedule.isEmpty()) return "Schedule unavailable · Review required"
    val next = schedule.firstOrNull { it.remaining > 0 }
    if (balance == 0L && next == null) return "Settled · Check release confirmation"
    if (next == null || balance <= 0 || schedule.sumOf { it.remaining } != balance)
        return "Balance mismatch · Review required"
    val prefix = if (next.remaining < next.amount) "Part paid · " else ""
    val days = today.toEpochDay() - next.date.toEpochDay()
    return prefix + when {
        days < 0 -> "Upcoming EMI"
        days == 0L -> "Due today"
        days < 30 -> "$days days overdue · Reminders only"
        else -> "$days days overdue · Review required"
    }
}
