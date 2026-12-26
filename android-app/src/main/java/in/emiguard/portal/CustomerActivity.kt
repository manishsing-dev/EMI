package `in`.emiguard.portal

import android.os.Bundle
import android.os.Build
import android.content.pm.PackageManager
import android.util.Patterns
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels

import `in`.emiguard.portal.ui.QaHardwareHome
import `in`.emiguard.portal.ui.ShopHeader
import `in`.emiguard.portal.ui.ShopWallpaper
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale
import android.Manifest
import android.app.Activity
import android.app.Application
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import `in`.emiguard.portal.ui.DeviceSetupScreen
import `in`.emiguard.portal.ui.EmiBadgeTone
import `in`.emiguard.portal.ui.EmiCustomerApp
import `in`.emiguard.portal.ui.EmiIcon
import `in`.emiguard.portal.ui.EmiIconKind
import `in`.emiguard.portal.ui.EmiLockScreen
import `in`.emiguard.portal.ui.EmiRadius
import `in`.emiguard.portal.ui.EmiStatusIndicator
import `in`.emiguard.portal.ui.EmiThemeMode
import `in`.emiguard.portal.ui.EmiguardTheme
import `in`.emiguard.portal.ui.TheftModeScreen
import `in`.emiguard.portal.ui.emiTokens
import `in`.emiguard.portal.ui.EmiPrimaryButton
import `in`.emiguard.portal.ui.EmiSpacing
import `in`.emiguard.portal.ui.EmiTextField
import `in`.emiguard.portal.ui.QrScannerOverlay
import androidx.lifecycle.AndroidViewModel

internal data class PortalState(
    val signedIn: Boolean = false,
    val enrolledByDevice: Boolean = false,
    val offline: Boolean = false,
    val revoked: Boolean = false,
    val revokedReason: SyncFailureReason? = null,
    val startupState: AppStartupState = AppStartupState.FIRST_INSTALL,
    val busy: Boolean = false,
    val pendingStatement: String? = null,
    val linkedStatement: String? = null,
    val agreements: JSONArray = JSONArray(),
    val policies: Map<String, JSONObject> = emptyMap(),
    val deviceOwner: Boolean = false,
    val error: Int? = null,
    val lastSync: Long? = null,
    val notice: Int? = null,
)

internal class CustomerViewModel(app: Application) : AndroidViewModel(app) {
    private val secureStore = SecureDpcStore.from(app)
    private val repository = PortalRepository(
        sessionStore = EncryptedPortalSessionStore(secureStore),
    )
    private val mutable = MutableStateFlow(
        PortalState(deviceOwner = DeviceControlManager.isDeviceOwner(app))
    )
    val state = mutable.asStateFlow()

    init {
        val enrolled = EmiguardDeviceAdminReceiver.enrolledAgreement(app)
        if (repository.restoreSession()) {
            mutable.value = mutable.value.copy(signedIn = true)
            refresh()
        } else if (enrolled != null) {
            // State B: Auto-restore device-bound enrollment without showing a login screen
            val cached = secureStore.readCachedSnapshot()
            if (cached != null) {
                runCatching {
                    val (agreements, policies) = EnrollmentParser.normalizeBorrowerStatus(JSONObject(cached.first))
                    mutable.value = mutable.value.copy(
                        signedIn = true,
                        enrolledByDevice = true,
                        agreements = agreements,
                        policies = policies,
                        lastSync = cached.second,
                        startupState = EnrollmentParser.resolveStartupState(
                            hasEnrollment = true,
                            revoked = false,
                            offline = false,
                            balancePaise = policies.values.firstOrNull()?.optLong("balance", -1L),
                        ),
                    )
                }
            } else {
                mutable.value = mutable.value.copy(signedIn = true, enrolledByDevice = true, startupState = AppStartupState.ENROLLED)
            }
            refresh()
        }
    }

    /** Enrolls this installation by exchanging a single-use pairing QR invitation for a 90-day enrolled_device credential. */
    fun activateDevice(rawPayload: String, fallbackAgreementId: String = "") = launch(R.string.sync_failed) {
        val parsed = EnrollmentParser.parseActivationInput(rawPayload, fallbackAgreementId)
            ?: throw IllegalArgumentException("Invalid activation code")
        val cleanFallback = fallbackAgreementId.trim().lowercase()
        if (cleanFallback.isNotEmpty() && cleanFallback != parsed.agreementId) {
            throw PortalRequestFailed(403, "42501", reason = SyncFailureReason.AGREEMENT_MISMATCH)
        }
        // Prevent cross-company / cross-agreement hijacking on an actively enrolled device.
        // Only the owning company releasing the device (clearDeviceOwnerApp / clearEnrollmentForRecovery)
        // allows binding a different agreement. Re-pairing the SAME agreement ID remains allowed.
        val existingEnrollment = secureStore.readEnrolledAgreement()
        val isOwner = DeviceControlManager.isDeviceOwner(getApplication())
        if (existingEnrollment != null &&
            !existingEnrollment.first.equals(parsed.agreementId, ignoreCase = true) &&
            (isOwner || !mutable.value.revoked)
        ) {
            mutable.value = mutable.value.copy(error = R.string.device_already_enrolled)
            return@launch
        }
        // Exchange single-use pairing QR for a dedicated renewable device credential when backend supports it.
        // Fall back to direct token only when the RPC itself is unavailable (pre-migration PGRST202/42883).
        val activeToken = try {
            val exchanged = repository.exchangeEnrollmentToken(parsed.agreementId, parsed.enrollmentToken)
            exchanged.getString("device_credential").trim().ifEmpty { parsed.enrollmentToken }
        } catch (exchangeFailure: PortalRequestFailed) {
            if (exchangeFailure.code == "PGRST202" || exchangeFailure.code == "42883") {
                parsed.enrollmentToken
            } else {
                throw exchangeFailure
            }
        }
        val status = repository.borrowerStatusByToken(parsed.agreementId, activeToken)
        val fingerprint = DeviceIdentity.ensureKeyPairFingerprint()
        secureStore.saveEnrolledAgreement(parsed.agreementId, activeToken, fingerprint)
        // Persist loan_id into DPC prefs so DeviceSyncJobService and restoration work immediately.
        val dpcPrefs = getApplication<Application>()
            .getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        dpcPrefs.edit()
            .putString("loan_id", parsed.agreementId)
            .apply()
        DeviceSyncJobService.clearSyncErrorPrefs(dpcPrefs)
        val now = System.currentTimeMillis()
        secureStore.saveCachedSnapshot(status.toString(), now)
        runCatching { DeviceSyncJobService.schedule(getApplication()) }
        val (agreements, policies) = EnrollmentParser.normalizeBorrowerStatus(status)
        val balance = policies.values.firstOrNull()?.optLong("balance", -1L)
        mutable.value = mutable.value.copy(
            signedIn = true,
            enrolledByDevice = true,
            offline = false,
            revoked = false,
            revokedReason = null,
            agreements = agreements,
            policies = policies,
            lastSync = now,
            error = null,
            startupState = EnrollmentParser.resolveStartupState(true, false, false, balance),
        )
    }

