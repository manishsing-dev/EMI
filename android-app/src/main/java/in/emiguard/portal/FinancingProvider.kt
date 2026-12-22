package `in`.emiguard.portal

internal enum class FinancingProviderKind(val wire: String) {
    SIMULATED("simulated"),
    MANAGED_DEVICE_TEST("managed_device_test"),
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
    override val isAuthorizedForConsumerFinancing get() = programAuthorized
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision {
        if (!programAuthorized || !report.hasDeviceLockManagerApi) {
            return ProviderDecision(
                provider = FinancingProviderKind.UNSUPPORTED,
                permittedForConsumerFinancing = false,
                plan = DevicePolicyEngine.buildEnforcementPlan(
                    PolicyTier.UNRESTRICTED,
                    isDeviceOwner = false,
                    onHold = true,
                    balancePaise = balancePaise,
                    dpd = dpd,
                    realRestrictionsEnabled = false,
                ),
                reason = "Official DeviceLockManager authorization or API 34+ unavailable.",
            )
        }
        return ProviderDecision(
            provider = kind,
            permittedForConsumerFinancing = true,
            plan = DevicePolicyEngine.evaluateCommandPlan(
                commandType = commandType,
                isDeviceOwner = report.isDeviceOwner,
                onHold = onHold,
                balancePaise = balancePaise,
                dpd = dpd,
                lockLeaseExpired = lockLeaseExpired,
                realRestrictionsEnabled = true,
            ) ?: PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
            ),
            reason = "Official DeviceLockManager financing provider authorized.",
        )
    }
}

/** Placeholder contract for authorized OEM financing SDK/API agreements (never silently enabled). */
internal class AuthorizedOemFinancingProvider(
    private val oemAgreementActive: Boolean,
) : FinancingProvider {
    override val kind = FinancingProviderKind.AUTHORIZED_OEM
    override val isAuthorizedForConsumerFinancing get() = oemAgreementActive
    override val supportsEmergencyAccess = true
    override fun evaluate(
        commandType: String?,
        report: DeviceCompatibilityReport,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean,
    ): ProviderDecision {
        if (!oemAgreementActive) {
            return UnsupportedDeviceProvider("No active OEM financing agreement.").evaluate(
                commandType, report, onHold, balancePaise, dpd, lockLeaseExpired,
            )
        }
        return ProviderDecision(
            provider = kind,
            permittedForConsumerFinancing = true,
            plan = DevicePolicyEngine.evaluateCommandPlan(
                commandType = commandType,
                isDeviceOwner = report.isDeviceOwner,
                onHold = onHold,
                balancePaise = balancePaise,
                dpd = dpd,
                lockLeaseExpired = lockLeaseExpired,
                realRestrictionsEnabled = true,
            ) ?: PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
            ),
            reason = "Authorized OEM financing provider active for ${report.manufacturer.displayName}.",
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

internal object ProviderRouter {
    fun select(
        report: DeviceCompatibilityReport,
        officialDeviceLockAuthorized: Boolean = false,
        oemAgreementActive: Boolean = false,
        managedLabMode: Boolean = false,
    ): FinancingProvider = when {
        report.sdkInt < 26 -> UnsupportedDeviceProvider("Android API below minimum (26).")
        officialDeviceLockAuthorized && report.hasDeviceLockManagerApi -> OfficialDeviceLockManagerProvider(true)
        oemAgreementActive -> AuthorizedOemFinancingProvider(true)
        managedLabMode && report.isDeviceOwner -> ManagedDeviceTestProvider()
        report.recommendedProvider == FinancingProviderKind.SIMULATED -> SimulatedFinancingProvider()
        else -> UnsupportedDeviceProvider()
    }
}
