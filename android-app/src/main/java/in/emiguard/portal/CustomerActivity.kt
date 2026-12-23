package `in`.emiguard.portal

import android.os.Bundle
import android.os.Build
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.util.Patterns
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import `in`.emiguard.portal.ui.AppPrivacyGate
import `in`.emiguard.portal.ui.ShopHeader
import `in`.emiguard.portal.ui.ShopWallpaper
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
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
import `in`.emiguard.portal.ui.EmiCustomerApp
import `in`.emiguard.portal.ui.EmiThemeMode
import `in`.emiguard.portal.ui.EmiguardTheme
import `in`.emiguard.portal.ui.emiTokens
import `in`.emiguard.portal.ui.EmiPrimaryButton
import `in`.emiguard.portal.ui.EmiTextField
import `in`.emiguard.portal.ui.QrScannerOverlay
import androidx.lifecycle.AndroidViewModel

internal data class PortalState(
    val signedIn: Boolean = false,
    val enrolledByDevice: Boolean = false,
    val offline: Boolean = false,
    val revoked: Boolean = false,
    val startupState: AppStartupState = AppStartupState.FIRST_INSTALL,
    val busy: Boolean = false,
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
        val enrolled = secureStore.readEnrolledAgreement()
        if (enrolled != null) {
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
        } else if (repository.restoreSession()) {
            mutable.value = mutable.value.copy(signedIn = true, startupState = AppStartupState.ENROLLED)
            refresh()
        }
    }

    /** Enrolls this installation using a single-use/short-lived activation payload bound with AndroidKeyStore ECDSA key pair. */
    fun activateDevice(rawPayload: String, fallbackAgreementId: String = "") = launch(R.string.sync_failed) {
        val parsed = EnrollmentParser.parseActivationInput(rawPayload, fallbackAgreementId)
            ?: throw IllegalArgumentException("Invalid activation code")
        val status = repository.borrowerStatusByToken(parsed.agreementId, parsed.enrollmentToken)
        val fingerprint = DeviceIdentity.ensureKeyPairFingerprint()
        secureStore.saveEnrolledAgreement(parsed.agreementId, parsed.enrollmentToken, fingerprint)
        // Persist loan_id into DPC prefs so DeviceSyncJobService and restoration work immediately.
        getApplication<Application>()
            .getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
            .edit()
            .putString("loan_id", parsed.agreementId)
            .apply()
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
            agreements = agreements,
            policies = policies,
            lastSync = now,
            error = null,
            startupState = EnrollmentParser.resolveStartupState(true, false, false, balance),
        )
    }

    fun clearEnrollmentForRecovery() {
        secureStore.clearEnrolledState()
        DeviceIdentity.deleteKeyPair()
        mutable.value = PortalState(
            deviceOwner = DeviceControlManager.isDeviceOwner(getApplication()),
            startupState = AppStartupState.FIRST_INSTALL,
        )
    }

    fun signIn(email: String, password: String) = launch(R.string.login_failed) {
        repository.signIn(email.trim(), password)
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
        try { repository.claimAccess() }
        catch (failure: PortalRequestFailed) { if (failure.status != 404) throw failure }
        mutable.value = mutable.value.copy(signedIn = true)
        sync()
    }

    fun redeemQrLink(code: String) = launch(R.string.sync_failed) {
        repository.redeemCustomerQrLink(code)
        sync()
    }

    fun refresh() = launch(R.string.sync_failed) { sync() }
    fun raiseDispute(agreementId: String, reason: String) = launch(R.string.dispute_failed) {
        repository.openDispute(agreementId, reason.trim())
        mutable.value = mutable.value.copy(notice = R.string.dispute_submitted)
        sync()
    }
    // Foreground refresh may restore access, never remove management or apply a requested tier.
    fun restoreIfRequired(activity: Activity) {
        val context = getApplication<Application>()
        if (!DeviceControlManager.isDeviceOwner(context)) return
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val loan = prefs.getString("loan_id", null) ?: return
        val policy = mutable.value.policies[loan] ?: return
        val expired = DevicePolicyEngine.isLockLeaseExpired(prefs.getLong("last_verified_lock_at", 0L), System.currentTimeMillis())
        if (expired || policy.optBoolean("on_hold") || policy.optLong("balance", -1L) == 0L ||
            policy.optString("policy_tier") == "unrestricted") {
            if (DeviceControlManager.forceEmergencyUnlock(context, activity)) {
                prefs.edit().remove("last_verified_lock_at").putString("applied_state", "ACTIVE_UNRESTRICTED").apply()
            }
        }
    }

    fun tryEmergencyUnlock(activity: Activity?, code: String): Boolean {
        val context = getApplication<Application>()
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val token = SecureDpcStore.from(context).readEnrollmentToken()
        val loanId = prefs.getString("loan_id", null)
        val deadline = DevicePolicyEngine.restorationDeadline(token, loanId, code,
            System.currentTimeMillis() / 1000L, prefs.getLong("last_restoration", 0))
        if (deadline == null) {
            mutable.value = mutable.value.copy(error = R.string.emergency_unlock_invalid)
            return false
        }
        val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
        if (ok) {
            val pending = prefs.getStringSet("restoration_reports", emptySet()).orEmpty() + deadline.toString()
            prefs.edit().remove("last_verified_lock_at").putString("applied_state", "ACTIVE_UNRESTRICTED")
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
        mutable.value = PortalState(busy = true, deviceOwner = DeviceControlManager.isDeviceOwner(getApplication()))
        secureStore.clearEnrolledState()
        DeviceIdentity.deleteKeyPair()
        repository.signOut()
    }

    private suspend fun sync() {
        val context = getApplication<Application>()
        val enrolled = secureStore.readEnrolledAgreement()
        if (enrolled != null && mutable.value.enrolledByDevice) {
            try {
                val status = repository.borrowerStatusByToken(enrolled.first, enrolled.second)
                // Also wake background command polling so Ring/Lock/Unlock execute immediately on refresh.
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
                    error = null,
                    lastSync = now,
                    startupState = EnrollmentParser.resolveStartupState(true, false, false, balance),
                )
            } catch (failure: PortalRequestFailed) {
                if (failure.status in listOf(401, 403, 404)) {
                    // State D: Revoked or expired enrollment
                    mutable.value = mutable.value.copy(
                        revoked = true,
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
            policies = policyMap,
            deviceOwner = DeviceControlManager.isDeviceOwner(context),
            offline = false,
            error = null,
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
                    error = R.string.login_failed,
                    deviceOwner = DeviceControlManager.isDeviceOwner(getApplication()),
                )
            } catch (_: Exception) {
                mutable.value = mutable.value.copy(error = fallback)
            } finally {
                mutable.value = mutable.value.copy(busy = false)
            }
        }
    }
}

