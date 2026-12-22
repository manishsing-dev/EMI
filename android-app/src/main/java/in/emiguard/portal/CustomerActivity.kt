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
import androidx.compose.foundation.Image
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
import androidx.compose.ui.res.painterResource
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
import androidx.lifecycle.AndroidViewModel

internal data class PortalState(
    val signedIn: Boolean = false,
    val busy: Boolean = false,
    val agreements: JSONArray = JSONArray(),
    val policies: Map<String, JSONObject> = emptyMap(),
    val deviceOwner: Boolean = false,
    val error: Int? = null,
    val lastSync: Long? = null,
    val notice: Int? = null,
)

internal class CustomerViewModel(app: Application) : AndroidViewModel(app) {
    private val repository = PortalRepository(
        sessionStore = EncryptedPortalSessionStore(SecureDpcStore.from(app)),
    )
    private val mutable = MutableStateFlow(
        PortalState(deviceOwner = DeviceControlManager.isDeviceOwner(app))
    )
    val state = mutable.asStateFlow()

    init {
        if (repository.restoreSession()) {
            mutable.value = mutable.value.copy(signedIn = true)
            refresh()
        }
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
    fun applyActivePolicy(activity: Activity) {
        val current = mutable.value
        val context = getApplication<Application>()
        if (!DeviceControlManager.isDeviceOwner(context)) return
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val boundLoanId = prefs.getString("loan_id", null)
        // Strict loan binding: never apply another device's policy on multi-loan accounts.
        val active = if (!boundLoanId.isNullOrBlank()) current.policies[boundLoanId] else return
        if (active == null) return
        val lastVerified = prefs.getLong("last_verified_lock_at", 0L)
        val expired = DevicePolicyEngine.isLockLeaseExpired(lastVerified, System.currentTimeMillis())
        val plan = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = DevicePolicyEngine.parseTier(active.optString("policy_tier")),
            isDeviceOwner = true,
            onHold = active.optBoolean("on_hold"),
            balancePaise = active.optLong("balance"),
            dpd = active.optInt("dpd"),
            lockLeaseExpired = expired,
            realRestrictionsEnabled = BuildConfig.ENABLE_REAL_RESTRICTIONS,
        )
        DeviceControlManager.applyPlan(context, activity, plan)
    }

