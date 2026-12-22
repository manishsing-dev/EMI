package `in`.emiguard.portal

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal class PortalRepository(private val customBaseUrl: String? = null) {
    private data class Session(val access: String, val refresh: String)
    private var session: Session? = null
    private val baseUrl: String = customBaseUrl
        ?.trim()
        ?.trimEnd('/')
        ?.takeIf { it.matches(Regex("https://[A-Za-z0-9.-]+(:[0-9]+)?")) }
        ?: BuildConfig.BACKEND_URL

    suspend fun signIn(email: String, password: String) = withContext(Dispatchers.IO) {
        session = null
        session = sessionFrom(request("/auth/v1/token?grant_type=password",
            JSONObject().put("email", email).put("password", password)))
    }

    suspend fun statements(): JSONArray = withContext(Dispatchers.IO) {
        val current = session ?: throw SessionExpired()
        try {
            JSONArray(request("/rest/v1/rpc/customer_statement", JSONObject(), current.access))
        } catch (_: SessionExpired) {
            session = null
            val renewed = sessionFrom(request("/auth/v1/token?grant_type=refresh_token",
                JSONObject().put("refresh_token", current.refresh)))
            session = renewed
            JSONArray(request("/rest/v1/rpc/customer_statement", JSONObject(), renewed.access))
        }
    }

    suspend fun claimAccess() = rpc("claim_customer_access", JSONObject())

    suspend fun openDispute(agreementId: String, reason: String) = withContext(Dispatchers.IO) {
        val current = session ?: throw SessionExpired()
        val body = JSONObject().put("p_agreement", agreementId).put("p_reason", reason)
        request("/rest/v1/rpc/customer_open_dispute", body, current.access)
        Unit
    }

    suspend fun sendHeartbeat(
        agreementId: String,
        appliedState: String,
        batteryPct: Int?,
        networkType: String,
        enrollmentToken: String? = null,
    ) = withContext(Dispatchers.IO) {
        val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
        val bearer = session?.access
        if (bearer == null && cleanToken == null) return@withContext
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_applied_state", appliedState)
            .put("p_app_version", BuildConfig.VERSION_NAME)
            .put("p_battery_pct", batteryPct ?: JSONObject.NULL)
            .put("p_network_type", networkType)
            .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
        request("/rest/v1/rpc/device_send_heartbeat", body, bearer)
        Unit
    }

    suspend fun pollCommands(agreementId: String, enrollmentToken: String? = null): JSONArray =
        withContext(Dispatchers.IO) {
            val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
            val bearer = session?.access
            if (bearer == null && cleanToken == null) return@withContext JSONArray()
            val body = JSONObject()
                .put("p_agreement", agreementId)
                .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
            JSONArray(request("/rest/v1/rpc/device_poll_commands", body, bearer))
        }

    suspend fun ackCommand(
        agreementId: String,
        commandId: String,
        status: String,
        failedReason: String? = null,
        enrollmentToken: String? = null,
    ) = withContext(Dispatchers.IO) {
        val cleanToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() }
        val bearer = session?.access
        if (bearer == null && cleanToken == null) return@withContext
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_command_id", commandId)
            .put("p_status", status)
            .put("p_failed_reason", failedReason ?: JSONObject.NULL)
            .put("p_enrollment_token", cleanToken ?: JSONObject.NULL)
        request("/rest/v1/rpc/device_ack_command", body, bearer)
        Unit
    }

    suspend fun borrowerStatusByToken(
        agreementId: String,
        enrollmentToken: String,
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_token", enrollmentToken.trim())
        JSONObject(request("/rest/v1/rpc/borrower_status_by_token", body, session?.access))
    }

    suspend fun devicePolicies(): JSONArray = withContext(Dispatchers.IO) {
        val current = session ?: throw SessionExpired()
        try {
            JSONArray(request("/rest/v1/rpc/customer_device_policy", JSONObject(), current.access))
        } catch (_: SessionExpired) {
            session = null
            val renewed = sessionFrom(request("/auth/v1/token?grant_type=refresh_token",
                JSONObject().put("refresh_token", current.refresh)))
            session = renewed
            JSONArray(request("/rest/v1/rpc/customer_device_policy", JSONObject(), renewed.access))
        }
    }

    suspend fun reportDeviceStatus(
        agreementId: String,
        enrollmentMode: String,
        appliedTier: String,
        completedCommandId: String?,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("p_agreement", agreementId)
            .put("p_enrollment_mode", enrollmentMode)
            .put("p_applied_tier", appliedTier)
            .put("p_app_version", BuildConfig.VERSION_NAME)
            .put("p_completed_command", completedCommandId ?: JSONObject.NULL)
        val current = session ?: throw SessionExpired()
        try {
            request("/rest/v1/rpc/report_device_dpc_status", body, current.access)
        } catch (_: SessionExpired) {
            session = null
            val renewed = sessionFrom(request("/auth/v1/token?grant_type=refresh_token",
                JSONObject().put("refresh_token", current.refresh)))
            session = renewed
            request("/rest/v1/rpc/report_device_dpc_status", body, renewed.access)
        }
        Unit
    }

    suspend fun signUp(email: String, password: String) = withContext(Dispatchers.IO) {
        request("/auth/v1/signup", JSONObject().put("email", email).put("password", password))
        Unit
    }

    suspend fun requestPasswordReset(email: String) = withContext(Dispatchers.IO) {
        request("/auth/v1/recover", JSONObject().put("email", email))
        Unit
    }

    suspend fun verifyPasswordReset(email: String, code: String) = withContext(Dispatchers.IO) {
        session = null
        session = sessionFrom(request("/auth/v1/verify",
            JSONObject().put("email", email).put("token", code).put("type", "recovery")))
        try {
            verifiedTotp(session?.access ?: throw SessionExpired()) != null
        } catch (failure: Exception) {
            signOut()
            throw failure
        }
    }

    suspend fun updatePassword(password: String) = withContext(Dispatchers.IO) {
        val token = session?.access ?: throw SessionExpired()
        request("/auth/v1/user", JSONObject().put("password", password), token, method = "PUT")
        signOut()
    }

    suspend fun verifyRetailer(code: String) = withContext(Dispatchers.IO) {
        val token = session?.access ?: throw SessionExpired()
        val factor = verifiedTotp(token) ?: error("TOTP unavailable")
        val path = "/auth/v1/factors/" + java.util.UUID.fromString(factor.getString("id"))
        val challenge = JSONObject(request(path + "/challenge", JSONObject(), token))
        session = sessionFrom(request(path + "/verify",
            JSONObject().put("challenge_id", challenge.getString("id")).put("code", code), token))
    }

    private fun verifiedTotp(token: String): JSONObject? {
        val factors = JSONObject(request("/auth/v1/user", null, token)).optJSONArray("factors") ?: return null
        return (0 until factors.length()).asSequence().map { factors.getJSONObject(it) }
            .firstOrNull { it.optString("factor_type") == "totp" && it.optString("status") == "verified" }
    }

    suspend fun retailShops(): JSONArray = withContext(Dispatchers.IO) {
        val token = session?.access ?: throw SessionExpired()
        JSONArray(request("/rest/v1/members?select=shop,role,shops(name,branches)&role=eq.owner", null, token))
    }

    suspend fun rpc(function: String, body: JSONObject): String = withContext(Dispatchers.IO) {
        request("/rest/v1/rpc/" + function, body, session?.access ?: throw SessionExpired())
    }

    suspend fun document(agreement: String, reference: String?): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject().put("p_agreement", agreement).put("p_reference", reference ?: JSONObject.NULL)
        val current = session ?: throw SessionExpired()
        val result = try {
            request("/rest/v1/rpc/customer_document", body, current.access)
        } catch (_: SessionExpired) {
            session = null
            val renewed = sessionFrom(request("/auth/v1/token?grant_type=refresh_token",
                JSONObject().put("refresh_token", current.refresh)))
            session = renewed
            request("/rest/v1/rpc/customer_document", body, renewed.access)
        }
        JSONObject(result)
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        val current = session
        session = null
        if (current != null) runCatching {
            request("/auth/v1/logout?scope=local", JSONObject(), current.access)
        }
    }

    private fun sessionFrom(body: String): Session {
        val json = JSONObject(body)
        return Session(json.getString("access_token"), json.getString("refresh_token"))
    }

    private fun request(
        path: String,
        body: JSONObject?,
        token: String? = null,
        method: String = if (body == null) "GET" else "POST",
    ): String {
        val connection = URL(baseUrl + path).openConnection() as HttpsURLConnection
        return try {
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
            if (status == 401 || (status == 400 && path.contains("grant_type="))) throw SessionExpired()
            if (status !in 200..299) throw PortalRequestFailed(status)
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

internal class SessionExpired : Exception()
internal class PortalRequestFailed(val status: Int) : Exception()
