package `in`.emiguard.portal

internal enum class FinancingProviderKind(val wire: String) {
    SIMULATED("simulated"),
    MANAGED_DEVICE_TEST("managed_device_test"),
    CORPORATE_MDM("corporate_mdm"),
    OFFICIAL_DEVICE_LOCK_MANAGER("official_device_lock_manager"),
    AUTHORIZED_OEM("authorized_oem"),
    UNSUPPORTED("unsupported"),
}

internal data class ProviderDecision(
    val provider: FinancingProviderKind,
    val permittedForConsumerFinancing: Boolean,
    val plan: PolicyEnforcementPlan,
    val reason: String,
)

internal interface FinancingProvider {
    val kind: FinancingProviderKind
    val isAuthorizedForConsumerFinancing: Boolean
    val supportsEmergencyAccess: Boolean
    fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
    ): ProviderDecision
}

/** Default development/staging provider: never locks or alters real device settings. */
internal class SimulatedFinancingProvider : FinancingProvider {
    override val kind = FinancingProviderKind.SIMULATED
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision = ProviderDecision(
        provider = kind,
        permittedForConsumerFinancing = false,
        plan = DevicePolicyEngine.evaluateCommandPlan(
            commandType = commandType,
            isDeviceOwner = report.isDeviceOwner,
            onHold = onHold,
            balancePaise = balancePaise,
            dpd = dpd,
            lockLeaseExpired = lockLeaseExpired,
            realRestrictionsEnabled = false,
        ) ?: PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
            simulatedOnly = true,
        ),
        reason = "Simulated provider active; real consumer financing restrictions are disabled.",
    )
}

/** Ordinary company-owned / lab testing provider — explicitly NOT authorized for consumer loans. */
internal class ManagedDeviceTestProvider : FinancingProvider {
    override val kind = FinancingProviderKind.MANAGED_DEVICE_TEST
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision = ProviderDecision(
        provider = kind,
        permittedForConsumerFinancing = false,
        plan = PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = balancePaise <= 0L || commandType == "RELEASE_DEVICE",
            simulatedOnly = !(balancePaise <= 0L || commandType == "RELEASE_DEVICE"),
        ),
        reason = "Lab managed-device testing only; cannot be substituted for consumer financing restrictions.",
    )
}

/** Google-confirmed Device Lock Controller partner tracks (reserved for future authorized integration). */
internal enum class OfficialDlcPartner(val displayName: String) {
    UNASSIGNED("Unassigned"),
    GLOBETEK("Globetek"),
    TRUSTONIC("Trustonic"),
}

/** Placeholder contract for official Android 14+ DeviceLockManager (via Globetek / Trustonic) once authorized. */
internal class OfficialDeviceLockManagerProvider(
    private val programAuthorized: Boolean,
    val partner: OfficialDlcPartner = OfficialDlcPartner.UNASSIGNED,
) : FinancingProvider {
    override val kind = FinancingProviderKind.OFFICIAL_DEVICE_LOCK_MANAGER
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision {
        val reason = if (!programAuthorized) "No approved provider agreement." else "Official provider adapter and device authorization are unverified."
        return UnsupportedDeviceProvider(reason).evaluate(
            commandType, report, onHold, balancePaise, dpd, lockLeaseExpired,
        )
    }
}

/** Placeholder contract for authorized OEM financing SDK/API agreements (never silently enabled). */
internal class AuthorizedOemFinancingProvider(
    private val oemAgreementActive: Boolean,
) : FinancingProvider {
    override val kind = FinancingProviderKind.AUTHORIZED_OEM
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision {
        val reason = if (!oemAgreementActive) "No approved provider agreement." else "OEM adapter and device authorization are unverified."
        return UnsupportedDeviceProvider(reason).evaluate(
            commandType, report, onHold, balancePaise, dpd, lockLeaseExpired,
        )
    }
}

internal class UnsupportedDeviceProvider(
    private val detail: String = "Device or authorization unsupported for financing restrictions.",
) : FinancingProvider {
    override val kind = FinancingProviderKind.UNSUPPORTED
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision = ProviderDecision(
        provider = kind,
        permittedForConsumerFinancing = false,
        plan = PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
            simulatedOnly = true,
        ),
        reason = detail,
    )
}

/**
 * Company-owned employee sales device provider (Android Enterprise Device Owner MDM).
 * - NOT for consumer EMI financing (`isAuthorizedForConsumerFinancing = false`).
 * - Enables full corporate asset control (lock, unlock, anti-tamper, release) without DPD/loan rules.
 * - Keeps emergency dialer (112/100/108), Unlock, Stop Ring, and admin-only Release intact.
 */
internal class CorporateMdmProvider : FinancingProvider {
    override val kind = FinancingProviderKind.CORPORATE_MDM
    override val isAuthorizedForConsumerFinancing = false
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision = ProviderDecision(
        provider = kind,
        permittedForConsumerFinancing = false,
        plan = DevicePolicyEngine.evaluateCommandPlan(
            commandType = commandType,
            isDeviceOwner = report.isDeviceOwner,
            onHold = false,
            balancePaise = balancePaise,
            dpd = dpd,
            lockLeaseExpired = lockLeaseExpired,
            realRestrictionsEnabled = true,
            corporateMdmMode = true,
        ) ?: PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
            simulatedOnly = true,
        ),
        reason = "Corporate-owned MDM mode active (Android Enterprise Device Owner).",
    )
}

internal object ProviderRouter {
    fun select(
        report: DeviceCompatibilityReport,
        officialDeviceLockAuthorized: Boolean = false,
        oemAgreementActive: Boolean = false,
        managedLabMode: Boolean = false,
        corporateMdmMode: Boolean = false,
    ): FinancingProvider = when {
        report.sdkInt < 26 -> UnsupportedDeviceProvider("Android API below minimum (26).")
        corporateMdmMode && report.isDeviceOwner -> CorporateMdmProvider()
        officialDeviceLockAuthorized && report.hasDeviceLockManagerApi -> OfficialDeviceLockManagerProvider(true)
        oemAgreementActive -> AuthorizedOemFinancingProvider(true)
        managedLabMode && report.isDeviceOwner -> ManagedDeviceTestProvider()
        report.recommendedProvider == FinancingProviderKind.SIMULATED -> SimulatedFinancingProvider()
        else -> UnsupportedDeviceProvider()
    }
}
