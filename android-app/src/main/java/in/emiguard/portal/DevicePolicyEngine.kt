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

    fun buildEnforcementPlan(
        requestedTier: PolicyTier,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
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

        if (onHold) {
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
