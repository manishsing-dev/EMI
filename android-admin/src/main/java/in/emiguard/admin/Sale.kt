package `in`.emiguard.admin

import org.json.JSONObject
import java.time.LocalDate

internal data class Terms(
    val price: Long, val deposit: Long, val fee: Long, val bps: Int,
    val months: Int, val method: String, val firstDue: LocalDate,
) {
    fun payload(prefix: String = "") = json(
        "${prefix}price" to price, "${prefix}deposit" to deposit, "${prefix}fee" to fee,
        "${prefix}bps" to bps, "${prefix}months" to months, "${prefix}method" to method,
        "${prefix}first_due" to firstDue.toString(),
    )
}

internal data class Sale(
    val customer: Customer?, val name: String, val phone: String, val device: Device,
    val signer: String, val terms: Terms, val email: String = "",
    // Optional full identifier for an exact server-side inventory preflight; never use it to substitute stock.
    val imei: String = "",
) {
    fun payload(shop: Shop): JSONObject = terms.payload("p_").apply {
        put("p_shop", shop.id)
        put("p_customer_id", customer?.id ?: JSONObject.NULL)
        put("p_customer_mode", if (customer == null) "new" else "existing")
        put("p_customer_name", name)
        put("p_customer_phone", phone)
        put("p_customer_email", if (customer == null && email.isNotBlank()) email else JSONObject.NULL)
        put("p_device_source", "inventory")
        put("p_device_id", device.id)
        put("p_model", device.model)
        put("p_branch", device.branch)
        put("p_signer", signer)
        put("p_enrollment_status", "pending_scan")
        put("p_issue_token", false)
        listOf("p_customer_address", "p_customer_notes", "p_brand", "p_serial",
            "p_imei1", "p_imei2", "p_imei_override_reason", "p_enrollment_note", "p_enrollment_reference"
        ).forEach { put(it, JSONObject.NULL) }
    }
}

/** Match only the server's zero-interest schedule for the exact quote requested. */
internal fun Terms.matchesZeroInterestQuote(quote: List<Instalment>?): Boolean {
    if (fee != 0L || bps != 0 || method != "Flat" || price <= deposit || quote == null || quote.size != months) return false
    if (quote.isEmpty() || quote.first().date != firstDue || quote.any { it.amount <= 0L }) return false
    if (!quote.withIndex().all { (index, row) -> row.date == firstDue.plusMonths(index.toLong()) }) return false
    return runCatching { quote.fold(0L) { total, row -> Math.addExact(total, row.amount) } }.getOrNull() == price - deposit
}

internal fun customerPhone(value: String): String? =
    value.filter(Char::isDigit).removePrefix("0091").let { digits ->
        when {
            digits.length == 12 && digits.startsWith("91") -> digits.drop(2)
            digits.length == 11 && digits.startsWith("0") -> digits.drop(1)
            else -> digits
        }
    }.takeIf { it.matches(Regex("[0-9]{10}")) }

internal data class StaffMember(val email: String, val role: String, val account: String = "")
internal data class DeviceEvent(val id: String, val kind: String, val status: String, val queued: String, val acknowledgement: String)

internal data class ReleaseState(val status: String, val eligible: Boolean, val reference: String, val confirmedAt: String)

internal data class CheckIn(val timestamp: String, val version: String, val battery: String,
    val network: String, val applied: String) {
    fun recency(now: java.time.Instant): String {
        val recorded = runCatching { java.time.Instant.parse(timestamp) }.getOrNull()
            ?: return "No verified check-in"
        val age = java.time.Duration.between(recorded, now)
        return when {
            age.isNegative -> "Check device clock"
            age > java.time.Duration.ofMinutes(30) -> "Check-in stale · Current connection unknown"
            else -> "Recent check-in · Live connection unconfirmed"
        }
    }
}


/** Server lookup exact-ID checks are deliberately independent of masked display fields. */
internal fun saleCustomerMatches(expectedId: String?, found: Boolean, returnedId: String?, invalid: Boolean): Boolean =
    !invalid && if (expectedId == null) !found else found && returnedId == expectedId

internal fun saleStockMatches(explicitId: String, match: String, returnedId: String?): Boolean =
    explicitId.isNotBlank() && match == "available_inventory" && returnedId == explicitId

internal fun adminPaymentContract(branch: String?, mode: String): String? = when {
    branch != null && mode == "cash" -> "branch_workspace"
    branch != null -> null
    mode == "cash" -> "post_cash"
    mode in setOf("upi", "bank_transfer") -> "post_payment"
    else -> null
}
