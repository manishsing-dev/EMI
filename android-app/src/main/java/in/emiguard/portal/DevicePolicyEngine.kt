package `in`.emiguard.portal

internal enum class PolicyTier(val wire: String) {
    UNRESTRICTED("unrestricted"),
    PARTIAL("partial"),
    FULL("full"),
    RELEASED("released"),
}

internal data class PolicyEnforcementPlan(
    val effectiveTier: PolicyTier,
    val lockTaskEnabled: Boolean,
    val disallowFactoryReset: Boolean,
    val disallowSafeBoot: Boolean,
    val disallowAppsControl: Boolean,
    val clearDeviceOwner: Boolean,
    val simulatedOnly: Boolean = false,
    val emergencyNumbers: List<String> = listOf("112", "100", "108"),
    val keepIncomingCallsAndSms: Boolean = true,
)

internal data class PolicyApplyResult(
    val ok: Boolean,
    val verifiedState: String,
    val detail: String = "",
)

/**
 * Provisional financing policy evaluator. Thresholds require independent review.
 * Provides defense-in-depth on the handset even if a backend response were stale or misconfigured:
 * - Real restrictions stay disabled by default (`realRestrictionsEnabled = false`) until authorized.
 * - No restrictions when unenrolled, on dispute hold, or fully paid.
 * - No partial restriction before 30 days past due.
 * - No full restriction before 60 days past due.
 * - Permanent release clears Device Owner ownership when balance reaches zero.
 * - Emergency numbers (112, 100, 108) and incoming calls/SMS are always allowed.
 */
internal object DevicePolicyEngine {
    fun parseTier(raw: String?): PolicyTier =
        PolicyTier.entries.firstOrNull { it.wire == raw } ?: PolicyTier.UNRESTRICTED

    fun tierFromCommand(commandType: String?): PolicyTier? = when (commandType) {
        "PARTIAL_RESTRICT" -> PolicyTier.PARTIAL
        "FULL_RESTRICT" -> PolicyTier.FULL
        "UNLOCK" -> PolicyTier.UNRESTRICTED
        "RELEASE_DEVICE" -> PolicyTier.RELEASED
        else -> null
    }

    fun isRingCommand(commandType: String?): Boolean =
        commandType == "RING_PHONE" || commandType == "STOP_RING"

    fun isLocateCommand(commandType: String?): Boolean =
        commandType == "LOCATE_DEVICE"

    /**
     * Prevents premature RELEASE_DEVICE acknowledgment:
     * ACK "ACKED" ONLY after the OS confirms Device Owner ownership has been cleared.
     */
    fun shouldAckReleaseCompleted(clearAttempted: Boolean, isStillDeviceOwner: Boolean): Boolean =
        clearAttempted && !isStillDeviceOwner

    private const val MAX_UNVERIFIED_LOCK_MS = 72L * 60L * 60L * 1000L
    private const val CREDENTIAL_RENEW_WINDOW_MS = 14L * 24L * 60L * 60L * 1000L

    fun isLockLeaseExpired(
        lastVerifiedLockAtMs: Long,
        nowMs: Long,
        maxOfflineMs: Long = MAX_UNVERIFIED_LOCK_MS,
    ): Boolean = lastVerifiedLockAtMs > 0L && (nowMs < lastVerifiedLockAtMs || nowMs - lastVerifiedLockAtMs >= maxOfflineMs)

    /**
     * Monotonic lease check immune to wall-clock rollback.
     * Falls back to wall-clock only when the device rebooted (currentElapsedMs < lastVerifiedElapsedMs),
     * preventing a user setting the clock backwards from auto-unlocking a restricted device.
     */
    fun isLockLeaseExpiredMonotonic(
        lastVerifiedElapsedMs: Long,
        currentElapsedMs: Long,
        lastVerifiedWallMs: Long,
        currentWallMs: Long,
        maxOfflineMs: Long = MAX_UNVERIFIED_LOCK_MS,
    ): Boolean {
        if (lastVerifiedElapsedMs > 0L && currentElapsedMs >= lastVerifiedElapsedMs) {
            return currentElapsedMs - lastVerifiedElapsedMs >= maxOfflineMs
        }
        return lastVerifiedWallMs > 0L && currentWallMs >= lastVerifiedWallMs && currentWallMs - lastVerifiedWallMs >= maxOfflineMs
    }

