package `in`.emiguard.portal.familyguard

import `in`.emiguard.portal.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/**
 * Zero-extra-dependency Supabase REST/RPC client for the native Family Guard Android companion.
 * Uses only the publishable key + cryptographically hashed single-use/device tokens.
 * Never embeds service-role keys or bypasses HTTPS.
 */
internal class FamilyGuardRepository(
    private val baseUrl: String = BuildConfig.BACKEND_URL,
    private val publishableKey: String = BuildConfig.PUBLISHABLE_KEY,
) {
    private fun postRpc(fn: String, body: JSONObject): JSONObject {
        val cleanBase = baseUrl.trimEnd('/')
        require(cleanBase.startsWith("https://")) { "HTTPS backend origin required" }
        val conn = (URL("$cleanBase/rest/v1/rpc/$fn").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 12_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("apikey", publishableKey)
            setRequestProperty("Authorization", "Bearer $publishableKey")
        }
        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use {
                it.write(body.toString())
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                throw IllegalStateException("RPC $fn failed (HTTP $code): ${text.take(180)}")
            }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        } finally {
            conn.disconnect()
        }
    }

    fun redeemInvitation(
        invitationToken: String,
        rawDeviceToken: String,
        deviceName: String,
        manufacturer: String,
        model: String,
        androidVersion: String,
        sdkLevel: Int,
        maskedIdentifier: String,
        capabilities: JSONObject,
    ): JSONObject = postRpc(
        "fg_redeem_invitation",
        JSONObject()
            .put("p_token", invitationToken.trim())
            .put("p_device_token_sha256", FamilyGuardEngine.sha256Hex(rawDeviceToken))
            .put("p_device_name", deviceName)
            .put("p_manufacturer", manufacturer)
            .put("p_model", model)
            .put("p_android_version", androidVersion)
            .put("p_sdk_level", sdkLevel)
            .put("p_masked_identifier", maskedIdentifier)
            .put("p_capabilities", capabilities),
    )

    fun reportStatus(
        deviceToken: String,
        batteryPct: Int?,
        charging: Boolean,
        connection: String,
        appVersion: String,
        capabilities: JSONObject,
    ): JSONObject = postRpc(
        "fg_device_report_status",
        JSONObject()
            .put("p_device_token", deviceToken)
            .put("p_battery_pct", batteryPct ?: JSONObject.NULL)
            .put("p_charging", charging)
            .put("p_connection", connection)
            .put("p_app_version", appVersion)
            .put("p_capabilities", capabilities),
    )

    fun reportLocation(
        deviceToken: String,
        lat: Double,
        lng: Double,
        accuracyM: Float?,
        placeLabel: String?,
        source: String = "permission_granted",
    ): JSONObject = postRpc(
        "fg_device_report_location",
        JSONObject()
            .put("p_device_token", deviceToken)
            .put("p_lat", lat)
            .put("p_lng", lng)
            .put("p_accuracy_m", accuracyM?.toDouble() ?: 0.0)
            .put("p_place_label", placeLabel ?: JSONObject.NULL)
            .put("p_source", source),
    )

    fun pollCommands(deviceToken: String): JSONObject = postRpc(
        "fg_device_poll_commands",
        JSONObject().put("p_device_token", deviceToken),
    )

    fun ackCommand(
        deviceToken: String,
        commandId: String,
        state: FamilyGuardEngine.CommandState,
        detail: String? = null,
    ): JSONObject = postRpc(
        "fg_device_ack_command",
        JSONObject()
            .put("p_device_token", deviceToken)
            .put("p_command_id", commandId)
            .put("p_state", state.wire)
            .put("p_detail", detail ?: JSONObject.NULL),
    )

    fun requestExtraTime(
        deviceToken: String,
        requestedMinutes: Int,
        appLabel: String,
        reason: String,
    ): JSONObject = postRpc(
        "fg_device_request_time",
        JSONObject()
            .put("p_device_token", deviceToken)
            .put("p_requested_minutes", requestedMinutes)
            .put("p_app_label", appLabel)
            .put("p_reason", reason),
    )

    fun triggerSos(
        deviceToken: String,
        note: String,
        lat: Double?,
        lng: Double?,
        accuracyM: Float?,
    ): JSONObject = postRpc(
        "fg_device_trigger_sos",
        JSONObject()
            .put("p_device_token", deviceToken)
            .put("p_note", note)
            .put("p_lat", lat ?: JSONObject.NULL)
            .put("p_lng", lng ?: JSONObject.NULL)
            .put("p_accuracy_m", accuracyM?.toDouble() ?: JSONObject.NULL),
    )

    companion object {
        fun parseCommands(response: JSONObject): JSONArray =
            response.optJSONArray("commands") ?: JSONArray()
    }
}