    fun clearEnrollmentForRecovery() {
        val context = getApplication<Application>()
        secureStore.clearEnrolledState()
        context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, android.content.Context.MODE_PRIVATE)
            .edit()
            .remove("loan_id")
            .remove("applied_state")
            .remove("location_sharing_opt_in")
            .apply()
        runCatching { DeviceSyncJobService.cancelAll(context) }
        DeviceIdentity.deleteKeyPair()
        mutable.value = PortalState(
            deviceOwner = DeviceControlManager.isDeviceOwner(context),
            startupState = AppStartupState.FIRST_INSTALL,
        )
    }

    fun continueWithCustomerAccount() {
        mutable.value = PortalState(deviceOwner = DeviceControlManager.isDeviceOwner(getApplication()))
        if (repository.restoreSession()) {
            mutable.value = mutable.value.copy(signedIn = true)
            refresh()
        }
    }

    suspend fun phoneAuthEnabled(): Boolean? = try {
        repository.phoneAuthEnabled()
    } catch (cancel: CancellationException) {
        throw cancel
    } catch (_: Exception) {
        null // Keep email and manual method selection available during a settings outage.
    }

    fun signIn(email: String, password: String) = launch(R.string.login_failed) {
        repository.signIn(email.trim(), password)
        mutable.value = mutable.value.copy(signedIn = true, enrolledByDevice = false, revoked = false)
        try { repository.claimAccess() }
        catch (failure: PortalRequestFailed) { if (failure.status != 404) throw failure }
        mutable.value = mutable.value.copy(signedIn = true)
        sync()
    }

    fun sendPhoneOtp(phoneE164: String, onSent: () -> Unit) = launch(R.string.login_failed) {
        repository.sendPhoneOtp(phoneE164)
        onSent()
    }

    fun verifyPhoneOtp(phoneE164: String, code: String) = launch(R.string.login_failed) {
        repository.verifyPhoneOtp(phoneE164, code)
        mutable.value = mutable.value.copy(signedIn = true, enrolledByDevice = false, revoked = false)
        try { repository.claimAccess() }
        catch (failure: PortalRequestFailed) { if (failure.status != 404) throw failure }
        mutable.value = mutable.value.copy(signedIn = true)
        sync()
    }

    fun redeemQrLink(code: String) = launch(R.string.sync_failed) {
        val receipt = repository.redeemCustomerQrLink(code)
        val id = receipt.getString("agreement_id")
        if (!receipt.getBoolean("linked") || id.isBlank() || id == "null") {
            throw org.json.JSONException("Invalid link receipt")
        }
        mutable.value = mutable.value.copy(pendingStatement = id, linkedStatement = null)
        sync()
    }

    fun refresh() = launch(R.string.sync_failed) { sync() }
    fun raiseDispute(agreementId: String, reason: String) = launch(R.string.dispute_failed) {
        repository.openDispute(agreementId, reason.trim())
        mutable.value = mutable.value.copy(notice = R.string.dispute_submitted)
        sync()
    }
    suspend fun shareCorporateRecoveryLocation(commandId: String): String {
        val context = getApplication<Application>()
        if (!BuildConfig.IS_CORPORATE_MDM || !DeviceControlManager.isDeviceOwner(context)) {
            return "Company device management is unavailable."
        }
        val (loanId, token) = secureStore.readEnrolledAgreement() ?: return "Device enrollment is unavailable."
        repository.submitRecoveryLocation(loanId, commandId, token)
        val fix = DeviceLocationHelper.getCurrentFix(context, afterElapsedMs = android.os.SystemClock.elapsedRealtime())
        if (fix == null) {
            val reason = if (DeviceLocationHelper.hasPermission(context)) {
                "No current fix. Check that location services are enabled."
            } else {
                "Location permission is unavailable."
            }
            repository.reportCommandState(loanId, commandId, "FAILED", reason, token)
            return reason
        }
        repository.submitRecoveryLocation(loanId, commandId, token, fix)
        return "Location shared with your company."
    }

    // Foreground refresh may restore access, never remove management or apply a requested tier.
    fun restoreIfRequired(activity: Activity) {
        val context = getApplication<Application>()
        if (!DeviceControlManager.isDeviceOwner(context)) return
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val loan = prefs.getString("loan_id", null) ?: return
        val policy = mutable.value.policies[loan] ?: return
        val isCorporate = BuildConfig.IS_CORPORATE_MDM || policy.optString("management_mode") == "corporate_mdm"
        val expired = DevicePolicyEngine.isLockLeaseExpiredMonotonic(
            lastVerifiedElapsedMs = prefs.getLong("last_verified_lock_elapsed", 0L),
            currentElapsedMs = android.os.SystemClock.elapsedRealtime(),
            lastVerifiedWallMs = prefs.getLong("last_verified_lock_at", 0L),
            currentWallMs = System.currentTimeMillis(),
        )
        val consumerShouldRestore = !isCorporate && (
            policy.optBoolean("on_hold") ||
                policy.optLong("balance", -1L) == 0L ||
                policy.optString("policy_tier") == "unrestricted"
            )
        if (expired || consumerShouldRestore) {
            if (DeviceControlManager.forceEmergencyUnlock(context, activity)) {
                prefs.edit()
                    .remove("last_verified_lock_at")
                    .remove("last_verified_lock_elapsed")
                    .putString("applied_state", "ACTIVE_UNRESTRICTED")
                    .apply()
            }
        }
    }

    fun tryEmergencyUnlock(activity: Activity?, code: String): Boolean {
        val context = getApplication<Application>()
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val token = SecureDpcStore.from(context).readEnrollmentToken()
        val loanId = prefs.getString("loan_id", null)
        val nowSec = System.currentTimeMillis() / 1000L
        val lastUsed = prefs.getLong("last_restoration", 0)
        val deadline = if (DevicePolicyEngine.parseEd25519RestoreCode(code) != null) {
            DevicePolicyEngine.restorationDeadlineEd25519(
                BuildConfig.RESTORE_SIGNING_PUBLIC_KEY, loanId, code, nowSec, lastUsed
            )
        } else if (BuildConfig.RESTORE_SIGNING_PUBLIC_KEY.isBlank()) {
            DevicePolicyEngine.restorationDeadline(token, loanId, code, nowSec, lastUsed)
        } else {
            null
        }
        if (deadline == null) {
            mutable.value = mutable.value.copy(error = R.string.emergency_unlock_invalid)
            return false
        }
        val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
        if (ok) {
            val pending = prefs.getStringSet("restoration_reports", emptySet()).orEmpty() + deadline.toString()
            prefs.edit()
                .remove("last_verified_lock_at")
                .remove("last_verified_lock_elapsed")
                .putString("applied_state", "ACTIVE_UNRESTRICTED")
                .putLong("last_restoration", deadline).putStringSet("restoration_reports", pending).commit()
            DeviceSyncJobService.wake(context)
            mutable.value = mutable.value.copy(notice = R.string.emergency_unlock_done, error = null)
        }
        return ok
    }
    fun download(agreement: String, reference: String?, destination: Uri, resolver: ContentResolver) =
        launch(R.string.document_failed) {
            val record = repository.document(agreement, reference)
            withContext(Dispatchers.IO) {
                val output = checkNotNull(resolver.openOutputStream(destination, "wt"))
                output.use { it.write(record.toString(2).toByteArray(Charsets.UTF_8)) }
            }
            mutable.value = mutable.value.copy(notice = R.string.document_saved)
        }
    fun signUp(email: String, password: String) = launch(R.string.signup_failed) {
        repository.signUp(email.trim(), password)
        mutable.value = mutable.value.copy(notice = R.string.check_customer_email)
    }
    fun signOut() = launch(R.string.sync_failed) {
        val context = getApplication<Application>()
        if (secureStore.readEnrolledAgreement() != null && DeviceControlManager.isDeviceOwner(context)) {
            mutable.value = mutable.value.copy(error = R.string.device_signout_blocked)
            return@launch
        }
        mutable.value = PortalState(busy = true, deviceOwner = DeviceControlManager.isDeviceOwner(context))
        repository.signOut()
    }

    private suspend fun sync() {
        val context = getApplication<Application>()
        val enrolled = secureStore.readEnrolledAgreement()
        if (enrolled != null && mutable.value.enrolledByDevice) {
            try {
                // Credential renewal is serialized inside DeviceSyncJobService (syncLock) to avoid rotation races.
                val status = repository.borrowerStatusByToken(enrolled.first, enrolled.second)
                val recoveryIncident = status.optJSONObject("recovery_incident")
                val shopName = status.optString("shop_name").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val shopAddress = status.optString("shop_address").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val shopPhone = status.optString("shop_phone").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val upiVpa = status.optString("upi_vpa").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val deviceLabel = listOfNotNull(
                    status.optString("device_brand").takeIf { it.isNotBlank() && it != "null" },
                    status.optString("device_model").takeIf { it.isNotBlank() && it != "null" },
                ).joinToString(" ")
                val deviceUser = status.optString("customer_name").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val employeeCode = status.optString("employee_code").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val department = status.optString("department").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
                val dpcEditor = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE).edit()
                    .putBoolean("recovery_active", status.optBoolean("recovery_active", false))
                    .putString("asset_ref", status.optString("asset_ref", enrolled.first.take(8).uppercase()))
                    .putString("recovery_message", recoveryIncident?.optString("recovery_message").orEmpty())
                    .putString("recovery_support_contact", recoveryIncident?.optString("support_contact").orEmpty())
                    .putString("cached_profile_loan_id", enrolled.first)
                if (shopName.isNotBlank()) dpcEditor.putString("cached_shop_name", shopName)
                if (shopAddress.isNotBlank()) dpcEditor.putString("cached_shop_address", shopAddress)
                if (shopPhone.isNotBlank()) dpcEditor.putString("cached_shop_phone", shopPhone)
                if (upiVpa.isNotBlank()) dpcEditor.putString("cached_upi_vpa", upiVpa)
                if (deviceLabel.isNotBlank()) dpcEditor.putString("cached_device_label", deviceLabel)
                if (deviceUser.isNotBlank()) dpcEditor.putString("cached_device_user", deviceUser)
                if (employeeCode.isNotBlank()) dpcEditor.putString("cached_employee_code", employeeCode)
                if (department.isNotBlank()) dpcEditor.putString("cached_department", department)
                dpcEditor.apply()
                // Delivery and execution acknowledgements are tracked separately.
                runCatching { DeviceSyncJobService.wake(context) }
                val now = System.currentTimeMillis()
                secureStore.saveCachedSnapshot(status.toString(), now)
                val (records, policyMap) = EnrollmentParser.normalizeBorrowerStatus(status)
                val balance = policyMap.values.firstOrNull()?.optLong("balance", -1L)
                mutable.value = mutable.value.copy(
                    agreements = records,
                    policies = policyMap,
                    deviceOwner = DeviceControlManager.isDeviceOwner(context),
                    offline = false,
                    revoked = false,
                    revokedReason = null,
                    error = null,
                    lastSync = now,
                    startupState = EnrollmentParser.resolveStartupState(true, false, false, balance),
                )
            } catch (failure: PortalRequestFailed) {
                if ((failure.status in listOf(401, 403) || DeviceSyncJobService.shouldPauseBackgroundRetries(failure.reason)) &&
                    failure.issue == null
                ) {
                    // State D: Revoked, expired, released, or mismatched enrollment credential
                    mutable.value = mutable.value.copy(
                        revoked = true,
                        revokedReason = failure.reason,
                        offline = false,
                        signedIn = false,
                        startupState = AppStartupState.REVOKED_OR_EXPIRED,
                    )
                    return
                }
                throw failure
            } catch (_: java.io.IOException) {
                // State C: Offline — retain encrypted cached snapshot with staleness notice
                mutable.value = mutable.value.copy(
                    offline = true,
                    startupState = AppStartupState.OFFLINE,
                )
                return
            }
            return
        }
        val records = repository.statements()
        val pending = mutable.value.pendingStatement
        val ids = List(records.length()) { records.getJSONObject(it).getString("id") }
        val missing = pending != null && CustomerInvitation.statementIndex(ids, pending) == null
        val policyMap = mutableMapOf<String, JSONObject>()
        runCatching { repository.devicePolicies() }.getOrNull()?.let { rows ->
            for (index in 0 until rows.length()) {
                val policy = rows.getJSONObject(index)
                val id = policy.getString("agreement_id")
                policyMap[id] = policy
                // Customer sessions display policy only. The enrolled sync job verifies each command.
            }
        }
        val balance = policyMap.values.firstOrNull()?.optLong("balance", -1L)
        mutable.value = mutable.value.copy(
            agreements = records,
            pendingStatement = pending.takeIf { missing },
            linkedStatement = if (missing) null else pending ?: mutable.value.linkedStatement,
            policies = policyMap,
            deviceOwner = DeviceControlManager.isDeviceOwner(context),
            offline = false,
            error = if (missing) R.string.statement_pending else null,
            lastSync = System.currentTimeMillis(),
            startupState = EnrollmentParser.resolveStartupState(true, false, false, balance),
        )
    }

    private fun launch(fallback: Int, action: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.value = mutable.value.copy(busy = true, error = null, notice = null)
        viewModelScope.launch {
            try {
                action()
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: SessionExpired) {
                mutable.value = PortalState(
                    error = R.string.portal_session_expired,
                    deviceOwner = DeviceControlManager.isDeviceOwner(getApplication()),
                )
            } catch (failure: Exception) {
                val message = when (failure) {
                    is InvalidCustomerInvitation -> R.string.portal_invitation_invalid
                    is PortalRequestFailed -> failure.issue ?: when {
                        failure.status == 403 -> R.string.portal_access_denied
                        failure.status >= 500 -> R.string.portal_server_error
                        else -> fallback
                    }
                    is java.net.UnknownHostException -> R.string.portal_dns_error
                    is javax.net.ssl.SSLException -> R.string.portal_tls_error
                    is java.io.IOException -> R.string.portal_network_error
                    is org.json.JSONException -> R.string.portal_response_error
                    else -> fallback
                }
                android.util.Log.w("EmiPortal", "Request failed category=" + failure.javaClass.simpleName +
                    ((failure as? PortalRequestFailed)?.let { " status=" + it.status } ?: ""))
                mutable.value = mutable.value.copy(error = message)
            } finally {
                mutable.value = mutable.value.copy(busy = false)
            }
        }
    }
}

