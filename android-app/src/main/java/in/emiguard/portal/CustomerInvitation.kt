package `in`.emiguard.portal

internal object CustomerInvitation {
    fun statementIndex(ids: List<String>, target: String?): Int? =
        target?.takeIf { it.isNotBlank() }?.let { ids.indexOf(it).takeIf { index -> index >= 0 } }

    private const val PREFIX = "EMIGUARD:CUSTOMER:1:"
    private val codePattern = Regex("[a-f0-9]{64}")

    fun code(input: String): String? = input.trim().removePrefix(PREFIX).takeIf(codePattern::matches)
}
