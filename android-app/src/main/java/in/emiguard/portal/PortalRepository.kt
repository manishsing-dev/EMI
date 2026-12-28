package `in`.emiguard.portal

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal interface PortalSessionStore {
    fun save(access: String, refresh: String)
    fun read(): Pair<String, String>?
    fun clear()
}

internal class EncryptedPortalSessionStore(private val store: SecureDpcStore) : PortalSessionStore {
    override fun save(access: String, refresh: String) = store.saveSession(access, refresh)
    override fun read(): Pair<String, String>? = store.readSession()
    override fun clear() = store.clearSession()
}

internal fun interface PortalHttpTransport {
    fun execute(baseUrl: String, path: String, body: JSONObject?, token: String?, method: String): String
}

internal class PortalRepository(
    customBaseUrl: String? = null,
    private val sessionStore: PortalSessionStore? = null,
    private val transport: PortalHttpTransport = defaultHttpsTransport,
) {
    // Provisioning extras must never redirect a device credential to a different origin.
    private val baseUrl: String = BuildConfig.BACKEND_URL.also { configured ->
        require(customBaseUrl.isNullOrBlank() || customBaseUrl.trim().trimEnd('/') == configured)
    }
    private val sessions = SessionCoordinator(sessionStore) { refreshToken ->
        sessionFrom(
            request(
                "/auth/v1/token?grant_type=refresh_token",
                JSONObject().put("refresh_token", refreshToken),
            )
        )
    }

    /** Restores an encrypted session saved across app/device restart without network I/O. */
    fun restoreSession(): Boolean = sessions.restore()

    suspend fun phoneAuthEnabled(): Boolean = withContext(Dispatchers.IO) {
        JSONObject(request("/auth/v1/settings", null)).getJSONObject("external").getBoolean("phone")
    }

    fun hasSession(): Boolean = sessions.hasSession()

    suspend fun signIn(email: String, password: String) = withContext(Dispatchers.IO) {
        sessions.clear()
        val created = sessionFrom(
            request(
                "/auth/v1/token?grant_type=password",
                JSONObject().put("email", email).put("password", password),
            )
        )
        sessions.set(created)
    }

    /** Sends an SMS OTP via Supabase Auth (requires SMS provider configured on Supabase project). */
    suspend fun sendPhoneOtp(phoneE164: String) = withContext(Dispatchers.IO) {
        request(
            "/auth/v1/otp",
            JSONObject().put("phone", phoneE164.trim()).put("create_user", true),
        )
        Unit
    }

    /** Verifies a Supabase SMS OTP and persists the session encrypted via AndroidKeyStore. */
    suspend fun verifyPhoneOtp(phoneE164: String, code: String) = withContext(Dispatchers.IO) {
        sessions.clear()
        val created = sessionFrom(
            request(
                "/auth/v1/verify",
                JSONObject()
                    .put("phone", phoneE164.trim())
                    .put("token", code.trim())
                    .put("type", "sms"),
            )
        )
        sessions.set(created)
    }

    /** Redeems a single-use customer_link QR session verifying phone OR email identity on the backend. */
    suspend fun redeemCustomerQrLink(code: String): JSONObject = JSONObject(
        withValidSession { access ->
            request(
                "/rest/v1/rpc/redeem_customer_qr_link",
                JSONObject().put("p_code", CustomerInvitation.code(code) ?: throw InvalidCustomerInvitation()),
                access,
            )
        }
    )

    private suspend fun withValidSession(block: (String) -> String): String = withContext(Dispatchers.IO) {
        sessions.withValidAccess { access -> block(access) }
    }

    suspend fun statements(): JSONArray = JSONArray(
        withValidSession { access ->
            request("/rest/v1/rpc/customer_statement", JSONObject(), access)
        }
    )

    suspend fun claimAccess(): String = withValidSession { access ->
        request("/rest/v1/rpc/claim_customer_access", JSONObject(), access)
    }

    suspend fun openDispute(agreementId: String, reason: String) {
        val body = JSONObject().put("p_agreement", agreementId).put("p_reason", reason)
        withValidSession { access ->
            request("/rest/v1/rpc/customer_open_dispute", body, access)
        }
    }

    suspend fun sendHeartbeat(
        agreementId: String,
        appliedState: String,
        batteryPct: Int?,
        networkType: String,
        enrollmentToken: String? = null,
    ) = withContext(Dispatchers.IO) {
        val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_applied_state", appliedState)
            .put("p_app_version", BuildConfig.VERSION_NAME)
            .put("p_battery_pct", batteryPct ?: JSONObject.NULL)
            .put("p_network_type", networkType)
            .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
        if (sessions.hasSession() && cleanToken == null) {
            withValidSession { access -> request("/rest/v1/rpc/device_send_heartbeat", body, access) }
        } else if (cleanToken != null) {
            request("/rest/v1/rpc/device_send_heartbeat", body)
        }
        Unit
    }

    suspend fun pollCommands(agreementId: String, enrollmentToken: String? = null): JSONArray =
        withContext(Dispatchers.IO) {
            val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
            val body = JSONObject()
                .put("p_agreement", agreementId)
                .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
            val raw = if (sessions.hasSession() && cleanToken == null) {
                withValidSession { access -> request("/rest/v1/rpc/device_poll_commands", body, access) }
            } else if (cleanToken != null) {
                request("/rest/v1/rpc/device_poll_commands", body)
            } else {
                return@withContext JSONArray()
            }
            JSONArray(raw)
        }

    suspend fun voidReleaseEligible(loan: String, command: String, credential: String): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("p_agreement", loan).put("p_command_id", command)
                .put("p_enrollment_token", credential)
            request("/rest/v1/rpc/device_void_release_eligible", body).trim().toBooleanStrict()
        }

    suspend fun ackCommand(
        agreementId: String,
        commandId: String,
        status: String,
        failedReason: String? = null,
        enrollmentToken: String? = null,
    ) = withContext(Dispatchers.IO) {
        val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_command_id", commandId)
            .put("p_status", status)
            .put("p_failed_reason", failedReason ?: JSONObject.NULL)
            .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
        if (sessions.hasSession() && cleanToken == null) {
            withValidSession { access -> request("/rest/v1/rpc/device_ack_command", body, access) }
        } else if (cleanToken != null) {
            request("/rest/v1/rpc/device_ack_command", body)
        }
        Unit
    }

    suspend fun reportRestoration(loan: String, credential: String, deadline: Long) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("p_loan", loan).put("p_enrollment_token", credential).put("p_expires", deadline)
        request("/rest/v1/rpc/report_restoration", body)
        Unit
    }

    suspend fun reportLocation(
        agreementId: String,
        lat: Double,
        lng: Double,
        accuracyM: Float?,
        source: String,
        enrollmentToken: String,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_lat", lat)
            .put("p_lng", lng)
            .put("p_accuracy_m", accuracyM ?: JSONObject.NULL)
            .put("p_source", source)
            .put("p_enrollment_token", enrollmentToken.trim())
        request("/rest/v1/rpc/device_report_location", body)
        Unit
    }

    suspend fun reportHealth(
        agreementId: String,
        health: JSONObject,
        enrollmentToken: String,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_token", enrollmentToken.trim())
            .put("p_health", health)
        request("/rest/v1/rpc/device_report_health_by_token", body)
        Unit
    }

    suspend fun corporateEffectivePolicy(agreementId: String, enrollmentToken: String): JSONObject =
        withContext(Dispatchers.IO) {
            JSONObject(request("/rest/v1/rpc/corporate_effective_policy_by_token",
                JSONObject().put("p_agreement", agreementId)
                    .put("p_enrollment_token", enrollmentToken.trim())))
        }

    suspend fun corporateEnterpriseRecovery(agreementId: String, enrollmentToken: String): JSONObject =
        withContext(Dispatchers.IO) {
            JSONObject(request("/rest/v1/rpc/corporate_enterprise_recovery_by_token",
                JSONObject().put("p_agreement", agreementId)
                    .put("p_enrollment_token", enrollmentToken.trim())))
        }

    suspend fun reportCapabilities(
        agreementId: String,
        capabilities: JSONObject,
        enrollmentToken: String,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_token", enrollmentToken.trim())
            .put("p_capabilities", capabilities)
        request("/rest/v1/rpc/device_report_capabilities_by_token", body)
        Unit
    }

    suspend fun reportCommandState(
        agreementId: String,
        commandId: String,
        lifecycleState: String,
        detail: String? = null,
        enrollmentToken: String? = null,
    ) = withContext(Dispatchers.IO) {
        val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_command_id", commandId)
            .put("p_lifecycle_state", lifecycleState)
            .put("p_detail", detail ?: JSONObject.NULL)
            .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
        try {
            if (sessions.hasSession() && cleanToken == null) {
                withValidSession { access -> request("/rest/v1/rpc/device_report_command_state", body, access) }
            } else if (cleanToken != null) {
                request("/rest/v1/rpc/device_report_command_state", body)
            }
        } catch (err: PortalRequestFailed) {
            if (!BuildConfig.IS_CORPORATE_MDM && (err.code == "PGRST202" || err.code == "42883")) {
                val legacyStatus = when (lifecycleState) {
                    "EXECUTED", "VERIFIED" -> "ACKED"
                    "EXPIRED", "UNSUPPORTED", "FAILED", "DEVICE_OFFLINE" -> "FAILED"
                    else -> return@withContext
                }
                ackCommand(agreementId, commandId, legacyStatus, detail, cleanToken)
            } else {
                throw err
            }
        }
        Unit
    }

    internal suspend fun submitRecoveryLocation(
        agreementId: String,
        commandId: String,
        enrollmentToken: String,
        fix: DeviceLocationFix? = null,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_command_id", commandId)
            .put("p_enrollment_token", enrollmentToken)
        if (fix != null) {
            body.put("p_fix", JSONObject()
                .put("lat", fix.lat)
                .put("lng", fix.lng)
                .put("accuracy_m", fix.accuracyM ?: JSONObject.NULL)
                .put("source", fix.source)
                .put("captured_at", java.time.Instant.ofEpochMilli(fix.time).toString()))
        }
        request("/rest/v1/rpc/device_submit_recovery_location", body)
        Unit
    }

    suspend fun pushRegistration(loan: String, credential: String, registration: String? = null, ack: String? = null) =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("p_agreement", loan).put("p_enrollment_token", credential)
            registration?.let { body.put("p_token", it) }
            ack?.let { body.put("p_ack", it) }
            request("/rest/v1/rpc/device_push", body)
            Unit
        }

    suspend fun borrowerStatusByToken(
        agreementId: String,
        enrollmentToken: String,
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_token", enrollmentToken.trim())
        JSONObject(request("/rest/v1/rpc/borrower_status_by_token", body)).also { status ->
            if (!status.optString("agreement_id").equals(agreementId, ignoreCase = true)) {
                throw PortalRequestFailed(403, "42501", reason = SyncFailureReason.AGREEMENT_MISMATCH)
            }
            if (status.isNull("balance") || status.getLong("balance") < 0L)
                throw org.json.JSONException("Invalid balance")
        }
    }

    /** Exchanges a single-use short-lived pairing QR invitation for a 90-day enrolled_device credential. */
    suspend fun exchangeEnrollmentToken(
        agreementId: String,
        pairingToken: String,
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_pairing_token", pairingToken.trim())
        JSONObject(request("/rest/v1/rpc/exchange_enrollment_token", body))
    }

    /** Rotates an active enrolled_device credential before expiry without interrupting customer-account access. */
    suspend fun renewDeviceCredential(
        agreementId: String,
        enrollmentToken: String,
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_token", enrollmentToken.trim())
        JSONObject(request("/rest/v1/rpc/renew_device_credential", body))
    }

    suspend fun devicePolicies(): JSONArray = JSONArray(
        withValidSession { access ->
            request("/rest/v1/rpc/customer_device_policy", JSONObject(), access)
        }
    )

    suspend fun signUp(email: String, password: String) = withContext(Dispatchers.IO) {
        request("/auth/v1/signup", JSONObject().put("email", email).put("password", password))
        Unit
    }

    suspend fun requestPasswordReset(email: String) = withContext(Dispatchers.IO) {
        request("/auth/v1/recover", JSONObject().put("email", email))
        Unit
    }

    suspend fun verifyPasswordReset(email: String, code: String) = withContext(Dispatchers.IO) {
        sessions.clear()
        val created = sessionFrom(
            request(
                "/auth/v1/verify",
                JSONObject().put("email", email).put("token", code).put("type", "recovery"),
            )
        )
        sessions.set(created)
        try {
            verifiedTotp(created.access) != null
        } catch (failure: Exception) {
            signOut()
            throw failure
        }
    }

    suspend fun updatePassword(password: String) = withContext(Dispatchers.IO) {
        val token = sessions.get()?.access ?: throw SessionExpired()
        request("/auth/v1/user", JSONObject().put("password", password), token, method = "PUT")
        signOut()
    }

    suspend fun verifyRetailer(code: String) = withContext(Dispatchers.IO) {
        val token = sessions.get()?.access ?: throw SessionExpired()
        val factor = verifiedTotp(token) ?: error("TOTP unavailable")
        val path = "/auth/v1/factors/" + java.util.UUID.fromString(factor.getString("id"))
        val challenge = JSONObject(request(path + "/challenge", JSONObject(), token))
        val upgraded = sessionFrom(
            request(
                path + "/verify",
                JSONObject().put("challenge_id", challenge.getString("id")).put("code", code),
                token,
            )
        )
        sessions.set(upgraded)
    }

    private fun verifiedTotp(token: String): JSONObject? {
        val factors = JSONObject(request("/auth/v1/user", null, token)).optJSONArray("factors") ?: return null
        return (0 until factors.length()).asSequence().map { factors.getJSONObject(it) }
            .firstOrNull { it.optString("factor_type") == "totp" && it.optString("status") == "verified" }
    }

    suspend fun retailShops(): JSONArray = withContext(Dispatchers.IO) {
        val raw = withValidSession { access ->
            request("/rest/v1/members?select=shop,role,shops(name,branches)&role=eq.owner", null, access)
        }
        JSONArray(raw)
    }

    suspend fun rpc(function: String, body: JSONObject): String = withValidSession { access ->
        request("/rest/v1/rpc/" + function, body, access)
    }

    suspend fun document(agreement: String, reference: String?): JSONObject {
        val body = JSONObject().put("p_agreement", agreement).put("p_reference", reference ?: JSONObject.NULL)
        return JSONObject(
            withValidSession { access ->
                request("/rest/v1/rpc/customer_document", body, access)
            }
        )
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        val current = sessions.get()
        sessions.clear()
        if (current != null) runCatching {
            request("/auth/v1/logout?scope=local", JSONObject(), current.access)
        }
    }

    private fun sessionFrom(body: String): SessionCredentials {
        val json = JSONObject(body)
        return SessionCredentials(json.getString("access_token"), json.getString("refresh_token"))
    }

    private fun request(
        path: String,
        body: JSONObject?,
        token: String? = null,
        method: String = if (body == null) "GET" else "POST",
    ): String = transport.execute(baseUrl, path, body, token, method)

    companion object {
        private val defaultHttpsTransport = PortalHttpTransport { baseUrl, path, body, token, method ->
            val connection = URL(baseUrl + path).openConnection() as HttpsURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 10000
                connection.readTimeout = 15000
                connection.requestMethod = method
                connection.doOutput = body != null
                connection.setRequestProperty("apikey", BuildConfig.PUBLISHABLE_KEY)
                connection.setRequestProperty("Content-Type", "application/json")
                if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
                if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                val status = connection.responseCode
                if (status in 400..401 && path.contains("grant_type=refresh_token")) {
                    val errPayload = runCatching {
                        connection.errorStream?.bufferedReader()?.use { reader ->
                            val buf = CharArray(2048)
                            val n = reader.read(buf)
                            if (n > 0) JSONObject(String(buf, 0, n)) else null
                        }
                    }.getOrNull()
                    val oauthErr = errPayload?.optString("error").orEmpty()
                    val oauthCode = errPayload?.optString("error_code").orEmpty()
                    val permanent = status == 401 || oauthErr == "invalid_grant" ||
                        oauthCode in setOf("refresh_token_not_found", "refresh_token_already_used", "session_expired")
                    if (permanent) throw SessionExpired()
                }
                if (status !in 200..299) {
                    val error = runCatching {
                        connection.errorStream?.bufferedReader()?.use { reader ->
                            val buffer = CharArray(1024)
                            val body = StringBuilder()
                            while (body.length < 4096) {
                                val count = reader.read(buffer, 0, minOf(buffer.size, 4096 - body.length))
                                if (count <= 0) break
                                body.append(buffer, 0, count)
                            }
                            if (body.isNotEmpty()) JSONObject(body.toString()) else null
                        }
                    }.getOrNull()
                    val code = error?.optString("code").orEmpty()
                    val serverMessage = error?.optString("message")?.takeIf { it.isNotBlank() }
                    if (status == 401 && token != null && code != "42501") throw SessionExpired()
                    throw PortalRequestFailed(
                        status = status,
                        code = code,
                        issue = portalIssue(path, code, serverMessage),
                        reason = classifySyncFailure(status, code, serverMessage),
                        serverMessage = serverMessage,
                    )
                }
                connection.inputStream.bufferedReader().use { reader ->
                    val buffer = CharArray(4096)
                    val result = StringBuilder()
                    while (true) {
                        val count = reader.read(buffer)
                        if (count == -1) break
                        check(result.length + count <= 1_000_000)
                        result.append(buffer, 0, count)
                    }
                    result.toString()
                }
            } finally {
                connection.disconnect()
            }
        }
    }
}

