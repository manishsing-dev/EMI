package `in`.emiguard.portal

import android.app.admin.DevicePolicyManager
import android.app.admin.FactoryResetProtectionPolicy
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject

/**
 * Separate Safety Guard enterprise recovery boundary.
 *
 * Observing enterprise FRP is not proof that a hardware reset would be blocked.
 * No policy is enabled merely by a build profile, enrollment or reboot.
 * Opt-in requires a current server-approved corporate assignment; account IDs
 * are never persisted locally, logged or included in telemetry.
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

    fun activationAllowed(corporateBuild: Boolean, verifiedAssignment: Boolean,
                          realPoliciesEnabled: Boolean, owner: Boolean, supported: Boolean): Boolean =
        corporateBuild && verifiedAssignment && realPoliciesEnabled && owner && supported

    /** Company-only policy handling; not called by the Customer app's consumer profile. */
    fun reconcileApprovedPolicy(
        context: Context,
        agreementId: String,
        verifiedAssignment: Boolean,
        response: JSONObject,
    ): String {
        val manager = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val owner = runCatching { manager.isDeviceOwnerApp(context.packageName) }.getOrDefault(false)
        if (BuildConfig.DEBUG || !activationAllowed(BuildConfig.IS_CORPORATE_MDM, verifiedAssignment,
                EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED, owner,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)) return "NOT_AUTHORIZED"
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "UNAVAILABLE"
        val admin = ComponentName(context, EmiguardDeviceAdminReceiver::class.java)
        val prefs = context.getSharedPreferences("corporate_recovery_policy", Context.MODE_PRIVATE)
        val marker = prefs.getString("assignment", null)
        return try {
            val policy = manager.getFactoryResetProtectionPolicy(admin)
            val action = response.optString("action")
            if (action == "clear") {
                // A clearing command may remove only a policy managed for this assignment.
                if (policy != null && marker != agreementId) return "MANUAL_REVIEW_EXISTING_POLICY"
                clearExistingPolicyBeforeRelease(context, manager, admin)
                check(prefs.edit().remove("assignment").commit())
                return "CLEARED"
            }
            if (action != "approved") return "NOT_CONFIGURED"
            if (!DeviceCapabilityInspector.collect(context, owner, ProtectionEvidence.UNVERIFIED)
                    .optBoolean("gms_available", false)) return "UNAVAILABLE"
            val revision = response.optString("revision")
            if (runCatching { java.util.UUID.fromString(revision) }.isFailure) return "INVALID_CONFIGURATION"
            val items = response.optJSONArray("account_ids") ?: return "INVALID_CONFIGURATION"
            if (items.length() != 2) return "INVALID_CONFIGURATION"
            val ids = (0 until items.length()).map { items.optString(it) }
            if (ids.toSet().size != 2 || ids.any { !it.matches(Regex("^[1-9][0-9]{9,29}$")) })
                return "INVALID_CONFIGURATION"
            if (policy != null) {
                if (policy.isFactoryResetProtectionEnabled &&
                    policy.factoryResetProtectionAccounts.toSet() == ids.toSet()) {
                    return if (marker == agreementId) {
                        notifyFrpChanged(context)
                        "POLICY_REPORTED"
                    } else "EXISTING_POLICY_REPORTED"
                }
                // No remote rotation/overwrite of a previously configured Android policy.
                return "MANUAL_REVIEW_EXISTING_POLICY"
            }
            if (marker != null && marker != agreementId) return "MANUAL_REVIEW_ASSIGNMENT_CHANGED"
            // Record this assignment before the OS mutation, for safe cleanup if interrupted.
            check(prefs.edit().putString("assignment", agreementId).commit())
            manager.setFactoryResetProtectionPolicy(admin,
                FactoryResetProtectionPolicy.Builder()
                    .setFactoryResetProtectionAccounts(ids)
                    .setFactoryResetProtectionEnabled(true)
                    .build())
            notifyFrpChanged(context)
            val observed = manager.getFactoryResetProtectionPolicy(admin)
            if (observed == null || !observed.isFactoryResetProtectionEnabled ||
                observed.factoryResetProtectionAccounts.toSet() != ids.toSet()) {
                // Restore the prior state (there was no admin policy) rather than leave
                // an unverified policy in place. Never report this as settled or active.
                clearExistingPolicyBeforeRelease(context, manager, admin)
                check(prefs.edit().remove("assignment").commit())
                return "VERIFICATION_FAILED"
            }
            "POLICY_REPORTED"
        } catch (_: UnsupportedOperationException) {
            "UNAVAILABLE"
        } catch (_: Exception) {
            "OS_POLICY_ERROR"
        }
    }

    fun clearOnVerifiedModeExit(context: Context, agreementId: String, manager: DevicePolicyManager, admin: ComponentName) {
        val marker = context.getSharedPreferences("corporate_recovery_policy", Context.MODE_PRIVATE)
            .getString("assignment", null)
        if (marker == agreementId) clearExistingPolicyBeforeRelease(context, manager, admin)
    }

    private fun notifyFrpChanged(context: Context) {
        context.sendBroadcast(Intent("com.google.android.gms.auth.FRP_CONFIG_CHANGED")
            .setPackage("com.google.android.gms"))
    }

    /**
     * Mandatory recovery cleanup for an already-authorized permanent release.
     * Applies even on a legacy build if that admin already has a policy, to avoid
     * abandoning a device with an enterprise activation policy still configured.
     */
    fun clearExistingPolicyBeforeRelease(context: Context, manager: DevicePolicyManager, admin: ComponentName) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            DeviceProtectionChecks.clearExistingEnterpriseFrp(
                supported = true,
                hasPolicy = { manager.getFactoryResetProtectionPolicy(admin) != null },
                clear = {
                    manager.setFactoryResetProtectionPolicy(admin, null)
                    notifyFrpChanged(context)
                },
            )
        }
        // A metadata write failure must not prevent an otherwise verified customer-safe release.
        context.getSharedPreferences("corporate_recovery_policy", Context.MODE_PRIVATE)
            .edit().remove("assignment").apply()
    }
}