class CustomerActivity : ComponentActivity() {
    private val model by viewModels<CustomerViewModel>()
    private var locationShare: kotlinx.coroutines.Job? = null

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    override fun onPostResume() {
        super.onPostResume()
        val commandId = intent.getStringExtra(SyncWake.LOCATION_COMMAND_EXTRA) ?: return
        intent.removeExtra(SyncWake.LOCATION_COMMAND_EXTRA)
        if (!BuildConfig.IS_CORPORATE_MDM || !DeviceControlManager.isDeviceOwner(this)) return
        if (getSystemService(android.app.KeyguardManager::class.java)?.isDeviceLocked == true) {
            SyncWake.notifyLocationRequest(this, commandId)
            return
        }
        android.app.AlertDialog.Builder(this)
            .setTitle("Share location with your company?")
            .setMessage("Safety Guard will request one location fix for company device recovery.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Share location") { _, _ ->
                if (locationShare?.isActive == true) return@setPositiveButton
                locationShare = lifecycleScope.launch {
                    val result = try {
                        model.shareCorporateRecoveryLocation(commandId)
                    } catch (err: CancellationException) {
                        throw err
                    } catch (_: Exception) {
                        "Location could not be shared. This request may have expired or the device may be offline."
                    }
                    android.widget.Toast.makeText(this@CustomerActivity, result, android.widget.Toast.LENGTH_LONG).show()
                }
            }
            .show()
    }