internal enum class SyncFailureReason {
    INVITATION_EXPIRED,
    CREDENTIAL_EXPIRED,
    CREDENTIAL_REVOKED,
    DEVICE_RELEASED,
    AGREEMENT_MISMATCH,
    ENV_MISMATCH,
    PERMISSION_DENIED,
    SESSION_EXPIRED,
    ENDPOINT_UNAVAILABLE,
    NETWORK_ERROR,
    SERVER_ERROR,
    UNKNOWN,
}

internal fun classifySyncFailure(status: Int, code: String, message: String?): SyncFailureReason {
    if (code == "PGRST202" || code == "42883") return SyncFailureReason.ENDPOINT_UNAVAILABLE
    if (status >= 500) return SyncFailureReason.SERVER_ERROR
    val normalized = message?.trim()?.lowercase().orEmpty()
    return when {
        normalized.contains("already released") -> SyncFailureReason.DEVICE_RELEASED
        normalized.contains("credential revoked") -> SyncFailureReason.CREDENTIAL_REVOKED
        normalized.contains("credential expired") -> SyncFailureReason.CREDENTIAL_EXPIRED
        normalized.contains("pairing invitation expired") ||
            normalized.contains("invitation has expired") ||
            normalized.contains("pairing invitation must be exchanged") ||
            normalized.contains("pairing invitation already used") ||
            normalized.contains("invalid pairing invitation") -> SyncFailureReason.INVITATION_EXPIRED
        normalized.contains("agreement unavailable") ||
            normalized.contains("agreement mismatch") ||
            normalized.contains("cross-agreement") ||
            normalized.contains("does not match") -> SyncFailureReason.AGREEMENT_MISMATCH
        normalized.contains("env_mismatch") ||
            normalized.contains("environment mismatch") -> SyncFailureReason.ENV_MISMATCH
        normalized.contains("jwt expired") ||
            normalized.contains("session expired") -> SyncFailureReason.SESSION_EXPIRED
        status == 401 || status == 403 || code == "42501" -> SyncFailureReason.PERMISSION_DENIED
        else -> SyncFailureReason.UNKNOWN
    }
}

internal class SessionExpired : Exception()
internal class InvalidCustomerInvitation : Exception()
internal class PortalRequestFailed(
    val status: Int,
    val code: String = "",
    val issue: Int? = null,
    val reason: SyncFailureReason = classifySyncFailure(status, code, null),
    val serverMessage: String? = null,
) : Exception()

internal fun portalIssue(path: String, code: String, message: String?): Int? {
    if (code == "PGRST202" || code == "42883") return R.string.portal_api_unavailable
    if (!path.endsWith("/redeem_customer_qr_link")) return null
    return when (message) {
        "Invitation has expired", "Invitation has been revoked", "Invitation not found" -> R.string.portal_invitation_unavailable
        "Invitation was already used" -> R.string.portal_invitation_used
        "Invalid QR invitation format", "Wrong QR type for customer account linking" -> R.string.portal_invitation_invalid
        "Signed-in identity does not match the intended customer", "Verified phone number or email required" ->
            R.string.portal_invitation_identity
        "Customer or account is already linked differently" -> R.string.portal_invitation_conflict
        else -> null
    }
}
