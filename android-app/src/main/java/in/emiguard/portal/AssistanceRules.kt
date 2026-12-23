package `in`.emiguard.portal

internal object AssistanceRules {
    fun canStart(last: Long?, now: Long) = last == null || now - last >= 60_000L
    fun recent(ageMs: Long) = ageMs in 0L..60_000L
}
