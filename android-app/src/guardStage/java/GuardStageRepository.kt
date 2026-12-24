package `in`.emiguard.portal

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal fun interface PortalHttpTransport {
    fun execute(baseUrl: String, path: String, body: JSONObject, token: String?, method: String): String
}

internal class PortalRepository(private val transport: PortalHttpTransport = PortalHttpTransport { base, path, body, _, method ->
    require(base == "https://xyynsnfibnyesekavpdt.supabase.co")
    val connection = URL(base + path).openConnection() as HttpsURLConnection
    try {
        connection.instanceFollowRedirects = false
        connection.requestMethod = method
        connection.connectTimeout = 10000
        connection.readTimeout = 15000
        connection.useCaches = false
        connection.doOutput = true
        connection.setRequestProperty("apikey", BuildConfig.PUBLISHABLE_KEY)
        connection.setRequestProperty("Content-Type", "application/json")
        connection.outputStream.use { it.write(body.toString().toByteArray()) }
        check(connection.responseCode in 200..299)
        connection.inputStream.bufferedReader().use { it.readText() }
    } finally {
        connection.disconnect()
    }
}) {
    private suspend fun request(operation: String, identity: String, credential: String,
        args: JSONObject = JSONObject()) = withContext(Dispatchers.IO) {
        transport.execute(BuildConfig.BACKEND_URL, "/rest/v1/rpc/corporate_" + operation,
            args.put("p_identity", identity).put("p_credential", credential), null, "POST")
    }

    suspend fun corporateDeviceSnapshot(identity: String, credential: String) =
        JSONObject(request("device_snapshot", identity, credential))

    suspend fun corporateAcknowledgeDisclosure(identity: String, credential: String, assignment: String, disclosure: String) =
        request("acknowledge_disclosure", identity, credential,
            JSONObject().put("p_assignment", assignment).put("p_disclosure", disclosure))
}
