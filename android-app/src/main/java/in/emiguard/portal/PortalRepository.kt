package `in`.emiguard.portal

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal class PortalRepository {
    private data class Session(val access: String, val refresh: String)
    private var session: Session? = null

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

    private fun request(path: String, body: JSONObject, token: String? = null): String {
        val connection = URL(BuildConfig.BACKEND_URL + path).openConnection() as HttpsURLConnection
        return try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10000
            connection.readTimeout = 15000
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("apikey", BuildConfig.PUBLISHABLE_KEY)
            connection.setRequestProperty("Content-Type", "application/json")
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status == 401 || (status == 400 && path.contains("grant_type="))) throw SessionExpired()
            check(status in 200..299)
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
