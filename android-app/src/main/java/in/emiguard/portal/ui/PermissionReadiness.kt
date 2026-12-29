package `in`.emiguard.portal.ui

/** Local observations only: OS permission is never evidence of consent, policy execution, or collection. */
internal enum class SetupStatus(val label: String) {
    GRANTED("Granted"),
    OBSERVED("Observed"),
    MANAGED("Managed by organization"),
    ACTION_REQUIRED("Action required"),
    OPTIONAL("Optional"),
    NOT_GRANTED("Not granted"),
    NOT_REQUESTED("Not requested"),
    NOT_CONFIGURED("Not configured"),
    UNSUPPORTED("Unsupported"),
    FAILED("Verification failed"),
    UNVERIFIED("Unverified"),
    STALE("Last check is outdated"),
}

internal fun permissionReadiness(declared: Boolean?, available: Boolean?, granted: Boolean?): SetupStatus = when {
    declared == false -> SetupStatus.NOT_REQUESTED
    available == false -> SetupStatus.UNSUPPORTED
    declared == null || available == null || granted == null -> SetupStatus.UNVERIFIED
    granted -> SetupStatus.GRANTED
    else -> SetupStatus.NOT_GRANTED
}

internal fun notificationReadiness(runtimeGranted: Boolean?, enabled: Boolean?): SetupStatus = when {
    runtimeGranted == false || enabled == false -> SetupStatus.NOT_GRANTED
    runtimeGranted == null || enabled == null -> SetupStatus.UNVERIFIED
    else -> SetupStatus.GRANTED
}

internal fun priorSyncReadiness(enrolled: Boolean, attemptedAt: Long, succeededAt: Long, failure: Boolean, now: Long): SetupStatus = when {
    !enrolled -> SetupStatus.NOT_CONFIGURED
    failure && attemptedAt > succeededAt -> SetupStatus.FAILED
    succeededAt <= 0 -> SetupStatus.NOT_CONFIGURED
    succeededAt > now -> SetupStatus.UNVERIFIED
    now - succeededAt > 30 * 60 * 1000L -> SetupStatus.STALE
    else -> SetupStatus.OBSERVED
}

internal fun SetupStatus.isReady(): Boolean = this in setOf(SetupStatus.GRANTED, SetupStatus.MANAGED, SetupStatus.OBSERVED)
