package `in`.emiguard.portal

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.os.Build

/**
 * Separate Safety Guard enterprise recovery boundary.
 *
 * Observing enterprise FRP is not proof that a hardware reset would be blocked.
 * No account identifiers are collected or transmitted and no policy is enabled
 * by a build profile, enrollment, reboot, or periodic synchronization.
 */
internal object CorporateRecoveryPolicy {
    enum class Readiness {
        NOT_CORPORATE_BUILD,
        ASSIGNMENT_UNVERIFIED,
        DEVICE_OWNER_REQUIRED,
        API_UNAVAILABLE,
        OS_STATUS_UNVERIFIED,
        ADMIN_CONFIGURATION_REQUIRED,
        EXISTING_POLICY_REPORTED,
    }

    fun readiness(
        isCorporateBuild: Boolean,
        verifiedCorporateAssignment: Boolean,
        isDeviceOwner: Boolean,
        apiSupported: Boolean,
        frpEvidence: ProtectionEvidence,
    ): Readiness = when {
        !isCorporateBuild -> Readiness.NOT_CORPORATE_BUILD
        !verifiedCorporateAssignment -> Readiness.ASSIGNMENT_UNVERIFIED
        !isDeviceOwner -> Readiness.DEVICE_OWNER_REQUIRED
        !apiSupported || frpEvidence == ProtectionEvidence.UNAVAILABLE -> Readiness.API_UNAVAILABLE
        frpEvidence == ProtectionEvidence.UNVERIFIED -> Readiness.OS_STATUS_UNVERIFIED
        frpEvidence == ProtectionEvidence.ACTIVE -> Readiness.EXISTING_POLICY_REPORTED
        else -> Readiness.ADMIN_CONFIGURATION_REQUIRED
    }

    /** Read the enterprise policy belonging to this admin; never read or report account IDs. */
    fun observe(
        manager: DevicePolicyManager,
        admin: ComponentName,
        owner: Boolean,
    ): ProtectionEvidence =
        DeviceProtectionChecks.observe(owner, Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val policy = manager.getFactoryResetProtectionPolicy(admin)
                policy != null && policy.isFactoryResetProtectionEnabled &&
                    policy.factoryResetProtectionAccounts.isNotEmpty()
            } else false
        }

    /**
     * Mandatory recovery cleanup for an already-authorized permanent release.
     * Applies even on a legacy build if that admin already has a policy, to avoid
     * abandoning a device with an enterprise activation policy still configured.
     */
    fun clearExistingPolicyBeforeRelease(manager: DevicePolicyManager, admin: ComponentName) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            DeviceProtectionChecks.clearExistingEnterpriseFrp(
                supported = true,
                hasPolicy = { manager.getFactoryResetProtectionPolicy(admin) != null },
                clear = { manager.setFactoryResetProtectionPolicy(admin, null) },
            )
        }
    }
}
