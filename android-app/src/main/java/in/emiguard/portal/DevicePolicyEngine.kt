package `in`.emiguard.portal

internal enum class PolicyTier(val wire: String) {
    UNRESTRICTED("unrestricted"),
    PARTIAL("partial"),
    FULL("full"),
    RELEASED("released"),
}

internal data class PolicyEnforcementPlan(
    val effectiveTier: PolicyTier,
    val lockTaskEnabled: Boolean,
    val disallowFactoryReset: Boolean,
    val disallowSafeBoot: Boolean,
    val disallowAppsControl: Boolean,
    val clearDeviceOwner: Boolean,
    val simulatedOnly: Boolean = false,
    val emergencyNumbers: List<String> = listOf("112", "100", "108"),
    val keepIncomingCallsAndSms: Boolean = true,
)

internal data class PolicyApplyResult(
    val ok: Boolean,
    val verifiedState: String,
    val detail: String = "",
)

/**
 * Provisional financing policy evaluator. Thresholds require independent review.
 * Provides defense-in-depth on the handset even if a backend response were stale or misconfigured:
 * - Real restrictions stay disabled by default (`realRestrictionsEnabled = false`) until authorized.
 * - No restrictions when unenrolled, on dispute hold, or fully paid.
 * - No partial restriction before 30 days past due.
 * - No full restriction before 60 days past due.
 * - Permanent release clears Device Owner ownership when balance reaches zero.
 * - Emergency numbers (112, 100, 108) and incoming calls/SMS are always allowed.
 */
internal object DevicePolicyEngine {
    fun parseTier(raw: String?): PolicyTier =
        PolicyTier.entries.firstOrNull { it.wire == raw } ?: PolicyTier.UNRESTRICTED

    fun tierFromCommand(commandType: String?): PolicyTier? = when (commandType) {
        "PARTIAL_RESTRICT" -> PolicyTier.PARTIAL
        "FULL_RESTRICT" -> PolicyTier.FULL
        "UNLOCK" -> PolicyTier.UNRESTRICTED
        "RELEASE_DEVICE" -> PolicyTier.RELEASED
        else -> null
    }

    fun isRingCommand(commandType: String?): Boolean =
        commandType == "RING_PHONE" || commandType == "STOP_RING"

    fun isLocateCommand(commandType: String?): Boolean =
        commandType == "LOCATE_DEVICE"

    fun isWipeCommand(commandType: String?): Boolean =
        commandType == "WIPE_DEVICE"

    /**
     * Prevents stale/out-of-order or duplicate policy commands from regressing device state.
     * Commands without a numeric seq are allowed (legacy compatibility).
     */
    fun shouldSkipStaleCommand(cmdSeq: Long, lastAppliedSeq: Long): Boolean =
        cmdSeq > 0L && lastAppliedSeq > 0L && cmdSeq <= lastAppliedSeq

    /**
     * Prevents premature RELEASE_DEVICE acknowledgment:
     * ACK "ACKED" ONLY after the OS confirms Device Owner ownership has been cleared.
     */
    fun shouldAckReleaseCompleted(clearAttempted: Boolean, isStillDeviceOwner: Boolean): Boolean =
        clearAttempted && !isStillDeviceOwner

    private const val MAX_UNVERIFIED_LOCK_MS = 72L * 60L * 60L * 1000L
    private const val CREDENTIAL_RENEW_WINDOW_MS = 14L * 24L * 60L * 60L * 1000L

    fun isLockLeaseExpired(
        lastVerifiedLockAtMs: Long,
        nowMs: Long,
        maxOfflineMs: Long = MAX_UNVERIFIED_LOCK_MS,
    ): Boolean = lastVerifiedLockAtMs > 0L && (nowMs < lastVerifiedLockAtMs || nowMs - lastVerifiedLockAtMs >= maxOfflineMs)

    /**
     * Monotonic lease check immune to wall-clock rollback.
     * Falls back to wall-clock only when the device rebooted (currentElapsedMs < lastVerifiedElapsedMs),
     * preventing a user setting the clock backwards from auto-unlocking a restricted device.
     */
    fun isLockLeaseExpiredMonotonic(
        lastVerifiedElapsedMs: Long,
        currentElapsedMs: Long,
        lastVerifiedWallMs: Long,
        currentWallMs: Long,
        maxOfflineMs: Long = MAX_UNVERIFIED_LOCK_MS,
    ): Boolean {
        if (lastVerifiedElapsedMs > 0L && currentElapsedMs >= lastVerifiedElapsedMs) {
            return currentElapsedMs - lastVerifiedElapsedMs >= maxOfflineMs
        }
        return lastVerifiedWallMs > 0L && currentWallMs >= lastVerifiedWallMs && currentWallMs - lastVerifiedWallMs >= maxOfflineMs
    }