class CustomerActivity : ComponentActivity() {
    private val model by viewModels<CustomerViewModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uiPrefs = getSharedPreferences("emiguard_ui_prefs", MODE_PRIVATE)
        val initialMode = EmiThemeMode.entries.firstOrNull { it.wire == uiPrefs.getString("theme_mode", "system") } ?: EmiThemeMode.SYSTEM
        setContent {
            var themeMode by remember { mutableStateOf(initialMode) }
            EmiguardTheme(mode = themeMode) {
                Surface(color = MaterialTheme.colorScheme.background) {
                    AppPrivacyGate { lockApp ->
                    Portal(
                        lockApp = lockApp,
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
    }
}

@Composable
private fun Portal(
    lockApp: () -> Unit,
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
    LaunchedEffect(state.policies, state.deviceOwner) {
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
    var phoneMode by remember { mutableStateOf(true) }
    var phoneInput by remember { mutableStateOf("") }
    var otpCode by remember { mutableStateOf("") }
    var otpSent by remember { mutableStateOf(false) }
    var creatingAccount by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<Int?>(null) }
    var diagnostics by remember { mutableStateOf(false) }
    var setup by remember { mutableStateOf(false) }
    var recovering by remember { mutableStateOf(false) }
    var showLegacySignIn by rememberSaveable { mutableStateOf(false) }
    var activationAgreement by rememberSaveable { mutableStateOf("") }
    var activationCode by rememberSaveable { mutableStateOf("") }
    var showQrScanner by remember { mutableStateOf(false) }
    var scanNotice by remember { mutableStateOf<String?>(null) }
    val isRinging by DeviceRingManager.isRinging.collectAsStateWithLifecycle()
    LaunchedEffect(state.notice) {
        if (state.notice == R.string.check_customer_email) creatingAccount = false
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
    // State D: Enrollment revoked or expired — clear recovery screen
    if (state.revoked) {
        val tokens = emiTokens(themeMode)
        Column(
            modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            ShopHeader()
            Text("Enrollment expired or revoked", style = MaterialTheme.typography.headlineSmall, color = tokens.danger)
            Text(
                "This device's previous enrollment token is no longer active. Request a fresh activation code or QR from your shop to re-enroll securely.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            EmiPrimaryButton("Re-enroll this device", modifier = Modifier.fillMaxWidth()) {
                model.clearEnrollmentForRecovery()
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
                        Text("Phone is ringing (shop alert)", color = Color.White, style = MaterialTheme.typography.titleSmall)
                        Button(
                            onClick = { DeviceRingManager.stop(context) },
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFFDC2626)),
                        ) { Text("Stop ringing") }
                    }
                }
            }
            Box(modifier = Modifier.weight(1f)) {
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
                    onLockApp = lockApp,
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
        return
    }
    val tokens = emiTokens(themeMode)
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item { ShopHeader() }
        item {
            var expanded by rememberSaveable { mutableStateOf(false) }
            TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Hide wallpaper options" else "Shivam lock screen wallpaper") }
            if (expanded) ShopWallpaper()
        }
        if (state.busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        state.error?.let { error -> item { Text(stringResource(error), color = tokens.danger) } }
        state.notice?.let { notice -> item { Text(stringResource(notice), color = tokens.success) } }
        if (recovering) {
            item { PasswordRecovery(email) { recovering = false } }
        } else {
            item {
                // State A: Device-enrollment-first Welcome screen (no forced email/password login)
                Surface(
                    Modifier.fillMaxWidth(),
                    shape = androidx.compose.foundation.shape.RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = androidx.compose.foundation.BorderStroke(1.dp, tokens.border),
                ) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Activate your EMIGuard device", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "Scan the QR code shown in your shop's Admin Web portal to automatically link this device — no typing required.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        EmiPrimaryButton(
                            label = "Scan QR Code from Admin Web",
                            busy = state.busy,
                            modifier = Modifier.fillMaxWidth(),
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
                            "Agreement ID (UUID, optional if included in code)",
                        )
                        EmiTextField(
                            activationCode,
                            { activationCode = it },
                            "Activation code or scanned QR payload",
                            singleLine = false,
                        )
                        OutlinedButton(
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            shape = androidx.compose.foundation.shape.RoundedCornerShape(50.dp),
                            enabled = !state.busy && activationCode.trim().length >= 12,
                            onClick = { model.activateDevice(activationCode, activationAgreement) },
                        ) {
                            Text("Activate & open dashboard")
                        }
                        Text(
                            "How enrollment works: 1) Retailer creates your EMI sale · 2) Retailer shares a short-lived code/QR · 3) This app generates a hardware-backed Keystore key and opens your dashboard automatically.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            shape = androidx.compose.foundation.shape.RoundedCornerShape(50.dp),
                            enabled = !state.busy,
                            onClick = { setup = true },
                        ) {
                            Text(stringResource(R.string.retail_setup))
                        }
                        TextButton(
                            onClick = { showLegacySignIn = !showLegacySignIn },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                        ) {
                            Text(if (showLegacySignIn) "Hide existing account sign-in" else "Already have Mobile OTP or Email sign-in?")
                        }
                    }
                }
            }
            if (showLegacySignIn) item {
                Surface(
                    Modifier.fillMaxWidth(),
                    shape = androidx.compose.foundation.shape.RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = androidx.compose.foundation.BorderStroke(1.dp, tokens.border),
                ) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(stringResource(if (creatingAccount) R.string.create_customer_account else R.string.customer_sign_in),
                            style = MaterialTheme.typography.titleLarge)
                        if (!creatingAccount) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = phoneMode,
                                    onClick = { phoneMode = true; formError = null },
                                    label = { Text("Mobile OTP") },
                                )
                                FilterChip(
                                    selected = !phoneMode,
                                    onClick = { phoneMode = false; otpSent = false; formError = null },
                                    label = { Text("Email") },
                                )
                            }
                        }
                        if (!creatingAccount && phoneMode) {
                            Text(
                                "Sign in with your verified mobile number — no email required. SMS OTP uses Supabase Auth (charges apply once SMS provider is enabled).",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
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
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (!otpSent) {
                                    model.sendPhoneOtp(e164) { otpSent = true }
                                } else {
                                    model.verifyPhoneOtp(e164, otpCode)
                                    otpCode = ""
                                }
                            }
                            if (otpSent) {
                                TextButton(onClick = { otpSent = false; otpCode = "" }, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                                    Text("Change mobile number")
                                }
                            }
                            HorizontalDivider(color = tokens.border)
                            OutlinedButton(modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                shape = androidx.compose.foundation.shape.RoundedCornerShape(50.dp),
                                enabled = !state.busy, onClick = { email = ""; password = ""; setup = true }) {
                                Text(stringResource(R.string.retail_setup))
                            }
                        } else {
                        Text(stringResource(if (creatingAccount) R.string.signup_help else R.string.account_help),
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        EmiTextField(email, { email = it; formError = null }, stringResource(R.string.email),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                        EmiTextField(password, { password = it; formError = null }, stringResource(R.string.password),
                            supportingText = if (creatingAccount) stringResource(R.string.signup_password_length) else null,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                            visualTransformation = PasswordVisualTransformation())
                        if (creatingAccount) {
                            EmiTextField(repeatPassword, { repeatPassword = it; formError = null }, stringResource(R.string.signup_confirm_password),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                                visualTransformation = PasswordVisualTransformation())
                        }
                        formError?.let { Text(stringResource(it), color = tokens.danger, style = MaterialTheme.typography.bodySmall) }
                        EmiPrimaryButton(
                            label = stringResource(if (creatingAccount) R.string.signup_verify_email else R.string.sign_in),
                            busy = state.busy,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            formError = when {
                                !Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() -> R.string.signup_email_invalid
                                creatingAccount && password.length < 12 -> R.string.signup_password_length
                                creatingAccount && password != repeatPassword -> R.string.signup_password_mismatch
                                password.isEmpty() -> R.string.password_required
                                else -> null
                            }
                            if (formError == null) {
                                if (creatingAccount) model.signUp(email, password) else model.signIn(email, password)
                                password = ""
                                repeatPassword = ""
                            }
                        }
                        OutlinedButton(enabled = !state.busy, modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            shape = androidx.compose.foundation.shape.RoundedCornerShape(50.dp),
                            onClick = {
                                creatingAccount = !creatingAccount
                                password = ""; repeatPassword = ""; formError = null
                            }) { Text(stringResource(if (creatingAccount) R.string.signup_back else R.string.create_customer_account)) }
                        if (!creatingAccount) {
                            TextButton(enabled = !state.busy, modifier = Modifier.defaultMinSize(minHeight = 48.dp), onClick = {
                                password = ""
                                recovering = true
                            }) { Text(stringResource(R.string.forgot_password)) }
                            HorizontalDivider(color = tokens.border)
                            OutlinedButton(modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                shape = androidx.compose.foundation.shape.RoundedCornerShape(50.dp),
                                enabled = !state.busy, onClick = { email = ""; password = ""; setup = true }) {
                                Text(stringResource(R.string.retail_setup))
                            }
                        }
                        }
                    }
                }
            }
        }
        item {
            Surface(
                Modifier.fillMaxWidth(),
                shape = androidx.compose.foundation.shape.RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = androidx.compose.foundation.BorderStroke(1.dp, tokens.border),
            ) {
                Column(Modifier.padding(12.dp)) {
                    TextButton(onClick = { diagnostics = !diagnostics }, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                        Text(stringResource(if (diagnostics) R.string.hide_device_diagnostics else R.string.device_diagnostics))
                    }
                    if (diagnostics) DeviceDiagnostics()
                }
            }
        }
    }
}

