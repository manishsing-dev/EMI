package `in`.emiguard.portal

/**
 * Single source of truth for EMIGuard Android Device Owner restriction and
 * tamper-protection flags. Flip toggles here instead of editing individual
 * receivers, services, activities, or policy managers.
 *
 * Safety invariants preserved regardless of flags:
 * - Zero balance / RELEASE_DEVICE always clears every restriction and Device Owner ownership.
 * - Dispute holds and the 72-hour offline dead-man's switch always unlock restrictions.
 * - Privacy & consent features (background location, remote ringing) remain separately gated.
 */
internal object EmiguardFeatureFlags {
    /** Master switch sourced from EMIGUARD_ENABLE_REAL_RESTRICTIONS via BuildConfig. */
    val REAL_RESTRICTIONS_ENABLED: Boolean
        get() = BuildConfig.ENABLE_REAL_RESTRICTIONS

    /** Block Android Settings -> Factory Reset while an enrolled EMI loan is active. */
    const val BLOCK_FACTORY_RESET_DURING_EMI: Boolean = true

    /** Block Safe Boot while an enrolled EMI loan is active. */
    const val BLOCK_SAFE_BOOT_DURING_EMI: Boolean = true

    /** Block Force Stop / Clear Data / App Controls while an enrolled EMI loan is active. */
    const val BLOCK_APPS_CONTROL_DURING_EMI: Boolean = true

    /** Block uninstalling EMIGuard while an enrolled EMI loan is active. */
    const val BLOCK_UNINSTALL_DURING_EMI: Boolean = true

    /** Apply baseline tamper-protection restrictions immediately on Device Owner provisioning. */
    const val APPLY_PROTECTION_ON_PROVISIONING: Boolean = true

    /** Re-assert baseline tamper-protection restrictions during sync when enrolled, unpaid, and not on hold. */
    const val ENFORCE_PROTECTION_ON_SYNC: Boolean = true

    /** Automatically enter/exit Android Lock Task (kiosk) on Activity resume for FULL_RESTRICTED state. */
    const val AUTO_ENTER_LOCK_TASK_ON_RESUME: Boolean = true
}
