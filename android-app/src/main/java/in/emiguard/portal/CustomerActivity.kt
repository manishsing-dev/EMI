package `in`.emiguard.portal

import android.os.Bundle
import android.os.Build
import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

internal data class PortalState(
    val signedIn: Boolean = false,
    val busy: Boolean = false,
    val agreements: JSONArray = JSONArray(),
    val error: Int? = null,
    val lastSync: Long? = null,
)

internal class CustomerViewModel : ViewModel() {
    private val repository = PortalRepository()
    private val mutable = MutableStateFlow(PortalState())
    val state = mutable.asStateFlow()

    fun signIn(email: String, password: String) = launch(R.string.login_failed) {
        repository.signIn(email.trim(), password)
        mutable.value = mutable.value.copy(signedIn = true)
        sync()
    }

    fun refresh() = launch(R.string.sync_failed) { sync() }
    fun signOut() = launch(R.string.sync_failed) {
        mutable.value = PortalState(busy = true)
        repository.signOut()
    }

    private suspend fun sync() {
        val records = repository.statements()
        mutable.value = mutable.value.copy(agreements = records, error = null, lastSync = System.currentTimeMillis())
    }

    private fun launch(fallback: Int, action: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.value = mutable.value.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                action()
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: SessionExpired) {
                mutable.value = PortalState(error = R.string.login_failed)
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
        setContent { MaterialTheme { Portal(model) } }
    }
}

@Composable
private fun Portal(model: CustomerViewModel) {
    val state by model.state.collectAsStateWithLifecycle()
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var diagnostics by remember { mutableStateOf(false) }
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Text(stringResource(R.string.app_name), style = MaterialTheme.typography.headlineMedium) }
        item {
            TextButton(onClick = { diagnostics = !diagnostics }) {
                Text(stringResource(R.string.device_diagnostics))
            }
            if (diagnostics) DeviceDiagnostics()
        }
        if (state.busy) item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        state.error?.let { error -> item { Text(stringResource(error), color = MaterialTheme.colorScheme.error) } }
        if (!state.signedIn) {
            item {
                Text(stringResource(R.string.account_help))
                OutlinedTextField(email, { email = it }, label = { Text(stringResource(R.string.email)) }, singleLine = true)
                OutlinedTextField(password, { password = it }, label = { Text(stringResource(R.string.password)) },
                    visualTransformation = PasswordVisualTransformation(), singleLine = true)
                Button(enabled = !state.busy && email.isNotBlank() && password.isNotEmpty(),
                    onClick = { model.signIn(email, password); password = "" }) {
                    Text(stringResource(R.string.sign_in))
                }
            }
        } else {
            state.lastSync?.let { timestamp ->
                item { Text(stringResource(R.string.last_sync, java.text.DateFormat.getDateTimeInstance().format(java.util.Date(timestamp)))) }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(enabled = !state.busy, onClick = model::refresh) { Text(stringResource(R.string.refresh)) }
                    OutlinedButton(enabled = !state.busy, onClick = model::signOut) { Text(stringResource(R.string.sign_out)) }
                }
            }
            if (state.agreements.length() == 0 && !state.busy && state.error == null) {
                item { Text(stringResource(R.string.no_agreements)) }
            }
            items(state.agreements.length()) { index -> Agreement(state.agreements.getJSONObject(index)) }
        }
    }
}

@Composable
private fun DeviceDiagnostics() {
    val context = LocalContext.current
    val supportsAndroidLock = Build.VERSION.SDK_INT >= 34 &&
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_DEVICE_LOCK)
    val permissionGranted = supportsAndroidLock && context.checkSelfPermission(
        "android.permission.MANAGE_DEVICE_LOCK_STATE"
    ) == PackageManager.PERMISSION_GRANTED
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(stringResource(R.string.detected_model, Build.MANUFACTURER, Build.MODEL))
        Text(stringResource(R.string.detected_android, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.VERSION.SECURITY_PATCH))
        Text(stringResource(
            when {
                !supportsAndroidLock -> R.string.device_lock_unavailable
                !permissionGranted -> R.string.device_lock_permission_missing
                else -> R.string.device_lock_enrollment_unknown
            }
        ))
        Text(stringResource(R.string.device_diagnostics_privacy))
    }
}

private fun currency(paise: Long): String = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
    .format(paise.toBigDecimal().movePointLeft(2))

@Composable
private fun Agreement(record: JSONObject) {
    val schedule = record.getJSONArray("schedule")
    val entries = record.getJSONArray("entries")
    val total = (0 until schedule.length()).sumOf { schedule.getJSONObject(it).getLong("amount") }
    val paid = (0 until entries.length()).sumOf { entries.getJSONObject(it).getLong("amount") }
    var remainingCredit = paid
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(record.getString("device"), style = MaterialTheme.typography.titleLarge)
            Text(stringResource(R.string.agreement_number, record.getString("id")))
            Text(record.getString("shop") + " · " + record.getString("customer"))
            Text(stringResource(R.string.outstanding, currency(total - paid)), style = MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.repayment_summary, currency(paid), currency(total)))
            Text(stringResource(R.string.statement_date, record.getString("as_of")))
            if (record.getBoolean("on_hold")) Text(stringResource(R.string.on_hold))
            Text(stringResource(R.string.installments), style = MaterialTheme.typography.titleMedium)
            for (index in 0 until schedule.length()) {
                val installment = schedule.getJSONObject(index)
                val amount = installment.getLong("amount")
                val applied = remainingCredit.coerceIn(0, amount)
                remainingCredit -= applied
                Text(stringResource(R.string.installment_line, installment.getString("day"), currency(amount - applied)))
            }
            Text(stringResource(R.string.payments), style = MaterialTheme.typography.titleMedium)
            if (entries.length() == 0) Text(stringResource(R.string.no_payments))
            for (index in 0 until entries.length()) {
                val entry = entries.getJSONObject(index)
                Text(stringResource(R.string.payment_line, entry.getString("day"), entry.getString("reference"), currency(entry.getLong("amount"))))
            }
        }
    }
}
