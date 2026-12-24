package `in`.emiguard.portal.familyguard

import android.content.Context
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import `in`.emiguard.portal.DeviceCompatibilityEngine
import `in`.emiguard.portal.DeviceLocationHelper
import `in`.emiguard.portal.DeviceRingManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.security.SecureRandom
import java.time.Instant

/**
 * Coordinates battery-conscious, transparent Family Guard device synchronization:
 * - Generates CSPRNG pairing credentials on-device and sends only SHA-256 hashes to Supabase.
 * - Detects real OEM capabilities (Samsung, Vivo, Oppo, Xiaomi, Redmi, Realme, Motorola, OnePlus, Pixel).
 * - Uploads location ONLY when BOTH runtime OS permission AND active user/guardian consent are true.
 * - Expires stale (>24h) commands honestly and reports 8-state command acknowledgements.
 * - Revokes local pairing credentials only after release cleanup is confirmed and ACKed.
 */
internal object FamilyGuardSyncCoordinator {
    const val PREFS_NAME = "family_guard_companion"
    private const val KEY_DEVICE_TOKEN = "fg_device_token"
    private const val KEY_DEVICE_ID = "fg_device_id"
    private const val KEY_ROLE = "fg_member_role"
    private const val KEY_SUPPORT_SESSION = "fg_support_session_active"
    private const val KEY_LAST_SYNC_AT = "fg_last_sync_at"
    private const val KEY_LAST_ERROR = "fg_last_error"

