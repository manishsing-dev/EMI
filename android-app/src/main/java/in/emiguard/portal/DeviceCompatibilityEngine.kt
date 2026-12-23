package `in`.emiguard.portal

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

internal enum class SupportedManufacturer(val displayName: String, val oemBackgroundCaveat: String?) {
    SAMSUNG("Samsung", "Check One UI battery optimization exclusions for JobScheduler sync."),
    GOOGLE_PIXEL("Google Pixel", null),
    MOTOROLA("Motorola", null),
    ONEPLUS("OnePlus", "Check OxygenOS battery optimization / App Lock settings."),
    OPPO("Oppo", "ColorOS aggressively suspends background jobs unless excluded by user."),
    REALME("Realme", "Realme UI aggressively restricts background sync unless allowed."),
    VIVO("Vivo", "Funtouch OS may stop background sync without battery optimization exemption."),
    IQOO("iQOO", "OriginOS/Funtouch OS may restrict background sync without exemption."),
    NOTHING("Nothing", null),
    XIAOMI("Xiaomi", "HyperOS/MIUI battery saver & autostart rules may delay background jobs."),
    REDMI("Redmi", "HyperOS/MIUI battery saver & autostart rules may delay background jobs."),
    POCO("POCO", "HyperOS/MIUI battery saver & autostart rules may delay background jobs."),
    INFINIX("Infinix", "XOS Power Marathon may defer periodic background jobs."),
    TECNO("Tecno", "HiOS power saving may defer periodic background jobs."),
    OTHER("Other Android", "Unverified OEM; physical QA required before any pilot use."),
}

internal enum class AuthorizationStatus(val wire: String) {
    SIMULATED_ONLY("simulated_only"),
    UNVERIFIED_NOT_AUTHORIZED("unverified_not_authorized"),
    AUTHORIZED_TEST_ONLY("authorized_test_only"),
    AUTHORIZED_PILOT("authorized_pilot"),
}

internal enum class CompatibilityVerdict(val wire: String) {
    UNTESTED("untested"),
    PARTIAL("partial"),
    SIMULATED_READY("simulated_ready"),
    UNSUPPORTED("unsupported"),
    VERIFIED("verified"),
}

internal data class DeviceCompatibilityReport(
    val manufacturer: SupportedManufacturer,
    val rawManufacturer: String,
    val brand: String,
    val model: String,
    val firmware: String,
    val sdkInt: Int,
    val androidRelease: String,
    val modernAndroid: Boolean,
    val hasDeviceAdminFeature: Boolean,
    val hasDeviceLockManagerApi: Boolean,
    val isDeviceOwner: Boolean,
    val authorizationStatus: AuthorizationStatus,
    val recommendedProvider: FinancingProviderKind,
    val verdict: CompatibilityVerdict,
    val limitations: List<String>,
)

/**
 * Pure, dependency-free universal Android compatibility evaluator.
 * - Uses ONLY documented public Android APIs (Build.*, PackageManager.FEATURE_DEVICE_ADMIN, SDK level).
 * - Never assumes authorization from Android version or Device Owner privilege alone.
 * - Never marks an untested device as VERIFIED / fully compatible.
 */
internal object DeviceCompatibilityEngine {
    const val ANDROID_14_SDK = 34

    fun classifyManufacturer(rawManufacturer: String, rawBrand: String): SupportedManufacturer {
        val m = rawManufacturer.trim().lowercase()
        val b = rawBrand.trim().lowercase()
        val combined = "$b $m"
        return when {
            combined.contains("samsung") -> SupportedManufacturer.SAMSUNG
            combined.contains("pixel") || m == "google" || b == "google" -> SupportedManufacturer.GOOGLE_PIXEL
            combined.contains("motorola") || b == "moto" -> SupportedManufacturer.MOTOROLA
            combined.contains("oneplus") -> SupportedManufacturer.ONEPLUS
            combined.contains("realme") -> SupportedManufacturer.REALME
            combined.contains("oppo") -> SupportedManufacturer.OPPO
            combined.contains("iqoo") -> SupportedManufacturer.IQOO
            combined.contains("vivo") -> SupportedManufacturer.VIVO
            combined.contains("nothing") -> SupportedManufacturer.NOTHING
            combined.contains("poco") -> SupportedManufacturer.POCO
            combined.contains("redmi") -> SupportedManufacturer.REDMI
            combined.contains("xiaomi") || b == "mi" -> SupportedManufacturer.XIAOMI
            combined.contains("infinix") -> SupportedManufacturer.INFINIX
            combined.contains("tecno") -> SupportedManufacturer.TECNO
            else -> SupportedManufacturer.OTHER
        }
    }