    /** Returns true when an enrolled_device credential is within 14 days of expiry. */
    fun shouldRenewCredential(expiresAtEpochMs: Long, nowMs: Long, windowMs: Long = CREDENTIAL_RENEW_WINDOW_MS): Boolean =
        expiresAtEpochMs > 0L && expiresAtEpochMs - nowMs <= windowMs

    // Only restoration is authorized. A ticket can never remove ownership or set a restriction.
    fun restorationDeadline(
        enrollmentToken: String?, loanId: String?, input: String,
        now: Long, lastUsed: Long,
    ): Long? {
        if (loanId.isNullOrBlank() || enrollmentToken.isNullOrBlank()) return null
        val code = input.trim().replace("-", "").uppercase(java.util.Locale.ROOT)
        if (!code.matches(Regex("[0-9A-F]{24}"))) return null
        val expires = code.take(8).toLong(16)
        if (expires <= now || expires > now + 600 || expires <= lastUsed) return null
        val key = java.security.MessageDigest.getInstance("SHA-256").digest(enrollmentToken.trim().toByteArray(Charsets.UTF_8))
        val mac = javax.crypto.Mac.getInstance("HmacSHA256")
        mac.init(javax.crypto.spec.SecretKeySpec(key, "HmacSHA256"))
        val bytes = mac.doFinal("EMIGUARD-RESTORE-1:$loanId:$expires".toByteArray(Charsets.UTF_8))
        val provided = code.drop(8).chunked(2).map { it.toInt(16).toByte() }.toByteArray()
        return if (java.security.MessageDigest.isEqual(bytes.copyOf(8), provided)) expires else null
    }

    internal data class Ed25519RestoreCode(
        val loanId: String,
        val expires: Long,
        val signatureBase64Url: String,
    )

    /**
     * Parses either:
     * - Compact string: `ed25519-v1:<loan-uuid>:<expires-epoch-sec>:<base64url-signature>`
     * - JSON response from `sign-restore-code`: `{"format":"ed25519-v1","loan":"...","expires":123,"signature":"..."}`
     */
    fun parseEd25519RestoreCode(raw: String): Ed25519RestoreCode? {
        val text = raw.trim()
        if (text.startsWith("ed25519-v1:")) {
            val parts = text.split(':')
            if (parts.size != 4) return null
            val exp = parts[2].toLongOrNull() ?: return null
            val loan = parts[1].trim()
            val sig = parts[3].trim()
            if (loan.isEmpty() || sig.isEmpty()) return null
            return Ed25519RestoreCode(loan, exp, sig)
        }
        if (text.startsWith("{") && text.contains("ed25519-v1")) {
            val loan = Regex("\"loan\"\\s*:\\s*\"([^\"]+)\"").find(text)?.groupValues?.get(1)?.trim() ?: return null
            val exp = Regex("\"expires\"\\s*:\\s*(\\d+)").find(text)?.groupValues?.get(1)?.toLongOrNull() ?: return null
            val sig = Regex("\"signature\"\\s*:\\s*\"([^\"]+)\"").find(text)?.groupValues?.get(1)?.trim() ?: return null
            return Ed25519RestoreCode(loan, exp, sig)
        }
        return null
    }

    /**
     * Verifies a server-signed Ed25519 offline restoration ticket produced by
     * `supabase/functions/sign-restore-code/index.ts`.
     * Message format: `EMIGUARD-RESTORE-ED25519:<loan>:<expires>`.
     * Private key NEVER exists on the handset; only the SPKI X.509 public key is used.
     */
    fun restorationDeadlineEd25519(
        publicKeyPemOrBase64: String?,
        loanId: String?,
        rawInput: String,
        now: Long,
        lastUsed: Long,
    ): Long? {
        if (loanId.isNullOrBlank() || publicKeyPemOrBase64.isNullOrBlank()) return null
        val parsed = parseEd25519RestoreCode(rawInput) ?: return null
        if (!parsed.loanId.equals(loanId.trim(), ignoreCase = true)) return null
        if (parsed.expires <= now || parsed.expires > now + 600 || parsed.expires <= lastUsed) return null
        return runCatching {
            val cleanKey = publicKeyPemOrBase64
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replace(Regex("\\s+"), "")
            val keyBytes = java.util.Base64.getDecoder().decode(cleanKey)
            val publicKey = java.security.KeyFactory.getInstance("Ed25519")
                .generatePublic(java.security.spec.X509EncodedKeySpec(keyBytes))
            val sigBytes = java.util.Base64.getUrlDecoder().decode(parsed.signatureBase64Url)
            val message = "EMIGUARD-RESTORE-ED25519:${parsed.loanId}:${parsed.expires}".toByteArray(Charsets.UTF_8)
            val verifier = java.security.Signature.getInstance("Ed25519")
            verifier.initVerify(publicKey)
            verifier.update(message)
            if (verifier.verify(sigBytes)) parsed.expires else null
        }.getOrNull()
    }