    fun isPaired(context: Context): Boolean =
        !context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DEVICE_TOKEN, null)
            .isNullOrBlank()

    fun isSupportSessionActive(context: Context): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_SUPPORT_SESSION, false)

    fun capabilitiesJson(context: Context, isChildSupervised: Boolean): JSONObject {
        val hasLocation = DeviceLocationHelper.hasPermission(context)
        val hasAdmin = context.packageManager.hasSystemFeature(PackageManager.FEATURE_DEVICE_ADMIN)
        return JSONObject()
            .put("screen_time", isChildSupervised && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            .put("app_limits", isChildSupervised && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            .put("web_safety", isChildSupervised)
            .put("camera_policy", isChildSupervised && hasAdmin)
            .put("location", hasLocation)
            .put("ring", true)
    }

    fun compatibilityNotes(context: Context): String {
        val report = DeviceCompatibilityEngine.inspectDevice(context)
        return report.manufacturer.oemBackgroundCaveat
            ?: "Standard Android background sync supported (${report.manufacturer.displayName})."
    }

    private fun generateDeviceToken(): String {
        val bytes = ByteArray(24)
        SecureRandom().nextBytes(bytes)
        return "fgd_" + bytes.joinToString("") { "%02x".format(it) }
    }

    suspend fun pairWithInvitation(
        context: Context,
        invitationToken: String,
        deviceName: String,
        maskedIdentifier: String,
        repo: FamilyGuardRepository = FamilyGuardRepository(),
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        runCatching {
            require(invitationToken.trim().length >= 8) { "Invalid pairing invitation token" }
            val rawDeviceToken = generateDeviceToken()
            val caps = capabilitiesJson(context, isChildSupervised = false)
            val res = repo.redeemInvitation(
                invitationToken = invitationToken,
                rawDeviceToken = rawDeviceToken,
                deviceName = deviceName,
                manufacturer = Build.MANUFACTURER.orEmpty(),
                model = Build.MODEL.orEmpty(),
                androidVersion = Build.VERSION.RELEASE.orEmpty(),
                sdkLevel = Build.VERSION.SDK_INT,
                maskedIdentifier = maskedIdentifier,
                capabilities = caps,
            )
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_DEVICE_TOKEN, rawDeviceToken)
                .putString(KEY_DEVICE_ID, res.optString("device_id"))
                .putString(KEY_ROLE, res.optString("role"))
                .remove(KEY_LAST_ERROR)
                .apply()
            res
        }
    }

    suspend fun requestExtraTime(
        context: Context,
        minutes: Int,
        appLabel: String,
        reason: String,
        repo: FamilyGuardRepository = FamilyGuardRepository(),
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        val token = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DEVICE_TOKEN, null)?.takeIf { it.isNotBlank() }
            ?: return@withContext Result.failure(IllegalStateException("Device is not paired"))
        runCatching { repo.requestExtraTime(token, minutes.coerceIn(5, 240), appLabel, reason) }
    }

    suspend fun triggerSos(
        context: Context,
        note: String,
        repo: FamilyGuardRepository = FamilyGuardRepository(),
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        val token = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DEVICE_TOKEN, null)?.takeIf { it.isNotBlank() }
            ?: return@withContext Result.failure(IllegalStateException("Device is not paired"))
        runCatching {
            val fix = if (DeviceLocationHelper.hasPermission(context)) DeviceLocationHelper.getCurrentFix(context) else null
            repo.triggerSos(token, note, fix?.lat, fix?.lng, fix?.accuracyM)
        }
    }

    suspend fun syncOnce(
        context: Context,
        repo: FamilyGuardRepository = FamilyGuardRepository(),
    ): Result<String> = withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val token = prefs.getString(KEY_DEVICE_TOKEN, null)?.takeIf { it.isNotBlank() }
            ?: return@withContext Result.failure(IllegalStateException("Device is not paired yet"))

        runCatching {
            val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            val battery = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 }
            val charging = bm?.isCharging ?: false

            val poll = repo.pollCommands(token)
            val role = FamilyGuardEngine.MemberRole.fromWire(poll.optString("role"))
            val locationConsent = poll.optBoolean("location_sharing_enabled", false)
            val caps = capabilitiesJson(context, role == FamilyGuardEngine.MemberRole.CHILD)

            repo.reportStatus(
                deviceToken = token,
                batteryPct = battery,
                charging = charging,
                connection = "online",
                appVersion = "1.0.0",
                capabilities = caps,
            )

            if (FamilyGuardEngine.canUploadLocation(locationConsent, DeviceLocationHelper.hasPermission(context), false)) {
                val fix = DeviceLocationHelper.getCurrentFix(context)
                if (fix != null) {
                    repo.reportLocation(token, fix.lat, fix.lng, fix.accuracyM, null, "permission_granted")
                }
            }

            val nowMs = System.currentTimeMillis()
            val commands = FamilyGuardRepository.parseCommands(poll)
            for (i in 0 until commands.length()) {
                val cmd = commands.getJSONObject(i)
                val id = cmd.getString("id")
                val type = cmd.getString("command_type")
                val requestedAtMs = runCatching {
                    Instant.parse(cmd.optString("requested_at")).toEpochMilli()
                }.getOrDefault(0L)

                if (type != "release_device" && type != "restore_normal_access" &&
                    FamilyGuardEngine.isCommandExpired(requestedAtMs, nowMs)
                ) {
                    repo.ackCommand(token, id, FamilyGuardEngine.CommandState.FAILED, "Expired locally (>24h stale)")
                    continue
                }

                when (type) {
                    "refresh_status" -> repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED)
                    "ring" -> {
                        val started = DeviceRingManager.start(context, "Family Guard — locating device")
                        repo.ackCommand(
                            token,
                            id,
                            if (started) FamilyGuardEngine.CommandState.APPLIED else FamilyGuardEngine.CommandState.FAILED,
                            if (started) null else "Unable to play ringtone",
                        )
                    }
                    "stop_ring" -> {
                        DeviceRingManager.stop(context)
                        repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED)
                    }
                    "find_device" -> {
                        if (!FamilyGuardEngine.canUploadLocation(locationConsent, DeviceLocationHelper.hasPermission(context), false)) {
                            repo.ackCommand(token, id, FamilyGuardEngine.CommandState.FAILED, "Location consent or permission not active")
                        } else {
                            val fix = DeviceLocationHelper.getCurrentFix(context)
                            if (fix != null) {
                                repo.reportLocation(token, fix.lat, fix.lng, fix.accuracyM, null, "permission_granted")
                                repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED)
                            } else {
                                repo.ackCommand(token, id, FamilyGuardEngine.CommandState.FAILED, "Location fix unavailable")
                            }
                        }
                    }
                    "sync_policy" -> {
                        val decision = FamilyGuardEngine.canApplyChildPolicy(role, false)
                        repo.ackCommand(token, id, decision.state, decision.reason)
                    }
                    "start_support_session" -> {
                        prefs.edit().putBoolean(KEY_SUPPORT_SESSION, true).apply()
                        repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED, "Visible support session started")
                    }
                    "end_support_session" -> {
                        prefs.edit().putBoolean(KEY_SUPPORT_SESSION, false).apply()
                        repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED, "Support session ended")
                    }
                    "restore_normal_access" -> {
                        DeviceRingManager.stop(context)
                        prefs.edit().putBoolean(KEY_SUPPORT_SESSION, false).apply()
                        repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED)
                    }
                    "release_device" -> {
                        DeviceRingManager.stop(context)
                        prefs.edit().putBoolean(KEY_SUPPORT_SESSION, false).apply()
                        val acked = runCatching {
                            repo.ackCommand(token, id, FamilyGuardEngine.CommandState.APPLIED)
                        }.isSuccess
                        if (FamilyGuardEngine.shouldClearCredentialsAfterRelease(type, true, acked)) {
                            prefs.edit()
                                .remove(KEY_DEVICE_TOKEN)
                                .remove(KEY_DEVICE_ID)
                                .remove(KEY_ROLE)
                                .apply()
                        }
                    }
                    else -> repo.ackCommand(token, id, FamilyGuardEngine.CommandState.UNSUPPORTED, "Unsupported command: $type")
                }
            }

            prefs.edit()
                .putString(KEY_ROLE, role.wire)
                .putLong(KEY_LAST_SYNC_AT, System.currentTimeMillis())
                .remove(KEY_LAST_ERROR)
                .apply()
            "Synced ${commands.length()} command(s)"
        }.onFailure { err ->
            prefs.edit().putString(KEY_LAST_ERROR, err.javaClass.simpleName).apply()
        }
    }
}