    fun evaluate(
        rawManufacturer: String,
        brand: String,
        model: String,
        firmware: String,
        sdkInt: Int,
        androidRelease: String,
        hasDeviceAdminFeature: Boolean,
        isDeviceOwner: Boolean,
        realRestrictionsAuthorized: Boolean = false,
        officialDeviceLockAuthorized: Boolean = false,
        oemFinancingAuthorized: Boolean = false,
        managedLabTestMode: Boolean = false,
    ): DeviceCompatibilityReport {
        val oem = classifyManufacturer(rawManufacturer, brand)
        val modern = sdkInt >= ANDROID_14_SDK
        val hasLockApi = sdkInt >= ANDROID_14_SDK
        val limitations = mutableListOf<String>()

        if (sdkInt < 26) {
            limitations.add("Android SDK $sdkInt is below EMIGuard minimum (API 26 / Android 8.0).")
        }
        if (!modern) {
            limitations.add("Android 14+ (API 34+) is required for official DeviceLockManager API.")
        }
        if (!hasDeviceAdminFeature) {
            limitations.add("Device does not advertise FEATURE_DEVICE_ADMIN.")
        }
        if (!officialDeviceLockAuthorized && !oemFinancingAuthorized) {
            limitations.add("No official Google/OEM consumer financing authorization configured; real restrictions remain disabled.")
        }
        oem.oemBackgroundCaveat?.let(limitations::add)
        limitations.add("Physical multi-OEM recovery & emergency dialer validation pending.")

        val authStatus = when {
            officialDeviceLockAuthorized || oemFinancingAuthorized -> AuthorizationStatus.AUTHORIZED_PILOT
            managedLabTestMode && isDeviceOwner -> AuthorizationStatus.AUTHORIZED_TEST_ONLY
            !realRestrictionsAuthorized -> AuthorizationStatus.SIMULATED_ONLY
            else -> AuthorizationStatus.UNVERIFIED_NOT_AUTHORIZED
        }

        val provider = when {
            sdkInt < 26 -> FinancingProviderKind.UNSUPPORTED
            officialDeviceLockAuthorized && hasLockApi -> FinancingProviderKind.OFFICIAL_DEVICE_LOCK_MANAGER
            oemFinancingAuthorized -> FinancingProviderKind.AUTHORIZED_OEM
            !realRestrictionsAuthorized -> FinancingProviderKind.SIMULATED
            managedLabTestMode && isDeviceOwner && hasDeviceAdminFeature -> FinancingProviderKind.MANAGED_DEVICE_TEST
            else -> FinancingProviderKind.UNSUPPORTED
        }

        val verdict = when {
            sdkInt < 26 -> CompatibilityVerdict.UNSUPPORTED
            provider == FinancingProviderKind.SIMULATED -> CompatibilityVerdict.SIMULATED_READY
            else -> CompatibilityVerdict.UNTESTED
        }

        return DeviceCompatibilityReport(
            manufacturer = oem,
            rawManufacturer = rawManufacturer,
            brand = brand,
            model = model,
            firmware = firmware,
            sdkInt = sdkInt,
            androidRelease = androidRelease,
            modernAndroid = modern,
            hasDeviceAdminFeature = hasDeviceAdminFeature,
            hasDeviceLockManagerApi = hasLockApi,
            isDeviceOwner = isDeviceOwner,
            authorizationStatus = authStatus,
            recommendedProvider = provider,
            verdict = verdict,
            limitations = limitations,
        )
    }

    fun inspectDevice(context: Context): DeviceCompatibilityReport = evaluate(
        rawManufacturer = Build.MANUFACTURER.orEmpty(),
        brand = Build.BRAND.orEmpty(),
        model = Build.MODEL.orEmpty(),
        firmware = Build.DISPLAY.orEmpty(),
        sdkInt = Build.VERSION.SDK_INT,
        androidRelease = Build.VERSION.RELEASE.orEmpty(),
        hasDeviceAdminFeature = context.packageManager.hasSystemFeature(PackageManager.FEATURE_DEVICE_ADMIN),
        isDeviceOwner = DeviceControlManager.isDeviceOwner(context),
        realRestrictionsAuthorized = EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED,
    )
}
