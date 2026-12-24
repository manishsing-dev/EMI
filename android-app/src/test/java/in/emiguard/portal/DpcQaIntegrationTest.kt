package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Spare-handset device-management integration QA suite:
 * - Proves recovery & release take precedence over restriction flags.
 * - Verifies simulated vs physically applied state distinction.
 * - Verifies network-loss 72h dead-man's switch & reboot monotonic lease behavior.
 * - Verifies no commercial Google DLC / OEM provider claims authorization without approval.
 */
class DpcQaIntegrationTest {
    private val sampleDpcReport = DeviceCompatibilityEngine.evaluate(
        rawManufacturer = "Xiaomi",
        brand = "Redmi",
        model = "Note 5 Pro",
        firmware = "QA-TEST",
        sdkInt = 34,
        androidRelease = "14",
        hasDeviceAdminFeature = true,
        isDeviceOwner = true,
        realRestrictionsAuthorized = true,
        officialDeviceLockAuthorized = false,
        oemFinancingAuthorized = false,
        managedLabTestMode = true,
    )

    @Test
    fun providerAuthorizationIsNeverFakedForConsumerFinancing() {
        val dlc = OfficialDeviceLockManagerProvider(programAuthorized = false, partner = OfficialDlcPartner.GLOBETEK)
        val dlcClaimed = OfficialDeviceLockManagerProvider(programAuthorized = true, partner = OfficialDlcPartner.TRUSTONIC)
        val oem = AuthorizedOemFinancingProvider(oemAgreementActive = true)
        val lab = ManagedDeviceTestProvider()

        for (provider in listOf(dlc, dlcClaimed, oem, lab)) {
            assertFalse("${provider.kind} must not claim consumer financing authorization", provider.isAuthorizedForConsumerFinancing)
            assertTrue("${provider.kind} must preserve emergency access", provider.supportsEmergencyAccess)
            val decision = provider.evaluate("FULL_RESTRICT", sampleDpcReport, onHold = false, balancePaise = 500_000L, dpd = 90)
            assertFalse(decision.permittedForConsumerFinancing)
            assertFalse(decision.plan.lockTaskEnabled)
        }
    }

    @Test
    fun compatibilityReportsTestOnlyForLabDeviceOwnerAndNeverVerified() {
        assertEquals(AuthorizationStatus.AUTHORIZED_TEST_ONLY, sampleDpcReport.authorizationStatus)
        assertEquals(FinancingProviderKind.MANAGED_DEVICE_TEST, sampleDpcReport.recommendedProvider)
        assertEquals(CompatibilityVerdict.UNTESTED, sampleDpcReport.verdict)

        val unapproved = DeviceCompatibilityEngine.evaluate(
            rawManufacturer = "Samsung",
            brand = "Samsung",
            model = "Galaxy A15",
            firmware = "QA-TEST",
            sdkInt = 34,
            androidRelease = "14",
            hasDeviceAdminFeature = true,
            isDeviceOwner = true,
            realRestrictionsAuthorized = true,
            officialDeviceLockAuthorized = false,
            oemFinancingAuthorized = false,
            managedLabTestMode = false,
        )
        assertEquals(AuthorizationStatus.UNVERIFIED_NOT_AUTHORIZED, unapproved.authorizationStatus)
        assertEquals(FinancingProviderKind.UNSUPPORTED, unapproved.recommendedProvider)
    }

    @Test
    fun simulatedVsPhysicalStateAndEmergencyNumbersAreDistinct() {
        val simulated = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "FULL_RESTRICT",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 100_000L,
            dpd = 90,
            realRestrictionsEnabled = false,
        )!!
        assertTrue(simulated.simulatedOnly)
        assertEquals(PolicyTier.UNRESTRICTED, simulated.effectiveTier)
        assertFalse(simulated.lockTaskEnabled)

        val physical = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "FULL_RESTRICT",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 100_000L,
            dpd = 90,
            realRestrictionsEnabled = true,
        )!!
        assertFalse(physical.simulatedOnly)
        assertEquals(PolicyTier.FULL, physical.effectiveTier)
        assertTrue(physical.lockTaskEnabled)
        assertTrue(physical.keepIncomingCallsAndSms)
        assertEquals(listOf("112", "100", "108"), physical.emergencyNumbers)
    }

    @Test
    fun networkLossAndRebootRecoveryNeverTrapHandset() {
        val now = 1_800_000_000_000L
        // 72h elapsed offline -> dead-man's switch unlocks handset
        assertTrue(DevicePolicyEngine.isLockLeaseExpiredMonotonic(10_000L, 10_000L + 72L * 3_600_000L, now, now))
        val recovered = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 90,
            lockLeaseExpired = true,
            realRestrictionsEnabled = true,
        )
        assertEquals(PolicyTier.UNRESTRICTED, recovered.effectiveTier)
        assertFalse(recovered.lockTaskEnabled)
        assertFalse(recovered.disallowFactoryReset)

        // Release and unlock succeed even when restriction flags are false
        val unlockSafe = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "UNLOCK",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 90,
            realRestrictionsEnabled = false,
        )!!
        assertEquals(PolicyTier.UNRESTRICTED, unlockSafe.effectiveTier)
        assertFalse(unlockSafe.simulatedOnly)

        val releaseSafe = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "RELEASE_DEVICE",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 0L,
            dpd = 0,
            realRestrictionsEnabled = false,
        )!!
        assertTrue(releaseSafe.clearDeviceOwner)
        assertFalse(DevicePolicyEngine.shouldAckReleaseCompleted(clearAttempted = true, isStillDeviceOwner = true))
        assertTrue(DevicePolicyEngine.shouldAckReleaseCompleted(clearAttempted = true, isStillDeviceOwner = false))
    }

    @Test
    fun commandTypeClassificationSeparatesRingLocateAndTierCommands() {
        assertTrue(DevicePolicyEngine.isRingCommand("RING_PHONE"))
        assertTrue(DevicePolicyEngine.isRingCommand("STOP_RING"))
        assertFalse(DevicePolicyEngine.isRingCommand("LOCATE_DEVICE"))
        assertTrue(DevicePolicyEngine.isLocateCommand("LOCATE_DEVICE"))
        assertEquals(PolicyTier.RELEASED, DevicePolicyEngine.tierFromCommand("RELEASE_DEVICE"))
    }

    @Test
    fun pairingQrTriggersExchangeWhileEnrolledDeviceDoesNot() {
        assertTrue(DeviceSyncJobService.shouldExchangePairingToken("pairing_qr"))
        assertTrue(DeviceSyncJobService.shouldExchangePairingToken(" pairing_qr "))
        assertFalse(DeviceSyncJobService.shouldExchangePairingToken("enrolled_device"))
        assertFalse(DeviceSyncJobService.shouldExchangePairingToken(""))
        assertFalse(DeviceSyncJobService.shouldExchangePairingToken(null))
    }
}
