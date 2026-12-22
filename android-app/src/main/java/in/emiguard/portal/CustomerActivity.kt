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
    private val repository = PortalRepository()
    private val mutable = MutableStateFlow(
        PortalState(deviceOwner = DeviceControlManager.isDeviceOwner(app))
    )
    val state = mutable.asStateFlow()

    fun signIn(email: String, password: String) = launch(R.string.login_failed) {
        repository.signIn(email.trim(), password)
        try { repository.claimAccess() }
        catch (failure: PortalRequestFailed) { if (failure.status != 404) throw failure }
        mutable.value = mutable.value.copy(signedIn = true)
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
        setContent {
            val colors = if (isSystemInDarkTheme()) {
                darkColorScheme(primary = Color(0xFFFFB68B), onPrimary = Color(0xFF532200))
            } else {
                lightColorScheme(
                    primary = Color(0xFFA63D05),
                    primaryContainer = Color(0xFFFFDBC7),
                    onPrimaryContainer = Color(0xFF361200),
                    background = Color(0xFFF6F7FA),
                    surface = Color.White,
                )
            }
            MaterialTheme(colorScheme = colors) {
                Surface(color = MaterialTheme.colorScheme.background) { Portal(model) }
            }
        }
    }
}

@Composable
private fun Portal(model: CustomerViewModel) {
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
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Image(painterResource(R.drawable.ic_emiguard), contentDescription = null, modifier = Modifier.size(44.dp))
                Text(stringResource(R.string.app_name), style = MaterialTheme.typography.headlineSmall)
            }
        }
        if (state.busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        state.error?.let { error -> item { Text(stringResource(error), color = MaterialTheme.colorScheme.error) } }
        state.notice?.let { notice -> item { Text(stringResource(notice)) } }
        if (recovering) {
            item { PasswordRecovery(email) { recovering = false } }
        } else if (!state.signedIn) {
            item {
                OutlinedCard(Modifier.fillMaxWidth(), colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(if (creatingAccount) R.string.create_customer_account else R.string.customer_sign_in),
                            style = MaterialTheme.typography.titleLarge)
                        Text(stringResource(if (creatingAccount) R.string.signup_help else R.string.account_help))
                        OutlinedTextField(email, { email = it; formError = null }, Modifier.fillMaxWidth(),
                            label = { Text(stringResource(R.string.email)) }, singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                        OutlinedTextField(password, { password = it; formError = null }, Modifier.fillMaxWidth(),
                            label = { Text(stringResource(R.string.password)) },
                            supportingText = if (creatingAccount) {{ Text(stringResource(R.string.signup_password_length)) }} else null,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                            visualTransformation = PasswordVisualTransformation(), singleLine = true)
                        if (creatingAccount) {
                            OutlinedTextField(repeatPassword, { repeatPassword = it; formError = null }, Modifier.fillMaxWidth(),
                                label = { Text(stringResource(R.string.signup_confirm_password)) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                                visualTransformation = PasswordVisualTransformation(), singleLine = true)
                        }
                        formError?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
                        Button(enabled = !state.busy, modifier = Modifier.fillMaxWidth(), onClick = {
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
                        }) { Text(stringResource(if (creatingAccount) R.string.signup_verify_email else R.string.sign_in)) }
                        OutlinedButton(enabled = !state.busy, modifier = Modifier.fillMaxWidth(), onClick = {
                            creatingAccount = !creatingAccount
                            password = ""; repeatPassword = ""; formError = null
                        }) { Text(stringResource(if (creatingAccount) R.string.signup_back else R.string.create_customer_account)) }
                        if (!creatingAccount) {
                            TextButton(enabled = !state.busy, onClick = {
                                password = ""
                                recovering = true
                            }) { Text(stringResource(R.string.forgot_password)) }
                            HorizontalDivider()
                            OutlinedButton(modifier = Modifier.fillMaxWidth(), enabled = !state.busy, onClick = { email = ""; password = ""; setup = true }) {
                                Text(stringResource(R.string.retail_setup))
                            }
                        }
                    }
                }
            }
        } else {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.customer_agreements), style = MaterialTheme.typography.headlineSmall)
                    state.lastSync?.let { timestamp ->
                        Text(
                            stringResource(R.string.last_sync, java.text.DateFormat.getDateTimeInstance().format(java.util.Date(timestamp))),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = !state.busy, onClick = model::refresh) { Text(stringResource(R.string.refresh)) }
                        OutlinedButton(enabled = !state.busy, onClick = model::signOut) { Text(stringResource(R.string.sign_out)) }
                    }
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notificationsGranted) {
                item {
                    OutlinedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(stringResource(R.string.permission_notifications_title), style = MaterialTheme.typography.titleSmall)
                            Text(stringResource(R.string.permission_notifications_help), style = MaterialTheme.typography.bodySmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = {
                                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                }) { Text(stringResource(R.string.permission_allow_notifications)) }
                                OutlinedButton(onClick = {
                                    runCatching {
                                        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                                        context.startActivity(intent)
                                    }
                                }) { Text(stringResource(R.string.permission_open_settings)) }
                            }
                        }
                    }
                }
            }
            if (state.agreements.length() == 0 && !state.busy && state.error == null) {
                item { Text(stringResource(R.string.no_agreements)) }
            }
            items(state.agreements.length(), key = { state.agreements.getJSONObject(it).getString("id") }) { index ->
                val agreement = state.agreements.getJSONObject(index)
                val policy = state.policies[agreement.getString("id")]
                Agreement(
                    record = agreement,
                    policy = policy,
                    isDeviceOwner = state.deviceOwner,
                    downloadEnabled = !state.busy && requestedDocument == null,
                    onRaiseDispute = { reason -> model.raiseDispute(agreement.getString("id"), reason) },
                ) { reference ->
                    val id = agreement.getString("id")
                    requestedDocument = id to reference
                    val kind = if (reference == null) "agreement" else "receipt"
                    saveDocument.launch("emiguard-$kind-${id.take(8)}.json")
                }
            }
        }
        item {
            OutlinedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    TextButton(onClick = { diagnostics = !diagnostics }) {
                        Text(stringResource(if (diagnostics) R.string.hide_device_diagnostics else R.string.device_diagnostics))
                    }
                    var showEmergency by remember { mutableStateOf(false) }
    var emergencyCode by remember { mutableStateOf("") }
    if (diagnostics) DeviceDiagnostics()
                    if (state.deviceOwner) {
                        TextButton(onClick = { showEmergency = !showEmergency }) {
                            Text(stringResource(R.string.emergency_unlock_toggle))
                        }
                        if (showEmergency) {
                            OutlinedTextField(
                                emergencyCode,
                                { emergencyCode = it.take(16) },
                                Modifier.fillMaxWidth(),
                                label = { Text(stringResource(R.string.emergency_unlock_code)) },
                                singleLine = true,
                            )
                            Button(
                                modifier = Modifier.fillMaxWidth(),
                                enabled = emergencyCode.trim().length == 8,
                                onClick = {
                                    if (model.tryEmergencyUnlock(context as? Activity, emergencyCode)) {
                                        emergencyCode = ""
                                        showEmergency = false
                                    }
                                },
                            ) { Text(stringResource(R.string.emergency_unlock_submit)) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DeviceDiagnostics() {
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

private fun currency(paise: Long): String = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
    .format(paise.toBigDecimal().movePointLeft(2))

@Composable
private fun Agreement(
    record: JSONObject,
    policy: JSONObject?,
    isDeviceOwner: Boolean,
    downloadEnabled: Boolean,
    onRaiseDispute: (String) -> Unit,
    download: (String?) -> Unit,
) {
    val context = LocalContext.current
    val schedule = record.getJSONArray("schedule")
    val entries = record.getJSONArray("entries")
    val total = (0 until schedule.length()).sumOf { schedule.getJSONObject(it).getLong("amount") }
    val paid = (0 until entries.length()).sumOf { entries.getJSONObject(it).getLong("amount") }
    var remainingCredit = paid
    var showSchedule by rememberSaveable { mutableStateOf(false) }
    var showPayments by rememberSaveable { mutableStateOf(false) }
    var showDispute by rememberSaveable { mutableStateOf(false) }
    var disputeReason by remember { mutableStateOf("") }
    val progress = if (total > 0) (paid.toDouble() / total).coerceIn(0.0, 1.0).toFloat() else 0f
    val balancePaise = (total - paid).coerceAtLeast(0L)
    OutlinedCard(Modifier.fillMaxWidth(), colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(record.getString("device"), style = MaterialTheme.typography.titleLarge)
            Text(record.getString("shop") + " · " + record.getString("customer"))
            Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = MaterialTheme.shapes.medium) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.balance_label), style = MaterialTheme.typography.labelLarge)
                    Text(currency(balancePaise), style = MaterialTheme.typography.headlineMedium)
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
                    Text(stringResource(R.string.repayment_summary, currency(paid), currency(total)))
                    if (record.getBoolean("on_hold")) Text(stringResource(R.string.on_hold))
                }
            }
            policy?.let { activePolicy ->
                val tier = DevicePolicyEngine.parseTier(activePolicy.optString("policy_tier"))
                val tierText = when (tier) {
                    PolicyTier.UNRESTRICTED -> R.string.dpc_tier_unrestricted
                    PolicyTier.PARTIAL -> R.string.dpc_tier_partial
                    PolicyTier.FULL -> R.string.dpc_tier_full
                    PolicyTier.RELEASED -> R.string.dpc_tier_released
                }
                val complianceState = activePolicy.optString("compliance_state").ifBlank { tier.wire }
                val pending = activePolicy.optJSONObject("pending_command")
                val slaDue = pending?.optString("sla_due_at")?.takeIf { it.isNotBlank() && it != "null" }
                val upiVpa = activePolicy.optString("upi_vpa").trim()
                val gro = activePolicy.optJSONObject("gro")
                val groName = gro?.optString("name")?.trim().orEmpty()
                val groEmail = gro?.optString("email")?.trim().orEmpty()
                val groPhone = gro?.optString("phone")?.trim().orEmpty()
                Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = MaterialTheme.shapes.medium) {
                    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(stringResource(R.string.dpc_status_title), style = MaterialTheme.typography.labelLarge)
                        Text(stringResource(tierText))
                        Text(stringResource(R.string.dpc_state_code, complianceState), style = MaterialTheme.typography.bodySmall)
                        Text(stringResource(if (isDeviceOwner) R.string.dpc_mode_owner else R.string.dpc_mode_standard), style = MaterialTheme.typography.bodySmall)
                        Text(stringResource(R.string.dpc_dpd_label, activePolicy.optInt("dpd")), style = MaterialTheme.typography.bodySmall)
                        if (slaDue != null) {
                            Text(stringResource(R.string.dpc_unlock_sla), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                        }
                        val notices = activePolicy.optJSONArray("recent_notices")
                        if (notices != null && notices.length() > 0) {
                            Text(stringResource(R.string.active_notices_title), style = MaterialTheme.typography.labelMedium)
                            for (ni in 0 until notices.length()) {
                                val n = notices.getJSONObject(ni)
                                val sentDate = n.optString("sent_at").take(10)
                                Text(
                                    "• ${n.optString("notice_type").replace('_', ' ')} ($sentDate)",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                        Text(stringResource(R.string.dpc_privacy_notice), style = MaterialTheme.typography.bodySmall)
                        if (upiVpa.isNotEmpty() && balancePaise > 0L) {
                            Button(modifier = Modifier.fillMaxWidth(), onClick = {
                                val amountInr = balancePaise.toBigDecimal().movePointLeft(2).toPlainString()
                                val note = "EMI-${record.getString("id").take(8)}"
                                val uri = Uri.parse("upi://pay")
                                    .buildUpon()
                                    .appendQueryParameter("pa", upiVpa)
                                    .appendQueryParameter("pn", record.getString("shop"))
                                    .appendQueryParameter("am", amountInr)
                                    .appendQueryParameter("cu", "INR")
                                    .appendQueryParameter("tn", note)
                                    .build()
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                            }) { Text(stringResource(R.string.pay_now_upi)) }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("112", "100", "108").forEach { number ->
                                OutlinedButton(onClick = {
                                    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$number")))
                                }) { Text(number) }
                            }
                        }
                        if (groName.isNotEmpty() || groEmail.isNotEmpty() || groPhone.isNotEmpty()) {
                            HorizontalDivider()
                            Text(stringResource(R.string.gro_contact_title), style = MaterialTheme.typography.labelLarge)
                            if (groName.isNotEmpty()) Text(groName, style = MaterialTheme.typography.bodySmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (groPhone.isNotEmpty()) {
                                    TextButton(onClick = {
                                        runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$groPhone"))) }
                                    }) { Text(groPhone) }
                                }
                                if (groEmail.isNotEmpty()) {
                                    TextButton(onClick = {
                                        runCatching { context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$groEmail"))) }
                                    }) { Text(groEmail) }
                                }
                            }
                        }
                    }
                }
            }
            OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = { showDispute = !showDispute }) {
                Text(stringResource(if (showDispute) R.string.hide_dispute else R.string.raise_dispute))
            }
            if (showDispute) {
                OutlinedTextField(
                    disputeReason,
                    { disputeReason = it.take(2000) },
                    Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.dispute_reason)) },
                )
                Button(
                    enabled = downloadEnabled && disputeReason.trim().length >= 5,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        onRaiseDispute(disputeReason)
                        disputeReason = ""
                        showDispute = false
                    },
                ) { Text(stringResource(R.string.submit_dispute)) }
            }
            Text(stringResource(R.string.agreement_number, record.getString("id")), style = MaterialTheme.typography.bodySmall)
            Text(stringResource(R.string.statement_date, record.getString("as_of")), style = MaterialTheme.typography.bodySmall)
            OutlinedButton(modifier = Modifier.fillMaxWidth(), enabled = downloadEnabled, onClick = { download(null) }) {
                Text(stringResource(R.string.download_agreement))
            }
            SectionToggle(R.string.installments, showSchedule) { showSchedule = !showSchedule }
            if (showSchedule) for (index in 0 until schedule.length()) {
                val installment = schedule.getJSONObject(index)
                val amount = installment.getLong("amount")
                val applied = remainingCredit.coerceIn(0, amount)
                remainingCredit -= applied
                Text(stringResource(R.string.installment_line, installment.getString("day"), currency(amount - applied)))
            }
            SectionToggle(R.string.payments, showPayments) { showPayments = !showPayments }
            if (showPayments && entries.length() == 0) Text(stringResource(R.string.no_payments))
            if (showPayments) for (index in 0 until entries.length()) {
                val entry = entries.getJSONObject(index)
                Text(stringResource(R.string.payment_line, entry.getString("day"), entry.getString("reference"), currency(entry.getLong("amount"))))
                TextButton(enabled = downloadEnabled, onClick = { download(entry.getString("reference")) }) {
                    Text(stringResource(R.string.download_receipt))
                }
            }
        }
    }
}

@Composable
private fun SectionToggle(title: Int, expanded: Boolean, onClick: () -> Unit) {
    OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = onClick) {
        Text(stringResource(if (expanded) R.string.hide_section else R.string.show_section, stringResource(title)))
    }
}