    fun tryEmergencyUnlock(activity: Activity?, code: String): Boolean {
        val context = getApplication<Application>()
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val token = SecureDpcStore.from(context).readEnrollmentToken()
        val loanId = prefs.getString("loan_id", null)
        if (!DevicePolicyEngine.verifyEmergencyUnlockCode(token, loanId, code)) {
            mutable.value = mutable.value.copy(error = R.string.emergency_unlock_invalid)
            return false
        }
        val ok = DeviceControlManager.forceEmergencyUnlock(context, activity)
        if (ok) {
            prefs.edit().remove("last_verified_lock_at").apply()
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
        repository.signOut()
    }

    private suspend fun sync() {
        val context = getApplication<Application>()
        val isOwner = DeviceControlManager.isDeviceOwner(context)
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Application.MODE_PRIVATE)
        val boundLoanId = prefs.getString("loan_id", null)
        val records = repository.statements()
        val policyMap = mutableMapOf<String, JSONObject>()
        runCatching { repository.devicePolicies() }.getOrNull()?.let { rows ->
            for (index in 0 until rows.length()) {
                val policy = rows.getJSONObject(index)
                val id = policy.getString("agreement_id")
                policyMap[id] = policy
                // Only apply Device Owner enforcement for the exact loan bound during QR provisioning.
                val matchesBoundDevice = !boundLoanId.isNullOrBlank() && id == boundLoanId
                val plan = DevicePolicyEngine.buildEnforcementPlan(
                    requestedTier = DevicePolicyEngine.parseTier(policy.optString("policy_tier")),
                    isDeviceOwner = isOwner && matchesBoundDevice,
                    onHold = policy.optBoolean("on_hold"),
                    balancePaise = policy.optLong("balance"),
                    dpd = policy.optInt("dpd"),
                    realRestrictionsEnabled = BuildConfig.ENABLE_REAL_RESTRICTIONS,
                )
                val applied = if (matchesBoundDevice) {
                    DeviceControlManager.applyPlanVerified(context, null, plan).ok
                } else {
                    false
                }
                if (applied && !plan.simulatedOnly && (plan.effectiveTier == PolicyTier.PARTIAL || plan.effectiveTier == PolicyTier.FULL)) {
                    prefs.edit().putLong("last_verified_lock_at", System.currentTimeMillis()).apply()
                } else if (applied && !plan.simulatedOnly) {
                    prefs.edit().remove("last_verified_lock_at").apply()
                }
                val mode = DeviceControlManager.enrollmentMode(context, plan.effectiveTier)
                val pendingId = policy.optJSONObject("pending_command")?.optString("id")?.takeIf { it.isNotBlank() }
                val completedCommand = if (applied && pendingId != null) pendingId else null
                runCatching {
                    repository.reportDeviceStatus(id, mode, plan.effectiveTier.wire, completedCommand)
                }
                val battery = DeviceSyncJobService.batteryPercent(context)
                val network = DeviceSyncJobService.networkType(context)
                val stateLabel = policy.optString("compliance_state").ifBlank { plan.effectiveTier.wire }
                runCatching {
                    repository.sendHeartbeat(id, stateLabel, battery, network)
                }
                runCatching {
                    val commands = repository.pollCommands(id)
                    for (ci in 0 until commands.length()) {
                        val cmd = commands.getJSONObject(ci)
                        val cmdId = cmd.getString("id")
                        if (applied && (cmd.getString("command_type") == "UNLOCK" || cmd.getString("command_type") == "RELEASE_DEVICE" || cmd.getString("command_type") == "PARTIAL_RESTRICT" || cmd.getString("command_type") == "FULL_RESTRICT")) {
                            repository.ackCommand(id, cmdId, "ACKED")
                        }
                    }
                }
            }
        }
        mutable.value = mutable.value.copy(
            agreements = records,
            policies = policyMap,
            deviceOwner = DeviceControlManager.isDeviceOwner(context),
            error = null,
            lastSync = System.currentTimeMillis(),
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
    LaunchedEffect(state.policies, state.deviceOwner) {
        val host = context as? Activity
        if (host != null && state.deviceOwner && state.policies.isNotEmpty()) {
            model.applyActivePolicy(host)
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
    LaunchedEffect(state.notice) {
        if (state.notice == R.string.check_customer_email) creatingAccount = false
    }
    if (setup) {
        RetailSetup(onExit = { setup = false })
        return
    }
    if (state.signedIn && !recovering) {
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
            onSignOut = model::signOut,
            onRaiseDispute = model::raiseDispute,
            onDownload = { id, reference ->
                requestedDocument = id to reference
                val kind = if (reference == null) "agreement" else "receipt"
                saveDocument.launch("emiguard-$kind-${id.take(8)}.json")
            },
            onEmergencyUnlock = { activity, code -> model.tryEmergencyUnlock(activity, code) },
        )
        return
    }
    val tokens = emiTokens(themeMode)
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Surface(shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp), color = tokens.brandSoft) {
                    Image(painterResource(R.drawable.ic_emiguard), contentDescription = "EMIGuard logo", modifier = Modifier.padding(8.dp).size(36.dp))
                }
                Column {
                    Text(stringResource(R.string.app_name), style = MaterialTheme.typography.headlineSmall)
                    Text("EMI & Smartphone Financing", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        if (state.busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        state.error?.let { error -> item { Text(stringResource(error), color = tokens.danger) } }
        state.notice?.let { notice -> item { Text(stringResource(notice), color = tokens.success) } }
        if (recovering) {
            item { PasswordRecovery(email) { recovering = false } }
        } else {
            item {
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
    DisposableEffect(tone) {
        val current = tone
        onDispose { current?.release() }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(stringResource(R.string.detected_model, Build.MANUFACTURER, Build.MODEL))
        Text(stringResource(R.string.detected_android, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.VERSION.SECURITY_PATCH))
        Text(stringResource(if (isDeviceOwner) R.string.dpc_mode_owner else R.string.dpc_mode_standard))
        Text(stringResource(if (notificationsEnabled) R.string.permission_notifications_on else R.string.permission_notifications_off))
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
        Text(stringResource(
            when {
                !supportsAndroidLock -> R.string.device_lock_unavailable
                !permissionGranted -> R.string.device_lock_permission_missing
                else -> R.string.device_lock_enrollment_unknown
            }
        ))
        Text(stringResource(R.string.device_diagnostics_privacy))
        OutlinedButton(onClick = {
            if (tone == null) {
                tone = runCatching { ToneGenerator(AudioManager.STREAM_RING, 65) }.getOrNull()
            }
            toneFailed = tone?.startTone(ToneGenerator.TONE_PROP_BEEP2, 600) != true
        }) { Text(stringResource(R.string.local_ring_test)) }
        if (toneFailed) Text(stringResource(R.string.ring_test_unavailable), color = MaterialTheme.colorScheme.error)
    }
}
