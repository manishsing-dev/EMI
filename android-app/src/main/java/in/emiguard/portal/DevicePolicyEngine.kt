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
    val emergencyNumbers: List<String> = listOf("112", "100", "108"),
    val keepIncomingCallsAndSms: Boolean = true,
)

/**
 * Pure RBI-2026 compliance policy evaluator.
 * Provides defense-in-depth on the handset even if a backend response were stale or misconfigured:
 * - No restrictions when unenrolled, on dispute hold, or fully paid.
 * - No partial restriction before 30 days past due.
 * - No full restriction before 60 days past due.
 * - Permanent release clears Device Owner ownership when balance reaches zero.
 * - Emergency numbers (112, 100, 108) and incoming calls/SMS are always allowed.
 */
internal object DevicePolicyEngine {
    fun parseTier(raw: String?): PolicyTier =
        PolicyTier.entries.firstOrNull { it.wire == raw } ?: PolicyTier.UNRESTRICTED

    private const val MAX_UNVERIFIED_LOCK_MS = 72L * 60L * 60L * 1000L

    fun isLockLeaseExpired(
        lastVerifiedLockAtMs: Long,
        nowMs: Long,
        maxOfflineMs: Long = MAX_UNVERIFIED_LOCK_MS,
    ): Boolean = lastVerifiedLockAtMs > 0L && (nowMs - lastVerifiedLockAtMs) > maxOfflineMs

    /**
     * Generates/verifies a per-device, daily-rotating offline emergency unlock code
     * derived from the loan's QR enrollment token (never a hardcoded master password).
     * Allows immediate unlock at the shop counter even if internet or Supabase is down.
     */
    fun computeEmergencyUnlockCode(enrollmentToken: String, loanId: String, utcDate: String): String {
        val mac = javax.crypto.Mac.getInstance("HmacSHA256")
        mac.init(javax.crypto.spec.SecretKeySpec(enrollmentToken.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal("EMERGENCY_UNLOCK:$loanId:$utcDate".toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        return hex.take(8).uppercase()
    }

    fun verifyEmergencyUnlockCode(
        enrollmentToken: String?,
        loanId: String?,
        inputCode: String,
        utcDate: String = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString(),
    ): Boolean {
        if (enrollmentToken.isNullOrBlank() || loanId.isNullOrBlank()) return false
        val expected = computeEmergencyUnlockCode(enrollmentToken.trim(), loanId.trim(), utcDate)
        val provided = inputCode.trim().uppercase()
        return expected.length == provided.length &&
            java.security.MessageDigest.isEqual(
                expected.toByteArray(Charsets.UTF_8),
                provided.toByteArray(Charsets.UTF_8),
            )
    }

    fun buildEnforcementPlan(
        requestedTier: PolicyTier,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
    ): PolicyEnforcementPlan {
        if (!isDeviceOwner) {
            return PolicyEnforcementPlan(
                effectiveTier = requestedTier,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
            )
        }

        if (requestedTier == PolicyTier.RELEASED || balancePaise <= 0L) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.RELEASED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = true,
            )
        }

        // Dead-man's switch: never leave a borrower trapped if backend verification lapses > 72 hrs.
        if (onHold || lockLeaseExpired) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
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
