package `in`.emiguard.portal

/**
 * Read-only protection evidence. A failed or unsupported OS query is never evidence
 * of active protection. No policy mutation is performed by the probe.
 */
internal enum class ProtectionEvidence(val label: String) {
    ACTIVE("YES"), INACTIVE("NO"), UNAVAILABLE("N/A"), UNVERIFIED("Not verified");
    val active get() = this == ACTIVE
}

internal object DeviceProtectionChecks {
    fun observe(isOwner: Boolean, supported: Boolean = true, read: () -> Boolean): ProtectionEvidence {
        if (!isOwner || !supported) return ProtectionEvidence.UNAVAILABLE
        return try {
            if (read()) ProtectionEvidence.ACTIVE else ProtectionEvidence.INACTIVE
        } catch (_: UnsupportedOperationException) {
            ProtectionEvidence.UNAVAILABLE
        } catch (_: Exception) {
            ProtectionEvidence.UNVERIFIED
        }
    }

    /**
     * Clear only an existing enterprise policy belonging to this device admin.
     * Never configure accounts, change consumer FRP credentials or perform a wipe.
     * An unexpected read/clear failure prevents reporting successful release.
     */
    fun clearExistingEnterpriseFrp(
        supported: Boolean,
        hasPolicy: () -> Boolean,
        clear: () -> Unit,
    ) {
        if (!supported) return
        val configured = try {
            hasPolicy()
        } catch (_: UnsupportedOperationException) {
            // The API is present but this OEM does not implement enterprise FRP.
            return
        }
        if (!configured) return
        clear()
        check(!hasPolicy()) { "Enterprise FRP policy remained active; release needs attention" }
    }
}