    fun evaluateCommandPlan(
        commandType: String?,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
        realRestrictionsEnabled: Boolean = false,
        verifiedVoidRelease: Boolean = false,
        corporateMdmMode: Boolean = false,
    ): PolicyEnforcementPlan? {
        val requested = tierFromCommand(commandType) ?: return null
        if (corporateMdmMode) {
            if (!isDeviceOwner) return null
            if (requested == PolicyTier.RELEASED) {
                return buildEnforcementPlan(
                    requestedTier = PolicyTier.RELEASED,
                    isDeviceOwner = true,
                    onHold = false,
                    balancePaise = 0L,
                    dpd = 0,
                    lockLeaseExpired = false,
                    realRestrictionsEnabled = realRestrictionsEnabled,
                    corporateMdmMode = true,
                )
            }
            return buildEnforcementPlan(
                requestedTier = requested,
                isDeviceOwner = true,
                onHold = false,
                balancePaise = balancePaise.coerceAtLeast(1L),
                dpd = dpd,
                lockLeaseExpired = lockLeaseExpired,
                realRestrictionsEnabled = realRestrictionsEnabled,
                corporateMdmMode = true,
            )
        }
        if (requested == PolicyTier.RELEASED && ((balancePaise != 0L && !verifiedVoidRelease) || !isDeviceOwner)) return null
        // Settlement does not turn an unrelated command into permanent deprovisioning.
        if (requested == PolicyTier.UNRESTRICTED || (balancePaise <= 0L && requested != PolicyTier.RELEASED)) {
            return buildEnforcementPlan(PolicyTier.UNRESTRICTED, isDeviceOwner, onHold, 1L, dpd, lockLeaseExpired, realRestrictionsEnabled)
        }
        return buildEnforcementPlan(
            requestedTier = requested,
            isDeviceOwner = isDeviceOwner,
            onHold = onHold,
            balancePaise = balancePaise,
            dpd = dpd,
            lockLeaseExpired = lockLeaseExpired,
            realRestrictionsEnabled = realRestrictionsEnabled,
        )
    }

    fun buildEnforcementPlan(
        requestedTier: PolicyTier,
        isDeviceOwner: Boolean,
        onHold: Boolean,
        balancePaise: Long,
        dpd: Int,
        lockLeaseExpired: Boolean = false,
        realRestrictionsEnabled: Boolean = false,
        corporateMdmMode: Boolean = false,
    ): PolicyEnforcementPlan {
        if (!isDeviceOwner) {
            return PolicyEnforcementPlan(
                effectiveTier = requestedTier,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = !realRestrictionsEnabled,
            )
        }

        // Safe unlock/release always takes precedence — even when real restrictions are disabled!
        if (requestedTier == PolicyTier.RELEASED || (!corporateMdmMode && balancePaise <= 0L)) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.RELEASED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = true,
                simulatedOnly = false,
            )
        }

        // Dead-man's switch & dispute hold: never leave a borrower restricted.
        if ((!corporateMdmMode && onHold) || lockLeaseExpired || requestedTier == PolicyTier.UNRESTRICTED) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = false,
            )
        }

        // Development / staging safety gate: do not apply real device locks unless explicitly authorized.
        if (!realRestrictionsEnabled) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.UNRESTRICTED,
                lockTaskEnabled = false,
                disallowFactoryReset = false,
                disallowSafeBoot = false,
                disallowAppsControl = false,
                clearDeviceOwner = false,
                simulatedOnly = true,
            )
        }

        if (requestedTier == PolicyTier.FULL && (corporateMdmMode || dpd >= 60)) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.FULL,
                lockTaskEnabled = true,
                disallowFactoryReset = true,
                disallowSafeBoot = true,
                disallowAppsControl = true,
                clearDeviceOwner = false,
            )
        }

        if ((requestedTier == PolicyTier.PARTIAL || requestedTier == PolicyTier.FULL) && (corporateMdmMode || dpd >= 30)) {
            return PolicyEnforcementPlan(
                effectiveTier = PolicyTier.PARTIAL,
                lockTaskEnabled = false,
                disallowFactoryReset = true,
                disallowSafeBoot = true,
                disallowAppsControl = true,
                clearDeviceOwner = false,
            )
        }

        return PolicyEnforcementPlan(
            effectiveTier = PolicyTier.UNRESTRICTED,
            lockTaskEnabled = false,
            disallowFactoryReset = false,
            disallowSafeBoot = false,
            disallowAppsControl = false,
            clearDeviceOwner = false,
        )
    }
}