@Composable
internal fun DeviceDiagnostics() {
    val context = LocalContext.current
    val isDeviceOwner = DeviceControlManager.isDeviceOwner(context)
    val notificationsEnabled = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    val supportsAndroidLock = Build.VERSION.SDK_INT >= 34 &&
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_DEVICE_LOCK)
    val permissionGranted = supportsAndroidLock && context.checkSelfPermission(
        "android.permission.MANAGE_DEVICE_LOCK_STATE"
    ) == PackageManager.PERMISSION_GRANTED
    var tone by remember { mutableStateOf<ToneGenerator?>(null) }
    var toneFailed by remember { mutableStateOf(false) }
    var lockStatus by remember { mutableStateOf<String?>(null) }
    var locationGranted by remember { mutableStateOf(DeviceLocationHelper.hasPermission(context)) }
    val locationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        locationGranted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            result[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        lockStatus = if (locationGranted) {
            "Location permission enabled for live device recovery."
        } else {
            "Location permission denied. Live location requests will report unavailable."
        }
    }
    val isRinging by DeviceRingManager.isRinging.collectAsStateWithLifecycle()
    val hostActivity = context as? Activity
    DisposableEffect(tone) {
        val current = tone
        onDispose { current?.release() }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.detected_model, Build.MANUFACTURER, Build.MODEL))
        Text(stringResource(R.string.detected_android, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.VERSION.SECURITY_PATCH))
        Text(stringResource(if (isDeviceOwner) R.string.dpc_mode_owner else R.string.dpc_mode_standard))
        if (!isDeviceOwner) {
            Text(
                "To enable real hardware lock/unlock on a spare wiped phone, run:\nadb shell dpm set-device-owner in.emiguard.portal/.EmiguardDeviceAdminReceiver",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(stringResource(if (notificationsEnabled) R.string.permission_notifications_on else R.string.permission_notifications_off))
        Text(
            if (locationGranted) "Live recovery location: Enabled"
            else "Live recovery location: Not enabled",
            style = MaterialTheme.typography.bodySmall,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = {
                runCatching {
                    val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    context.startActivity(intent)
                }
            }) { Text(stringResource(R.string.permission_open_settings)) }
            OutlinedButton(onClick = {
                runCatching {
                    context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                }
            }) { Text(stringResource(R.string.permission_battery_settings)) }
        }
        if (!locationGranted) {
            OutlinedButton(onClick = {
                locationLauncher.launch(
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                    )
                )
            }) { Text("Allow location for device recovery") }
        }
        Text(stringResource(
            when {
                !supportsAndroidLock -> R.string.device_lock_unavailable
                !permissionGranted -> R.string.device_lock_permission_missing
                else -> R.string.device_lock_enrollment_unknown
            }
        ))
        Text(stringResource(R.string.device_diagnostics_privacy))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                if (isRinging) {
                    DeviceRingManager.stop(context)
                } else {
                    val ok = DeviceRingManager.start(context, "EMIGuard loud ring test")
                    toneFailed = !ok
                }
            }) { Text(if (isRinging) "Stop ringing" else "Ring phone (alarm)") }
            OutlinedButton(onClick = {
                if (tone == null) {
                    tone = runCatching { ToneGenerator(AudioManager.STREAM_RING, 65) }.getOrNull()
                }
                toneFailed = tone?.startTone(ToneGenerator.TONE_PROP_BEEP2, 600) != true
            }) { Text(stringResource(R.string.local_ring_test)) }
        }
        if (toneFailed) Text(stringResource(R.string.ring_test_unavailable), color = MaterialTheme.colorScheme.error)
        HorizontalDivider()
        Text("Local lock / unlock check", style = MaterialTheme.typography.titleSmall)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                enabled = isDeviceOwner,
                onClick = {
                    val res = DeviceControlManager.applyPlanVerified(
                        context,
                        hostActivity,
                        PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.PARTIAL,
                            lockTaskEnabled = false,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                            simulatedOnly = false,
                        ),
                    )
                    lockStatus = "${res.verifiedState}${if (res.detail.isNotBlank()) ": ${res.detail}" else ""}"
                },
            ) { Text("Partial lock") }
            OutlinedButton(
                enabled = isDeviceOwner,
                onClick = {
                    val res = DeviceControlManager.applyPlanVerified(
                        context,
                        hostActivity,
                        PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.FULL,
                            lockTaskEnabled = true,
                            disallowFactoryReset = true,
                            disallowSafeBoot = true,
                            disallowAppsControl = true,
                            clearDeviceOwner = false,
                            simulatedOnly = false,
                        ),
                    )
                    lockStatus = "${res.verifiedState}${if (res.detail.isNotBlank()) ": ${res.detail}" else ""}"
                },
            ) { Text("Full lock") }
            Button(
                enabled = isDeviceOwner,
                onClick = {
                    val res = DeviceControlManager.applyPlanVerified(
                        context,
                        hostActivity,
                        PolicyEnforcementPlan(
                            effectiveTier = PolicyTier.UNRESTRICTED,
                            lockTaskEnabled = false,
                            disallowFactoryReset = false,
                            disallowSafeBoot = false,
                            disallowAppsControl = false,
                            clearDeviceOwner = false,
                            simulatedOnly = false,
                        ),
                    )
                    lockStatus = "${res.verifiedState}${if (res.detail.isNotBlank()) ": ${res.detail}" else ""}"
                },
            ) { Text("Unlock") }
        }
        lockStatus?.let {
            Text(it, style = MaterialTheme.typography.bodySmall)
        }
        OutlinedButton(onClick = {
            val scheduled = DeviceSyncJobService.wake(context)
            lockStatus = if (scheduled) "Sync triggered — checking server for Ring / Lock / Unlock / Location commands…" else "Enroll this device first to sync remote commands."
        }) { Text("Check remote commands now") }
    }
}
