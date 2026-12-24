package `in`.emiguard.portal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.graphics.Color
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import android.content.Context
import android.content.RestrictionsManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

internal class SafetyGuardManagedDevice(val identity: String, val credential: String)

internal fun readSafetyGuardManagedDevice(context: Context): SafetyGuardManagedDevice? {
    val restrictions = context.getSystemService(RestrictionsManager::class.java)?.applicationRestrictions
        ?: return null
    val identity = restrictions.getString("safety_guard_device_identity").orEmpty()
    val credential = restrictions.getString("safety_guard_device_credential").orEmpty()
    return if (identity.matches(Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")) &&
        credential.matches(Regex("[0-9a-f]{64}"))
    ) SafetyGuardManagedDevice(identity, credential) else null
}

internal fun guardTimestamp(raw: String): String? = runCatching {
    DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM)
        .withZone(ZoneId.systemDefault()).format(Instant.parse(raw))
}.getOrNull()

internal fun guardEvidence(version: Int, evidence: JSONObject?): String {
    val unavailable = "No verified observation for this policy."
    if (evidence == null || version < 1 || evidence.optInt("version") != version) return unavailable
    val time = guardTimestamp(evidence.optString("observed_at")) ?: return unavailable
    val outcome = when (evidence.optString("outcome")) {
        "applied" -> "applied"
        "noncompliant" -> "noncompliant"
        "unsupported" -> "unsupported"
        else -> return unavailable
    }
    return "Provider reported $outcome at $time."
}

@Composable
internal fun SafetyGuardCompanion(device: SafetyGuardManagedDevice?, resumeVersion: Int) {
    val repository = remember { PortalRepository() }
    var refresh by remember { mutableIntStateOf(0) }
    var acknowledgement by remember { mutableStateOf<JSONObject?>(null) }
    var profile by remember { mutableStateOf<JSONObject?>(null) }
    var assignment by remember { mutableStateOf<JSONObject?>(null) }
    var disclosure by remember { mutableStateOf<JSONObject?>(null) }
    var policy by remember { mutableStateOf<JSONObject?>(null) }
    var accent by remember { mutableStateOf<Color?>(null) }
    var evidence by remember { mutableStateOf<JSONObject?>(null) }
    var support by remember { mutableStateOf<JSONObject?>(null) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(device, resumeVersion, refresh) {
        val pending = acknowledgement
        acknowledgement = null
        profile = null
        assignment = null
        disclosure = null
        policy = null
        support = null
        evidence = null
        accent = null
        message = ""
        if (device == null) return@LaunchedEffect
        busy = true
        try {
            if (pending != null) {
                repository.corporateAcknowledgeDisclosure(device.identity, device.credential,
                    pending.getString("assignment_id"), pending.getString("disclosure_id"))
            }
            val snapshot = repository.corporateDeviceSnapshot(device.identity, device.credential)
            profile = snapshot.getJSONObject("profile")
            assignment = snapshot.optJSONObject("assignment")
            disclosure = snapshot.optJSONObject("disclosure")
            policy = snapshot.optJSONObject("policy")
            support = snapshot.optJSONObject("support")
            evidence = snapshot.optJSONObject("evidence")
            accent = snapshot.optString("accent").takeIf { it.matches(Regex("#[0-9a-fA-F]{6}")) }
                ?.let { Color(android.graphics.Color.parseColor(it)) }
            message = guardTimestamp(snapshot.optString("checked_at"))?.let { "Last server check · $it" }
                ?: "Device information retrieved."
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            message = "Device information could not be verified. Try again or contact your company IT team."
        } finally {
            busy = false
        }
    }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        accent?.let { Box(Modifier.fillMaxWidth().height(5.dp).background(it)) }
        Text("Safety Guard", style = MaterialTheme.typography.headlineMedium)
        if (device == null) {
            Text("Waiting for company enrollment")
            Text("Ask your company IT team to configure Safety Guard through its Android Enterprise provider.")
        } else {
            profile?.let {
                Text(it.optString("company_name"), style = MaterialTheme.typography.titleLarge)
                Text(it.optString("device_name"))
                Text("Asset " + it.optString("asset_tag"))
            }
            assignment?.let {
                Text("Assigned to " + it.optString("employee_name"))
                Text("Employee ID " + it.optString("employee_code"))
            }
            if (busy) Text("Checking company device information…")
            if (message.isNotBlank() && !busy) Text(message)
            disclosure?.let {
                Text(it.optString("title"), style = MaterialTheme.typography.titleMedium)
                Text("Disclosure version " + it.optInt("version"))
                Text(it.optString("body"))
                if (it.optBoolean("acknowledged")) Text("Acknowledged")
                else Button(enabled = !busy, onClick = { acknowledgement = it; refresh++ }) {
                    Text("Acknowledge device notice")
                }
            }
            policy?.let {
                Text("Desired device policy " + it.optInt("version"))
                Text(if (it.optBoolean("screen_capture_disabled")) "Screen capture block requested" else "No screen capture block requested")
                Text(if (it.optBoolean("camera_disabled")) "Camera block requested" else "No camera block requested")
                Text(guardEvidence(it.optInt("version"), evidence))
                Text("Your provider applies policies. Refresh to check for new reports.")
            }
            support?.let {
                Text("Company IT support", style = MaterialTheme.typography.titleMedium)
                if (it.optString("support_phone").isNotBlank()) Text(it.optString("support_phone"))
                if (it.optString("return_message").isNotBlank()) Text(it.optString("return_message"))
            }
            Button(enabled = !busy, onClick = { refresh++ }) { Text("Refresh device information") }
        }
    }
}
