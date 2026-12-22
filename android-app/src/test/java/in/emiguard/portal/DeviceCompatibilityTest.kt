package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceCompatibilityTest {
    @Test
    fun classifiesAll14TargetManufacturers() {
        val cases = listOf(
            Triple("samsung", "samsung", SupportedManufacturer.SAMSUNG),
            Triple("Google", "google", SupportedManufacturer.GOOGLE_PIXEL),
            Triple("motorola", "motorola", SupportedManufacturer.MOTOROLA),
            Triple("OnePlus", "OnePlus", SupportedManufacturer.ONEPLUS),
            Triple("OPPO", "OPPO", SupportedManufacturer.OPPO),
            Triple("realme", "realme", SupportedManufacturer.REALME),
            Triple("vivo", "vivo", SupportedManufacturer.VIVO),
            Triple("vivo", "iQOO", SupportedManufacturer.IQOO),
            Triple("Nothing", "Nothing", SupportedManufacturer.NOTHING),
            Triple("Xiaomi", "Xiaomi", SupportedManufacturer.XIAOMI),
            Triple("Xiaomi", "Redmi", SupportedManufacturer.REDMI),
            Triple("Xiaomi", "POCO", SupportedManufacturer.POCO),
            Triple("INFINIX", "Infinix", SupportedManufacturer.INFINIX),
            Triple("TECNO", "TECNO", SupportedManufacturer.TECNO),
        )
        for ((mfg, brand, expected) in cases) {
            assertEquals(expected, DeviceCompatibilityEngine.classifyManufacturer(mfg, brand))
        }
    }

    @Test
    fun neverClaimsVerifiedOrConsumerAuthorizedWithoutExplicitProgram() {
        val pixel16 = DeviceCompatibilityEngine.evaluate(
            rawManufacturer = "Google",
            brand = "google",
            model = "Pixel 9",
            firmware = "AP4A.250105.002",
            sdkInt = 36,
            androidRelease = "16",
            hasDeviceAdminFeature = true,
            isDeviceOwner = true,
            realRestrictionsAuthorized = false,
        )
        assertTrue(pixel16.modernAndroid)
        assertTrue(pixel16.hasDeviceLockManagerApi)
        assertEquals(AuthorizationStatus.SIMULATED_ONLY, pixel16.authorizationStatus)
        assertEquals(FinancingProviderKind.SIMULATED, pixel16.recommendedProvider)
        assertEquals(CompatibilityVerdict.SIMULATED_READY, pixel16.verdict)

        val provider = ProviderRouter.select(pixel16, managedLabMode = true)
        // ManagedDeviceTestProvider must NEVER claim authorization for consumer financing!
        assertEquals(FinancingProviderKind.MANAGED_DEVICE_TEST, provider.kind)
        assertFalse(provider.isAuthorizedForConsumerFinancing)
        val decision = provider.evaluate("FULL_RESTRICT", pixel16, false, 500_000L, 90)
        assertFalse(decision.permittedForConsumerFinancing)
        assertFalse(decision.plan.lockTaskEnabled)
    }

    @Test
    fun officialProviderRejectsUnauthorizedOrPreAndroid14Devices() {
        val oldSdk = DeviceCompatibilityEngine.evaluate(
            rawManufacturer = "Samsung",
            brand = "samsung",
            model = "SM-A52",
            firmware = "T1",
            sdkInt = 33,
            androidRelease = "13",
            hasDeviceAdminFeature = true,
            isDeviceOwner = true,
            officialDeviceLockAuthorized = true,
        )
        val unauth = OfficialDeviceLockManagerProvider(programAuthorized = false)
            .evaluate("FULL_RESTRICT", oldSdk, false, 500_000L, 90)
        assertEquals(FinancingProviderKind.UNSUPPORTED, unauth.provider)
        assertFalse(unauth.permittedForConsumerFinancing)

        val pre14 = OfficialDeviceLockManagerProvider(programAuthorized = true)
            .evaluate("FULL_RESTRICT", oldSdk, false, 500_000L, 90)
        assertEquals(FinancingProviderKind.UNSUPPORTED, pre14.provider)
        assertFalse(pre14.permittedForConsumerFinancing)
    }

    @Test
    fun belowApi26IsMarkedUnsupported() {
        val old = DeviceCompatibilityEngine.evaluate(
            rawManufacturer = "Other",
            brand = "generic",
            model = "Legacy",
            firmware = "1.0",
            sdkInt = 24,
            androidRelease = "7.0",
            hasDeviceAdminFeature = false,
            isDeviceOwner = false,
        )
        assertEquals(CompatibilityVerdict.UNSUPPORTED, old.verdict)
        assertEquals(FinancingProviderKind.UNSUPPORTED, old.recommendedProvider)
    }

    @Test
    fun globetekAndTrustonicPartnerContractsStayUnauthorizedByDefault() {
        val globetek = OfficialDeviceLockManagerProvider(
            programAuthorized = false,
            partner = OfficialDlcPartner.GLOBETEK,
        )
        val trustonic = OfficialDeviceLockManagerProvider(
            programAuthorized = false,
            partner = OfficialDlcPartner.TRUSTONIC,
        )
        assertEquals(OfficialDlcPartner.GLOBETEK, globetek.partner)
        assertEquals(OfficialDlcPartner.TRUSTONIC, trustonic.partner)
        assertFalse(globetek.isAuthorizedForConsumerFinancing)
        assertFalse(trustonic.isAuthorizedForConsumerFinancing)
    }
}
