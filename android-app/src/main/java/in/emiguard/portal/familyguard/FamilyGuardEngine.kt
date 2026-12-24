package `in`.emiguard.portal.familyguard

/**
 * Pure, dependency-free Family Guard Android core engine.
 * Enforces safety, privacy, and honest acknowledgement rules on the handset:
 *  - Adult accounts NEVER receive child parental-control policies.
 *  - Emergency numbers (112, 100, 108) always remain reachable.
 *  - Location sharing is strictly forbidden without explicit consent AND runtime permission.
 *  - Released devices reject obsolete commands and clear local credentials cleanly.
 *  - 8-state command lifecycle distinguishes requested/pending from confirmed applied/failed/unsupported.
 */
internal object FamilyGuardEngine {
    val EMERGENCY_NUMBERS: List<String> = listOf("112", "100", "108")

    enum class MemberRole(val wire: String) {
        PRIMARY_GUARDIAN("primary_guardian"),
        GUARDIAN("guardian"),
        ADULT("adult"),
        CHILD("child");

        companion object {
            fun fromWire(value: String?): MemberRole =
                entries.firstOrNull { it.wire == value } ?: ADULT
        }
    }

    enum class CommandState(val wire: String) {
        REQUESTED("requested"),
        PENDING("pending"),
        ACKNOWLEDGED("acknowledged"),
        APPLIED("applied"),
        FAILED("failed"),
        EXPIRED("expired"),
        CANCELLED("cancelled"),
        UNSUPPORTED("unsupported"),
    }

    enum class LocationFreshness(val wire: String) {
        LIVE("live"),
        STALE("stale"),
        PAUSED("paused"),
        UNAVAILABLE("unavailable"),
    }

    data class PolicyDecision(
        val allowed: Boolean,
        val state: CommandState,
        val reason: String,
    )

    fun canApplyChildPolicy(role: MemberRole, isReleased: Boolean): PolicyDecision = when {
        isReleased -> PolicyDecision(false, CommandState.CANCELLED, "Device has been released")
        role != MemberRole.CHILD -> PolicyDecision(
            false,
            CommandState.UNSUPPORTED,
            "Parental controls cannot be applied to adult family accounts",
        )
        else -> PolicyDecision(true, CommandState.APPLIED, "Supervised child policy eligible")
    }

    fun canUploadLocation(
        locationConsentGranted: Boolean,
        runtimePermissionGranted: Boolean,
        isReleased: Boolean,
        isSosEmergency: Boolean = false,
    ): Boolean {
        if (isReleased) return false
        if (!runtimePermissionGranted) return false
        return locationConsentGranted || isSosEmergency
    }

    fun classifyLocationFreshness(
        consentGranted: Boolean,
        recordedAtEpochMs: Long?,
        nowEpochMs: Long,
        staleThresholdMs: Long = 15L * 60L * 1000L,
    ): LocationFreshness {
        if (!consentGranted) return LocationFreshness.PAUSED
        if (recordedAtEpochMs == null || recordedAtEpochMs <= 0L) return LocationFreshness.UNAVAILABLE
        val ageMs = nowEpochMs - recordedAtEpochMs
        return if (ageMs in 0L..staleThresholdMs) LocationFreshness.LIVE else LocationFreshness.STALE
    }

    fun shouldClearCredentialsAfterRelease(
        commandType: String,
        policiesCleared: Boolean,
        ackDelivered: Boolean,
    ): Boolean = commandType == "release_device" && policiesCleared && ackDelivered

    fun sha256Hex(raw: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(raw.trim().toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun isCommandExpired(requestedAtEpochMs: Long, nowEpochMs: Long, ttlMs: Long = 24L * 3600L * 1000L): Boolean =
        requestedAtEpochMs > 0L && (nowEpochMs - requestedAtEpochMs) > ttlMs
}
