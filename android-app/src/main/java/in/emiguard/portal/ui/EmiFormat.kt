package `in`.emiguard.portal.ui

import java.math.BigDecimal
import java.text.NumberFormat
import java.util.Locale

internal data class InstallmentProgress(
    val seq: Int,
    val day: String,
    val amountPaise: Long,
    val paidPaise: Long,
    val remainingPaise: Long,
    val isPaid: Boolean,
    val isNextDue: Boolean,
)

internal data class LoanSummary(
    val totalPaise: Long,
    val paidPaise: Long,
    val balancePaise: Long,
    val progress: Float,
    val completedCount: Int,
    val totalCount: Int,
    val nextDue: InstallmentProgress?,
)

/** Pure, testable fintech formatting and repayment calculation helpers. */
internal object EmiFormat {
    fun inr(paise: Long): String =
        NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
            .format(BigDecimal.valueOf(paise).movePointLeft(2))

    fun firstName(fullName: String): String =
        fullName.trim().split(Regex("\\s+")).firstOrNull().orEmpty().ifBlank { "Customer" }

    fun initials(fullName: String): String =
        fullName.trim()
            .split(Regex("\\s+"))
            .filter { it.isNotEmpty() }
            .take(2)
            .joinToString("") { it.first().uppercase() }
            .ifBlank { "EM" }

    fun summarize(schedulePairs: List<Pair<String, Long>>, totalPaidPaise: Long): Pair<LoanSummary, List<InstallmentProgress>> {
        val total = schedulePairs.sumOf { it.second.coerceAtLeast(0L) }
        val safePaid = totalPaidPaise.coerceAtLeast(0L)
        var credit = safePaid
        var nextAssigned = false
        val rows = schedulePairs.mapIndexed { idx, (day, amountRaw) ->
            val amount = amountRaw.coerceAtLeast(0L)
            val applied = credit.coerceIn(0L, amount)
            credit -= applied
            val rem = (amount - applied).coerceAtLeast(0L)
            val isPaid = rem == 0L && amount > 0L
            val isNext = !isPaid && !nextAssigned
            if (isNext) nextAssigned = true
            InstallmentProgress(
                seq = idx + 1,
                day = day,
                amountPaise = amount,
                paidPaise = applied,
                remainingPaise = rem,
                isPaid = isPaid,
                isNextDue = isNext,
            )
        }
        val balance = (total - safePaid).coerceAtLeast(0L)
        val pct = if (total > 0L) (safePaid.toDouble() / total).coerceIn(0.0, 1.0).toFloat() else 0f
        return LoanSummary(
            totalPaise = total,
            paidPaise = safePaid,
            balancePaise = balance,
            progress = pct,
            completedCount = rows.count { it.isPaid },
            totalCount = rows.size,
            nextDue = rows.firstOrNull { it.isNextDue },
        ) to rows
    }
}
