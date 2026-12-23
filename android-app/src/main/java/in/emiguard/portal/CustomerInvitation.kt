package `in`.emiguard.portal

internal object CustomerInvitation {
    private const val PREFIX = "EMIGUARD:CUSTOMER:1:"
    private val codePattern = Regex("[a-f0-9]{64}")

    fun code(input: String): String? = input.trim().removePrefix(PREFIX).takeIf(codePattern::matches)
}