    /** Returns true when an enrolled_device credential is within 14 days of expiry. */
    fun shouldRenewCredential(expiresAtEpochMs: Long, nowMs: Long, windowMs: Long = CREDENTIAL_RENEW_WINDOW_MS): Boolean =
        expiresAtEpochMs > 0L && expiresAtEpochMs - nowMs <= windowMs

    // Only restoration is authorized. A ticket can never remove ownership or set a restriction.
    fun restorationDeadline(
        enrollmentToken: String?, loanId: String?, input: String,
        now: Long, lastUsed: Long,
    ): Long? {
        if (loanId.isNullOrBlank() || enrollmentToken.isNullOrBlank()) return null
        val code = input.trim().replace("-", "").uppercase(java.util.Locale.ROOT)
        if (!code.matches(Regex("[0-9A-F]{24}"))) return null
        val expires = code.take(8).toLong(16)
        if (expires <= now || expires > now + 600 || expires <= lastUsed) return null
        val key = java.security.MessageDigest.getInstance("SHA-256").digest(enrollmentToken.trim().toByteArray(Charsets.UTF_8))
        val mac = javax.crypto.Mac.getInstance("HmacSHA256")
        mac.init(javax.crypto.spec.SecretKeySpec(key, "HmacSHA256"))
        val bytes = mac.doFinal("EMIGUARD-RESTORE-1:$loanId:$expires".toByteArray(Charsets.UTF_8))
        val provided = code.drop(8).chunked(2).map { it.toInt(16).toByte() }.toByteArray()
        return if (java.security.MessageDigest.isEqual(bytes.copyOf(8), provided)) expires else null
    }

    fun evaluateCommandPlan(
        commandType: String?,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
        realRestrictionsEnabled: Boolean = false,
        verifiedVoidRelease: Boolean = false,
    ): PolicyEnforcementPlan? {
        val requested = tierFromCommand(commandType) ?: return null
        if (requested == PolicyTier.RELEASED && ((balancePaise != 0L && !verifiedVoidRelease) || !isDeviceOwner)) return null
        // Settlement does not turn an unrelated command into permanent deprovisioning.
        if (requested == PolicyTier.UNRESTRICTED || (balancePaise <= 0L && requested != PolicyTier.RELEASED)) {
            return buildEnforcementPlan(PolicyTier.UNRESTRICTED, isDeviceOwner, onHold, 1L, dpd, lockLeaseExpired, realRestrictionsEnabled)
        }
        return buildEnforcementPlan(
            requestedTier = requested,
            isDeviceOwner = isDeviceOwner,
            onHold = onHold,
            balancePaise = balancePaise,
            dpd = dpd,
            lockLeaseExpired = lockLeaseExpired,
            realRestrictionsEnabled = realRestrictionsEnabled,
        )
    }

    fun buildEnforcementPlan(
        requestedTier: PolicyTier,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
        realRestrictionsEnabled: Boolean = false,
    ): PolicyEnforcementPlan {
        if (!isDeviceOwner) {
            return PolicyEnforcementPlan(
                effectiveTier = requestedTier,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = !realRestrictionsEnabled,
            )
        }

        // Safe unlock/release always takes precedence — even when real restrictions are disabled!
        if (requestedTier == PolicyTier.RELEASED || balancePaise <= 0L) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.RELEASED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = true,
                simulatedOnly = false,
            )
        }

        // Dead-man's switch & dispute hold: never leave a borrower restricted.
        if (onHold || lockLeaseExpired || requestedTier == PolicyTier.UNRESTRICTED) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = false,
            )
        }

        // Development / staging safety gate: do not apply real device locks unless explicitly authorized.
        if (!realRestrictionsEnabled) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = true,
            )
        }

        if (requestedTier == PolicyTier.FULL && dpd >= 60) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.FULL,
                lockTaskEnabled = true,
                disallowFactoryReset = true,
                disallowSafeBoot = true,
                disallowAppsControl = true,
                clearDeviceOwner = false,
            )
        }

        if ((requestedTier == PolicyTier.PARTIAL || requestedTier == PolicyTier.FULL) && dpd >= 30) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.PARTIAL,
                lockTaskEnabled = false,
                disallowFactoryReset = true,
                disallowSafeBoot = true,
                disallowAppsControl = true,
                clearDeviceOwner = false,
            )
        }

        return PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
        )
    }
}