    override fun onPause() {
        locationShare?.cancel()
        super.onPause()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val uiPrefs = getSharedPreferences("emiguard_ui_prefs", MODE_PRIVATE)
        val initialMode = EmiThemeMode.entries.firstOrNull { it.wire == uiPrefs.getString("theme_mode", "light") } ?: EmiThemeMode.LIGHT
        setContent {
            var themeMode by remember { mutableStateOf(initialMode) }
            EmiguardTheme(mode = themeMode) {
                Surface(color = MaterialTheme.colorScheme.background) {
                    Portal(
                        model = model,
                        themeMode = themeMode,
                        onChangeTheme = { next ->
                            themeMode = next
                            uiPrefs.edit().putString("theme_mode", next.wire).apply()
                        },
                    )
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val prefs = getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, MODE_PRIVATE)
        val applied = prefs.getString("applied_state", null)
        val recoveryActive = BuildConfig.IS_CORPORATE_MDM && prefs.getBoolean("recovery_active", false)
        val lockActive = applied == "FULL_RESTRICTED" || recoveryActive
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(lockActive)
            setTurnScreenOn(lockActive)
        }
        if (!EmiguardFeatureFlags.AUTO_ENTER_LOCK_TASK_ON_RESUME || !EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return
        if (!DeviceControlManager.isDeviceOwner(this)) return
        runCatching {
            val dpm = getSystemService(android.app.admin.DevicePolicyManager::class.java)
            val admin = android.content.ComponentName(this, EmiguardDeviceAdminReceiver::class.java)
            if (lockActive) {
                val allowed = DeviceControlManager.essentialPackages(this).toTypedArray()
                dpm?.setLockTaskPackages(admin, allowed)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    dpm?.setLockTaskFeatures(
                        admin,
                        android.app.admin.DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD or
                            android.app.admin.DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS,
                    )
                }
                startLockTask()
            } else {
                stopLockTask()
                dpm?.setLockTaskPackages(admin, emptyArray())
            }
        }
    }
}

@Composable
private fun Portal(

    model: CustomerViewModel,
    themeMode: EmiThemeMode,
    onChangeTheme: (EmiThemeMode) -> Unit,
) {
    val state by model.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val resolver = context.contentResolver
    var notificationsGranted by remember {
        mutableStateOf(
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        )
    }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        notificationsGranted = granted ||
            (context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true)
    }
    var locationGranted by remember { mutableStateOf(DeviceLocationHelper.hasPermission(context)) }
    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { locationGranted = DeviceLocationHelper.hasPermission(context) }
    LaunchedEffect(state.policies, state.deviceOwner, state.lastSync) {
        val host = context as? Activity
        if (host != null && state.deviceOwner && state.policies.isNotEmpty()) {
            model.restoreIfRequired(host)
        }
    }
    var requestedDocument by remember { mutableStateOf<Pair<String, String?>?>(null) }
    val saveDocument = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val request = requestedDocument
        requestedDocument = null
        if (uri != null && request != null && model.state.value.signedIn) {
            model.download(request.first, request.second, uri, resolver)
        }
    }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var repeatPassword by remember { mutableStateOf("") }
    var phoneMode by remember { mutableStateOf(false) }
    var phoneAvailable by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(state.signedIn) {
        if (!state.signedIn) {
            phoneMode = false
            phoneAvailable = model.phoneAuthEnabled()
            if (phoneAvailable == false) phoneMode = false
        }
    }
    var phoneInput by remember { mutableStateOf("") }
    var otpCode by remember { mutableStateOf("") }
    var otpSent by remember { mutableStateOf(false) }
    var authTab by rememberSaveable { mutableStateOf("sign_in") }
    var formError by remember { mutableStateOf<Int?>(null) }

    var setup by remember { mutableStateOf(false) }
    var recovering by remember { mutableStateOf(false) }
    var activationAgreement by rememberSaveable { mutableStateOf("") }
    var activationCode by rememberSaveable { mutableStateOf("") }
    var showQrScanner by remember { mutableStateOf(false) }
    var scanNotice by remember { mutableStateOf<String?>(null) }
    val isRinging by DeviceRingManager.isRinging.collectAsStateWithLifecycle()
    LaunchedEffect(state.notice) {
        if (state.notice == R.string.check_customer_email) authTab = "sign_in"
    }
    if (showQrScanner) {
        QrScannerOverlay(
            title = "Scan activation QR code",
            subtitle = "Scan the enrollment QR shown in Admin Web → Device control centre.",
            onScanned = { raw ->
                showQrScanner = false
                val parsed = EnrollmentParser.parseActivationInput(raw, activationAgreement)
                if (parsed != null) {
                    activationAgreement = parsed.agreementId
                    activationCode = parsed.enrollmentToken
                    scanNotice = "QR scanned! Activating device…"
                    model.activateDevice(parsed.enrollmentToken, parsed.agreementId)
                } else {
                    activationCode = raw
                    scanNotice = "QR scanned — check Agreement ID and tap Activate."
                }
            },
            onDismiss = { showQrScanner = false },
        )
        return
    }
    if (setup) {
        RetailSetup(onExit = { setup = false })
        return
    }
    // State D: Enrollment rejected — show category-specific recovery guidance while keeping saved account access intact
    if (state.revoked) {
        val tokens = emiTokens(themeMode)
        val cachedSyncText = state.lastSync?.let {
            java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT).format(java.util.Date(it))
        }
        val (title, body) = when (state.revokedReason) {
            SyncFailureReason.INVITATION_EXPIRED ->
                "Pairing invitation expired or already used" to
                    "This short-lived QR invitation can no longer activate the device. Ask your shop for a fresh pairing QR. No factory reset is needed to view your EMI account."
            SyncFailureReason.CREDENTIAL_EXPIRED ->
                "Device sync credential expired" to
                    "The device-management credential expired before automatic renewal completed. Sign in with your customer account below to access your live agreements, balances, and receipts without resetting your phone."
            SyncFailureReason.CREDENTIAL_REVOKED ->
                "Device credential revoked" to
                    "This device credential was explicitly revoked by the shop. Your agreement history and payment receipts remain preserved — sign in with your customer account below to view live details."
            SyncFailureReason.DEVICE_RELEASED ->
                "Device management released" to
                    "This device has already been released from EMI management. You can sign in to your customer account below to download your release receipt and payment history."
            SyncFailureReason.AGREEMENT_MISMATCH ->
                "Agreement mismatch" to
                    "The enrollment credential does not match this agreement ID. Double-check the QR code with your shop, or sign in with your customer account below."
            SyncFailureReason.ENV_MISMATCH ->
                "Environment mismatch" to
                    "This app build is pointed at a different backend than the provisioning payload. Contact your shop for the matching app build or sign in to the correct portal."
            SyncFailureReason.PERMISSION_DENIED ->
                "Enrollment credential rejected" to
                    "The server denied device sync authorization (HTTP 401 / 42501). Your shop may need to issue a fresh pairing invitation if device management is still active. Sign in below to view your EMI account immediately."
            else ->
                "Enrollment credential rejected" to
                    "This device's stored enrollment credential was rejected by the server (HTTP 401 / 42501). Sign in with your customer account below to view live balances and receipts — no factory reset is required."
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(horizontal = 20.dp, vertical = 24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ShopHeader()
                Surface(
                    shape = RoundedCornerShape(EmiRadius.xl),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, tokens.border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .clip(CircleShape)
                                .background(tokens.dangerSoft),
                            contentAlignment = Alignment.Center,
                        ) {
                            EmiIcon(EmiIconKind.WARNING, tokens.danger, 26.dp)
                        }
                        Text(
                            title,
                            style = MaterialTheme.typography.headlineSmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            textAlign = TextAlign.Center,
                        )
                        Text(
                            body,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                        if (cachedSyncText != null) {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = tokens.subtleSurface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        EmiIcon(EmiIconKind.CHECK, tokens.success, 15.dp)
                                        Text(
                                            "Saved agreement data preserved",
                                            style = MaterialTheme.typography.titleSmall,
                                            color = MaterialTheme.colorScheme.onSurface,
                                        )
                                    }
                                    Text(
                                        "Last successful sync: $cachedSyncText. Sign in with your customer account below to view live balances, schedules, and receipts.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(2.dp))
                        EmiPrimaryButton("Continue to account sign-in", modifier = Modifier.fillMaxWidth().height(52.dp)) {
                            model.continueWithCustomerAccount()
                        }
                    }
                }
            }
        }
        return
    }
    if (state.signedIn && !recovering) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (isRinging) {
                Surface(color = Color(0xFFDC2626), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Phone is ringing", color = Color.White, style = MaterialTheme.typography.titleSmall)
                        Button(
                            onClick = { DeviceRingManager.stop(context) },
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFFDC2626)),
                        ) { Text("Stop ringing") }
                    }
                }
            }
            Box(modifier = Modifier.weight(1f)) {
                if (BuildConfig.IS_HARDWARE_QA_BUILD) {
                    QaHardwareHome(
                        lastSyncMs = state.lastSync,
                        busy = state.busy,
                        onSyncNow = model::refresh,
                        onRequestNotifications = {
                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        },
                    )
                } else {
                    val dpcPrefs = remember(context) {
                        context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, android.content.Context.MODE_PRIVATE)
                    }
                    var appliedState by remember { mutableStateOf(dpcPrefs.getString("applied_state", null)) }
                    var recoveryActive by remember {
                        mutableStateOf(BuildConfig.IS_CORPORATE_MDM && dpcPrefs.getBoolean("recovery_active", false))
                    }
                    DisposableEffect(dpcPrefs) {
                        val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
                        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { p, key ->
                            mainHandler.post {
                                if (key == "applied_state") {
                                    appliedState = p.getString("applied_state", null)
                                } else if (key == "recovery_active") {
                                    recoveryActive = BuildConfig.IS_CORPORATE_MDM && p.getBoolean("recovery_active", false)
                                }
                            }
                        }
                        dpcPrefs.registerOnSharedPreferenceChangeListener(listener)
                        onDispose { dpcPrefs.unregisterOnSharedPreferenceChangeListener(listener) }
                    }
                    LaunchedEffect(state.lastSync, state.busy) {
                        appliedState = dpcPrefs.getString("applied_state", null)
                        recoveryActive = BuildConfig.IS_CORPORATE_MDM && dpcPrefs.getBoolean("recovery_active", false)
                    }
                    val firstAgreement = state.agreements.optJSONObject(0)
                    val firstId = firstAgreement?.optString("id").orEmpty()
                    val firstPolicy = state.policies[firstId]
                    val isFullLock = appliedState == "FULL_RESTRICTED"
                    LaunchedEffect(isFullLock, recoveryActive) {
                        val host = context as? Activity ?: return@LaunchedEffect
                        val lockNow = isFullLock || recoveryActive
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                            host.setShowWhenLocked(lockNow)
                            host.setTurnScreenOn(lockNow)
                        }
                        if (!EmiguardFeatureFlags.AUTO_ENTER_LOCK_TASK_ON_RESUME || !EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return@LaunchedEffect
                        if (!DeviceControlManager.isDeviceOwner(host)) return@LaunchedEffect
                        host.runCatching {
                            val dpm = getSystemService(android.app.admin.DevicePolicyManager::class.java)
                            val admin = android.content.ComponentName(this, EmiguardDeviceAdminReceiver::class.java)
                            if (lockNow) {
                                val allowed = DeviceControlManager.essentialPackages(this).toTypedArray()
                                dpm?.setLockTaskPackages(admin, allowed)
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                                    dpm?.setLockTaskFeatures(
                                        admin,
                                        android.app.admin.DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD or
                                            android.app.admin.DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS,
                                    )
                                }
                                startLockTask()
                            } else {
                                stopLockTask()
                                dpm?.setLockTaskPackages(admin, emptyArray())
                            }
                        }
                    }
                    if (recoveryActive) {
                        val resolvedCompany = firstPolicy?.optString("shop_name")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: firstAgreement?.optString("shop")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_name", "").orEmpty()
                        val resolvedAddress = firstPolicy?.optString("shop_address")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_address", "").orEmpty()
                        val resolvedPhone = dpcPrefs.getString("recovery_support_contact", null)
                            ?.takeIf { it.isNotBlank() && it != "null" }
                            ?: firstPolicy?.optString("shop_phone")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_phone", "").orEmpty()
                        TheftModeScreen(
                            companyName = resolvedCompany,
                            assetId = dpcPrefs.getString("asset_ref", null)
                                ?.takeIf { it.isNotBlank() } ?: firstId.take(8).uppercase(),
                            companyAddress = resolvedAddress,
                            supportPhone = resolvedPhone,
                            recoveryMessage = dpcPrefs.getString("recovery_message", null)
                                ?.takeIf { it.isNotBlank() }
                                ?: "This device is a registered company-owned asset and has been reported lost or stolen. Please contact the company using the information below to arrange its safe return.",
                        )
                    } else if (BuildConfig.IS_CORPORATE_MDM && state.enrolledByDevice) {
                        val corpTokens = emiTokens(themeMode)
                        var restoreCode by remember { mutableStateOf("") }
                        var showPermissions by remember { mutableStateOf(false) }
                        if (showPermissions) {
                            Column(modifier = Modifier.fillMaxSize().safeDrawingPadding()) {
                                Surface(
                                    color = MaterialTheme.colorScheme.surface,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = EmiSpacing.sm, vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            TextButton(
                                                onClick = { showPermissions = false },
                                                modifier = Modifier.defaultMinSize(minHeight = 44.dp),
                                            ) {
                                                Text("← Back", color = MaterialTheme.colorScheme.onSurface, style = MaterialTheme.typography.labelLarge)
                                            }
                                            Text(
                                                "Permissions & Setup",
                                                style = MaterialTheme.typography.titleMedium,
                                                color = MaterialTheme.colorScheme.onSurface,
                                            )
                                        }
                                        HorizontalDivider(color = corpTokens.border, thickness = 1.dp)
                                    }
                                }
                                Box(modifier = Modifier.weight(1f)) {
                                    DeviceSetupScreen(
                                        themeMode = themeMode,
                                        notificationsGranted = notificationsGranted,
                                        onRequestNotifications = {
                                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                        },
                                        onRefresh = model::refresh,
                                    )
                                }
                            }
                        } else {
                        val support = firstPolicy?.optString("shop_phone")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_phone", "").orEmpty()
                        val shopAddress = firstPolicy?.optString("shop_address")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_address", "").orEmpty()
                        val deviceUser = firstAgreement?.optString("customer")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_device_user", "").orEmpty()
                        val employeeCode = firstPolicy?.optString("employee_code")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_employee_code", "").orEmpty()
                        val department = firstPolicy?.optString("department")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_department", "").orEmpty()
                        val cachedShopName = firstPolicy?.optString("shop_name")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_name", "").orEmpty()
                        val cachedDeviceLabel = firstAgreement?.optString("device")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_device_label", "").orEmpty()
                        val corporateEnrollment = firstPolicy?.optString("management_mode") == "corporate_mdm"
                        val batteryExempt = remember(state.lastSync) {
                            val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as? android.os.PowerManager
                            runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) == true }.getOrDefault(false)
                        }
                        val assetIdText = dpcPrefs.getString("asset_ref", null)?.takeIf { it.isNotBlank() } ?: firstId.take(8).uppercase()
                        LazyColumn(
                            modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.xl),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, corpTokens.border),
                                    shadowElevation = 1.dp,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        Modifier.padding(20.dp),
                                        verticalArrangement = Arrangement.spacedBy(14.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                modifier = Modifier.weight(1f).padding(end = 8.dp),
                                            ) {
                                                `in`.emiguard.portal.ui.ShopLogo(48.dp)
                                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Surface(
                                                        shape = RoundedCornerShape(EmiRadius.pill),
                                                        color = corpTokens.brandSoft,
                                                    ) {
                                                        Row(
                                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                        ) {
                                                            EmiIcon(EmiIconKind.SHIELD, corpTokens.brandAccent, 11.dp, filled = true)
                                                            Text("Safety Guard", style = MaterialTheme.typography.labelSmall, color = corpTokens.brandAccent)
                                                        }
                                                    }
                                                    Text(
                                                        cachedShopName.ifBlank { "Company device" },
                                                        style = MaterialTheme.typography.titleLarge,
                                                        color = MaterialTheme.colorScheme.onSurface,
                                                    )
                                                }
                                            }
                                            EmiStatusIndicator(
                                                label = if (isFullLock) "Restricted" else if (state.deviceOwner) "Protected" else "Setup needed",
                                                tone = if (isFullLock) EmiBadgeTone.WARNING else if (state.deviceOwner) EmiBadgeTone.SUCCESS else EmiBadgeTone.NEUTRAL,
                                                tokens = corpTokens,
                                            )
                                        }
                                        cachedDeviceLabel.takeIf(String::isNotBlank)?.let {
                                            Surface(
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                color = corpTokens.subtleSurface,
                                                modifier = Modifier.fillMaxWidth(),
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    EmiIcon(EmiIconKind.DEVICE, MaterialTheme.colorScheme.onSurface, 16.dp)
                                                    Text(it, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                                                }
                                            }
                                        }
                                        HorizontalDivider(color = corpTokens.border)
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                Text("Asset ID", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                Text("#$assetIdText", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                                            }
                                            if (deviceUser.isNotBlank()) {
                                                Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Text("Assigned employee", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                    Text(deviceUser, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                                                }
                                            }
                                        }
                                        if (employeeCode.isNotBlank() || department.isNotBlank()) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                if (employeeCode.isNotBlank()) {
                                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                        Text("Employee ID", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                        Text(employeeCode, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                                                    }
                                                }
                                                if (department.isNotBlank()) {
                                                    Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                        Text("Department", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                        Text(department, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                                                    }
                                                }
                                            }
                                        }
                                        if (shopAddress.isNotBlank()) {
                                            HorizontalDivider(color = corpTokens.border)
                                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                Text("Company location", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                Text(shopAddress, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                                            }
                                        }
                                    }
                                }
                            }
                            item {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.xl),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, corpTokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(18.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Text("Enrollment and management", style = MaterialTheme.typography.titleMedium)
                                        HorizontalDivider(color = corpTokens.border)
                                        ManagedDeviceStatus(
                                            label = "Company registration",
                                            status = if (corporateEnrollment) "Confirmed" else "Waiting",
                                            tone = if (corporateEnrollment) EmiBadgeTone.SUCCESS else EmiBadgeTone.WARNING,
                                            tokens = corpTokens,
                                        )
                                        ManagedDeviceStatus(
                                            label = "Android Device Owner",
                                            status = if (state.deviceOwner) "Active" else "Unavailable",
                                            tone = if (state.deviceOwner) EmiBadgeTone.SUCCESS else EmiBadgeTone.DANGER,
                                            tokens = corpTokens,
                                        )
                                        ManagedDeviceStatus(
                                            label = "Server communication",
                                            status = when {
                                                state.offline -> "Unavailable"
                                                state.lastSync != null -> "Confirmed"
                                                else -> "Pending"
                                            },
                                            tone = when {
                                                state.offline -> EmiBadgeTone.DANGER
                                                state.lastSync != null -> EmiBadgeTone.SUCCESS
                                                else -> EmiBadgeTone.WARNING
                                            },
                                            tokens = corpTokens,
                                        )
                                        ManagedDeviceStatus(
                                            label = "Push delivery",
                                            status = if (BuildConfig.PUSH_CONFIGURED) "Configured" else "Missing",
                                            tone = if (BuildConfig.PUSH_CONFIGURED) EmiBadgeTone.INFO else EmiBadgeTone.WARNING,
                                            tokens = corpTokens,
                                        )
                                        ManagedDeviceStatus(
                                            label = "Recovery",
                                            status = if (isFullLock) "Restriction active" else "IT ready",
                                            tone = if (isFullLock) EmiBadgeTone.WARNING else EmiBadgeTone.NEUTRAL,
                                            tokens = corpTokens,
                                            showDivider = false,
                                        )
                                        Spacer(Modifier.height(2.dp))
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            OutlinedButton(
                                                onClick = model::refresh,
                                                enabled = !state.busy,
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                border = BorderStroke(1.dp, corpTokens.border),
                                                modifier = Modifier.weight(1f).height(48.dp),
                                            ) {
                                                if (state.busy) {
                                                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                                                    Spacer(Modifier.width(6.dp))
                                                }
                                                Text("Refresh", maxLines = 1)
                                            }
                                            Button(
                                                onClick = { showPermissions = true },
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = MaterialTheme.colorScheme.primary,
                                                    contentColor = MaterialTheme.colorScheme.onPrimary,
                                                ),
                                                modifier = Modifier.weight(1.3f).height(48.dp),
                                            ) {
                                                Text("Permissions & Setup", maxLines = 1)
                                            }
                                        }
                                    }
                                }
                            }
                            item {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.xl),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, corpTokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(18.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier.size(30.dp).clip(CircleShape).background(corpTokens.infoSoft),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                EmiIcon(EmiIconKind.INFO, corpTokens.info, 16.dp)
                                            }
                                            Text("Management disclosure", style = MaterialTheme.typography.titleMedium)
                                        }
                                        Text(
                                            "Your company manages this device. Recovery alerts are visible. A recovery location request requires your approval and permission from Android.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        if (!notificationsGranted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                            FilledTonalButton(
                                                onClick = { notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                modifier = Modifier.fillMaxWidth().height(44.dp),
                                            ) { Text("Allow recovery alerts") }
                                        }
                                        if (!locationGranted) {
                                            OutlinedButton(
                                                onClick = {
                                                    locationPermissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                                                },
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                border = BorderStroke(1.dp, corpTokens.border),
                                                modifier = Modifier.fillMaxWidth().height(44.dp),
                                            ) { Text("Allow location while using Safety Guard") }
                                        }
                                        if (!batteryExempt) {
                                            OutlinedButton(
                                                onClick = {
                                                    val req = Intent(
                                                        android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                                                        Uri.parse("package:${context.packageName}"),
                                                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                                    val fallback = Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                                    runCatching { context.startActivity(req) }
                                                        .onFailure { runCatching { context.startActivity(fallback) } }
                                                },
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                border = BorderStroke(1.dp, corpTokens.border),
                                                modifier = Modifier.fillMaxWidth().height(44.dp),
                                            ) { Text("Allow unrestricted background activity") }
                                        }
                                    }
                                }
                            }
                            item {
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.xl),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, corpTokens.border),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(18.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Text("Support and recovery", style = MaterialTheme.typography.titleMedium)
                                        if (support.isNotBlank()) {
                                            Button(
                                                onClick = {
                                                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", support, null))) }
                                                },
                                                shape = RoundedCornerShape(EmiRadius.md),
                                                modifier = Modifier.fillMaxWidth().height(46.dp),
                                            ) {
                                                EmiIcon(EmiIconKind.PHONE, MaterialTheme.colorScheme.onPrimary, 16.dp)
                                                Spacer(Modifier.width(8.dp))
                                                Text("Call company support · $support")
                                            }
                                        }
                                        OutlinedButton(
                                            onClick = {
                                                runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", "112", null))) }
                                            },
                                            shape = RoundedCornerShape(EmiRadius.md),
                                            border = BorderStroke(1.dp, corpTokens.danger.copy(alpha = 0.35f)),
                                            modifier = Modifier.fillMaxWidth().height(46.dp),
                                        ) {
                                            EmiIcon(EmiIconKind.PHONE, corpTokens.danger, 16.dp)
                                            Spacer(Modifier.width(8.dp))
                                            Text("Emergency dialer (112)", color = corpTokens.danger)
                                        }
                                        if (isFullLock && context is ComponentActivity) {
                                            HorizontalDivider(color = corpTokens.border)
                                            EmiTextField(
                                                value = restoreCode,
                                                onValueChange = { restoreCode = it },
                                                label = "IT recovery code",
                                            )
                                            EmiPrimaryButton(
                                                label = "Restore access",
                                                enabled = restoreCode.isNotBlank() && !state.busy,
                                                busy = state.busy,
                                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                            ) {
                                                model.tryEmergencyUnlock(context, restoreCode)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        }
                    } else if (isFullLock) {
                        val lockShopName = firstPolicy?.optString("shop_name")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: firstAgreement?.optString("shop")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_name", "").orEmpty()
                        val lockShopPhone = firstPolicy?.optString("shop_phone")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_phone", "").orEmpty()
                        val lockShopAddress = firstPolicy?.optString("shop_address")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_shop_address", "").orEmpty()
                        val lockUpi = firstPolicy?.optString("upi_vpa")?.takeIf { it.isNotBlank() && it != "null" }
                            ?: dpcPrefs.getString("cached_upi_vpa", "").orEmpty()
                        EmiLockScreen(
                            shopName = lockShopName,
                            shopPhone = lockShopPhone,
                            shopAddress = lockShopAddress,
                            upiVpa = lockUpi,
                            agreementRef = firstId.take(8).uppercase(),
                            overdueAmountPaise = firstPolicy?.optLong("overdue_amount_paise")
                                ?: firstPolicy?.optLong("balance")
                                ?: firstAgreement?.optLong("next_due_amount") ?: 0L,
                            dpd = firstPolicy?.optInt("dpd") ?: 0,
                            lastSyncText = state.lastSync?.let {
                                java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT)
                                    .format(java.util.Date(it))
                            } ?: "Waiting for sync",
                            busy = state.busy,
                            onRefreshStatus = model::refresh,
                            onSubmitEmergencyCode = (context as? ComponentActivity)?.let { act ->
                                { code -> model.tryEmergencyUnlock(act, code) }
                            },
                        )
                    } else {
                        EmiCustomerApp(
                            state = state,
                            themeMode = themeMode,
                            onChangeTheme = onChangeTheme,
                            notificationsGranted = notificationsGranted,
                            downloadEnabled = !state.busy && requestedDocument == null,
                            onRequestNotifications = {
                                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            },
                            onRefresh = model::refresh,
                            onScanAgreement = if (state.enrolledByDevice) null else model::redeemQrLink,
                            onSignOut = model::signOut,

                            onRaiseDispute = model::raiseDispute,
                            onDownload = { id, reference ->
                                requestedDocument = id to reference
                                val kind = if (reference == null) "agreement" else "receipt"
                                saveDocument.launch("emiguard-$kind-${id.take(8)}.json")
                            },
                            onEmergencyUnlock = { activity, code -> model.tryEmergencyUnlock(activity, code) },
                        )
                    }
                }
            }
        }
        return
    }
    val tokens = emiTokens(themeMode)
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item { Box(Modifier.fillMaxWidth().widthIn(max = 460.dp)) { ShopHeader() } }
        item {
            var expanded by rememberSaveable { mutableStateOf(false) }
            Column(Modifier.fillMaxWidth().widthIn(max = 460.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Hide wallpaper options" else "Shivam lock screen wallpaper") }
                if (expanded) {
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.xl),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(Modifier.padding(16.dp)) { ShopWallpaper() }
                    }
                }
            }
        }
        if (state.busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp)) }
        state.error?.let { error ->
            item {
                Surface(
                    shape = RoundedCornerShape(EmiRadius.md),
                    color = tokens.dangerSoft,
                    border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        EmiIcon(EmiIconKind.WARNING, tokens.danger, 16.dp)
                        Text(stringResource(error), color = tokens.danger, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        state.notice?.let { notice ->
            item {
                Surface(
                    shape = RoundedCornerShape(EmiRadius.md),
                    color = tokens.successSoft,
                    border = BorderStroke(1.dp, tokens.success.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        EmiIcon(EmiIconKind.CHECK, tokens.success, 16.dp)
                        Text(stringResource(notice), color = tokens.success, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        if (recovering) {
            item {
                Box(Modifier.fillMaxWidth().widthIn(max = 460.dp)) {
                    PasswordRecovery(email) { recovering = false }
                }
            }
        } else item {
            val authTabs = listOf(
                "sign_in" to "Sign in",
                "sign_up" to "Sign up",
                "admin" to "Admin",
                "device" to "Device",
            )
            Surface(
                Modifier.fillMaxWidth().widthIn(max = 460.dp),
                shape = RoundedCornerShape(EmiRadius.xl),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, tokens.border),
            ) {
                Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    // Unified 4-tab segmented switcher
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.md),
                        color = tokens.subtleSurface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            authTabs.forEach { (id, label) ->
                                val selected = authTab == id
                                Surface(
                                    onClick = {
                                        if (!state.busy && authTab != id) {
                                            authTab = id
                                            formError = null
                                            otpSent = false
                                            password = ""
                                            repeatPassword = ""
                                            scanNotice = null
                                        }
                                    },
                                    shape = RoundedCornerShape(EmiRadius.sm),
                                    color = if (selected) MaterialTheme.colorScheme.surface else Color.Transparent,
                                    border = if (selected) BorderStroke(1.dp, tokens.border) else null,
                                    modifier = Modifier.weight(1f).height(40.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 4.dp)) {
                                        Text(
                                            text = label,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    when (authTab) {
                        "sign_in" -> {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(stringResource(R.string.customer_sign_in), style = MaterialTheme.typography.titleLarge)
                                Text(
                                    if (phoneMode) "Sign in with your verified mobile number."
                                    else stringResource(R.string.account_help),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            // Segmented Email / Mobile OTP toggle
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = tokens.subtleSurface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(4.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    listOf(false to "Email", true to "Mobile OTP").forEach { (isPhone, label) ->
                                        val selected = phoneMode == isPhone
                                        val enabled = if (isPhone) phoneAvailable != false && !state.busy else !state.busy
                                        Surface(
                                            onClick = {
                                                if (enabled) {
                                                    phoneMode = isPhone
                                                    if (!isPhone) otpSent = false
                                                    formError = null
                                                }
                                            },
                                            shape = RoundedCornerShape(EmiRadius.sm),
                                            color = if (selected) MaterialTheme.colorScheme.surface else Color.Transparent,
                                            border = if (selected) BorderStroke(1.dp, tokens.border) else null,
                                            modifier = Modifier.weight(1f).height(38.dp),
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Text(
                                                    label,
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = when {
                                                        !enabled -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
                                                        selected -> MaterialTheme.colorScheme.onSurface
                                                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                                                    },
                                                    maxLines = 1,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                            if (phoneAvailable == false) {
                                Text(
                                    stringResource(R.string.email_only_sign_in),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (phoneMode) {
                                EmiTextField(
                                    phoneInput,
                                    { phoneInput = it.filter { ch -> ch.isDigit() || ch == '+' }.take(13); formError = null },
                                    "Mobile number (+91… or 10 digits)",
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                )
                                if (otpSent) {
                                    EmiTextField(
                                        otpCode,
                                        { otpCode = it.filter(Char::isDigit).take(6); formError = null },
                                        "6-digit SMS OTP",
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    )
                                }
                                formError?.let { Text(stringResource(it), color = tokens.danger, style = MaterialTheme.typography.bodySmall) }
                                val e164 = remember(phoneInput) {
                                    val d = phoneInput.filter(Char::isDigit)
                                    when {
                                        d.length == 10 -> "+91$d"
                                        d.length == 12 && d.startsWith("91") -> "+$d"
                                        phoneInput.startsWith("+") && d.length in 10..15 -> "+$d"
                                        else -> ""
                                    }
                                }
                                EmiPrimaryButton(
                                    label = if (otpSent) "Verify & Sign in" else "Send SMS OTP",
                                    busy = state.busy,
                                    enabled = e164.isNotEmpty() && (!otpSent || otpCode.length == 6),
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                ) {
                                    if (!otpSent) {
                                        model.sendPhoneOtp(e164) { otpSent = true }
                                    } else {
                                        model.verifyPhoneOtp(e164, otpCode)
                                        otpCode = ""
                                    }
                                }
                                if (otpSent) {
                                    TextButton(
                                        onClick = { otpSent = false; otpCode = "" },
                                        modifier = Modifier.align(Alignment.CenterHorizontally),
                                    ) {
                                        Text("Change mobile number")
                                    }
                                }
                            } else {
                                EmiTextField(
                                    email,
                                    { email = it; formError = null },
                                    stringResource(R.string.email),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                )
                                EmiTextField(
                                    password,
                                    { password = it; formError = null },
                                    stringResource(R.string.password),
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                                    visualTransformation = PasswordVisualTransformation(),
                                )
                                formError?.let { Text(stringResource(it), color = tokens.danger, style = MaterialTheme.typography.bodySmall) }
                                EmiPrimaryButton(
                                    label = stringResource(R.string.sign_in),
                                    busy = state.busy,
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                ) {
                                    formError = when {
                                        !Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() -> R.string.signup_email_invalid
                                        password.isEmpty() -> R.string.password_required
                                        else -> null
                                    }
                                    if (formError == null) {
                                        model.signIn(email, password)
                                        password = ""
                                    }
                                }
                                TextButton(
                                    enabled = !state.busy,
                                    modifier = Modifier.align(Alignment.CenterHorizontally),
                                    onClick = {
                                        password = ""
                                        recovering = true
                                    },
                                ) { Text(stringResource(R.string.forgot_password)) }
                            }
                        }

                        "sign_up" -> {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(stringResource(R.string.create_customer_account), style = MaterialTheme.typography.titleLarge)
                                Text(
                                    stringResource(R.string.signup_help),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            EmiTextField(
                                email,
                                { email = it; formError = null },
                                stringResource(R.string.email),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            )
                            EmiTextField(
                                password,
                                { password = it; formError = null },
                                stringResource(R.string.password),
                                supportingText = stringResource(R.string.signup_password_length),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                                visualTransformation = PasswordVisualTransformation(),
                            )
                            EmiTextField(
                                repeatPassword,
                                { repeatPassword = it; formError = null },
                                stringResource(R.string.signup_confirm_password),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                                visualTransformation = PasswordVisualTransformation(),
                            )
                            formError?.let { Text(stringResource(it), color = tokens.danger, style = MaterialTheme.typography.bodySmall) }
                            EmiPrimaryButton(
                                label = stringResource(R.string.signup_verify_email),
                                busy = state.busy,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                formError = when {
                                    !Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() -> R.string.signup_email_invalid
                                    password.length < 12 -> R.string.signup_password_length
                                    password != repeatPassword -> R.string.signup_password_mismatch
                                    else -> null
                                }
                                if (formError == null) {
                                    model.signUp(email, password)
                                    password = ""
                                    repeatPassword = ""
                                }
                            }
                        }

                        "admin" -> {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("Admin & Retailer sign-in", style = MaterialTheme.typography.titleLarge)
                                Text(
                                    "Staff and company owners sign in with mandatory 2FA to register or manage company devices.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = tokens.subtleSurface,
                                border = BorderStroke(1.dp, tokens.border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    listOf(
                                        "1. Sign in with your work email & password",
                                        "2. Verify your 6-digit authenticator (2FA) code",
                                        "3. Select your shop/branch & enroll the device",
                                    ).forEach { line ->
                                        Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                                    }
                                }
                            }
                            EmiPrimaryButton(
                                label = "Continue to Admin sign-in",
                                busy = state.busy,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                email = ""
                                password = ""
                                setup = true
                            }
                            TextButton(
                                enabled = !state.busy,
                                modifier = Modifier.align(Alignment.CenterHorizontally),
                                onClick = {
                                    password = ""
                                    recovering = true
                                },
                            ) { Text(stringResource(R.string.forgot_password)) }
                        }

                        "device" -> {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("Managed-device activation", style = MaterialTheme.typography.titleLarge)
                                Text(
                                    "Scan the enrollment QR shown in Admin Web → Device control centre, or enter the code manually.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            EmiPrimaryButton(
                                label = "Scan device activation QR",
                                busy = state.busy,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                scanNotice = null
                                showQrScanner = true
                            }
                            scanNotice?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall, color = tokens.success)
                            }
                            HorizontalDivider(color = tokens.border)
                            Text(
                                "Or enter details manually:",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            EmiTextField(
                                activationAgreement,
                                { activationAgreement = it.trim() },
                                "Agreement ID (UUID, optional if in code)",
                            )
                            EmiTextField(
                                activationCode,
                                { activationCode = it },
                                "Activation code or scanned QR payload",
                                singleLine = false,
                            )
                            OutlinedButton(
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                                shape = RoundedCornerShape(EmiRadius.md),
                                border = BorderStroke(1.dp, tokens.border),
                                enabled = !state.busy && activationCode.trim().length >= 12,
                                onClick = { model.activateDevice(activationCode, activationAgreement) },
                            ) {
                                Text("Activate & open dashboard")
                            }
                            Text(
                                "1) Shop creates the sale/asset · 2) Shares a short-lived QR/code · 3) This app pairs securely and opens your dashboard.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ManagedDeviceStatus(
    label: String,
    status: String,
    tone: EmiBadgeTone,
    tokens: `in`.emiguard.portal.ui.EmiSemanticColors,
    showDivider: Boolean = true,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f).padding(end = 10.dp),
        )
        `in`.emiguard.portal.ui.EmiStatusIndicator(label = status, tone = tone, tokens = tokens)
    }
    if (showDivider) {
        HorizontalDivider(color = tokens.border, thickness = 0.75.dp)
    }
}
