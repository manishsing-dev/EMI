package `in`.emiguard.portal

import android.os.Build
import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.ui.EmiPrimaryButton
import `in`.emiguard.portal.ui.EmiRadius
import `in`.emiguard.portal.ui.EmiTextField
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

@Composable
internal fun RetailSetup(onExit: () -> Unit) {
    val repo = remember { PortalRepository() }
    val scope = rememberCoroutineScope()
    var step by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var recovering by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var shops by remember { mutableStateOf(JSONArray()) }
    var shop by remember { mutableStateOf<JSONObject?>(null) }
    var branch by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var serial by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    var reference by remember { mutableStateOf("") }
    val requestId = remember { UUID.randomUUID().toString() }
    val model = "${Build.BRAND} ${Build.MODEL}".take(120)

    fun run(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try { action() }
            catch (cancel: CancellationException) { throw cancel }
            catch (failure: PortalRequestFailed) {
                error = when (failure.status) {
                    403 -> R.string.retail_access_denied
                    409 -> R.string.retail_duplicate
                    404 -> R.string.retail_backend_missing
                    else -> R.string.retail_failure
                }
            }
            catch (_: Exception) { error = R.string.retail_failure }
            finally { busy = false }
        }
    }

    val totalSteps = 6
    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(EmiRadius.xl),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.retail_setup), style = MaterialTheme.typography.titleLarge)
                            Text(
                                "Step ${step + 1} of $totalSteps",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (!recovering) {
                            TextButton(enabled = !busy, onClick = { run { repo.signOut(); onExit() } }) {
                                Text(stringResource(R.string.retail_exit))
                            }
                        }
                    }
                    LinearProgressIndicator(
                        progress = { (step + 1).toFloat() / totalSteps },
                        modifier = Modifier.fillMaxWidth().height(5.dp),
                        color = MaterialTheme.colorScheme.secondary,
                        trackColor = MaterialTheme.colorScheme.surfaceVariant,
                    )
                }
            }
        }
        if (busy) item {
            LinearProgressIndicator(Modifier.fillMaxWidth().widthIn(max = 460.dp))
        }
        error?.let { id ->
            item {
                Surface(
                    shape = RoundedCornerShape(EmiRadius.md),
                    color = MaterialTheme.colorScheme.errorContainer,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
                ) {
                    Text(
                        stringResource(id),
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(14.dp),
                    )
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
            Surface(
                shape = RoundedCornerShape(EmiRadius.xl),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    when (step) {
                        0 -> {
                            Text("Retailer sign-in", style = MaterialTheme.typography.titleMedium)
                            EmiTextField(
                                value = email,
                                onValueChange = { email = it },
                                label = stringResource(R.string.email),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            )
                            EmiTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = stringResource(R.string.password),
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                            )
                            EmiPrimaryButton(
                                label = stringResource(R.string.sign_in),
                                enabled = email.isNotBlank() && password.isNotEmpty(),
                                busy = busy,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                val input = password
                                password = ""
                                run { repo.signIn(email.trim(), input); step = 1 }
                            }
                            TextButton(
                                enabled = !busy,
                                onClick = { password = ""; recovering = true },
                                modifier = Modifier.align(Alignment.CenterHorizontally),
                            ) { Text(stringResource(R.string.forgot_password)) }
                        }
                        1 -> {
                            Text("Verify 2FA code", style = MaterialTheme.typography.titleMedium)
                            Text(
                                stringResource(R.string.retail_mfa_help),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            EmiTextField(
                                value = code,
                                onValueChange = { code = it.filter(Char::isDigit).take(6) },
                                label = stringResource(R.string.retail_code),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                            )
                            EmiPrimaryButton(
                                label = stringResource(R.string.retail_verify),
                                enabled = code.length == 6,
                                busy = busy,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                val input = code
                                code = ""
                                run {
                                    repo.verifyRetailer(input)
                                    shops = repo.retailShops()
                                    step = 2
                                }
                            }
                        }
                        2 -> {
                            Text(stringResource(R.string.retail_shop), style = MaterialTheme.typography.titleMedium)
                            if (shops.length() == 0) {
                                Text(
                                    stringResource(R.string.retail_access_denied),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                )
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (index in 0 until shops.length()) {
                                    val item = shops.getJSONObject(index)
                                    FilterChip(
                                        selected = shop == item,
                                        onClick = { shop = item; branch = "" },
                                        label = { Text(item.getJSONObject("shops").getString("name")) },
                                    )
                                }
                            }
                            shop?.getJSONObject("shops")?.getJSONArray("branches")?.let { branches ->
                                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                Text(stringResource(R.string.retail_branch), style = MaterialTheme.typography.titleSmall)
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    for (index in 0 until branches.length()) {
                                        val option = branches.getString(index)
                                        FilterChip(
                                            selected = branch == option,
                                            onClick = { branch = option },
                                            label = { Text(option) },
                                        )
                                    }
                                }
                            }
                            EmiPrimaryButton(
                                label = stringResource(R.string.retail_next),
                                enabled = branch.isNotEmpty(),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) { step = 3 }
                        }
                        3 -> {
                            Text("Device & customer details", style = MaterialTheme.typography.titleMedium)
                            EmiTextField(name, { name = it.take(120) }, stringResource(R.string.retail_name))
                            EmiTextField(
                                value = phone,
                                onValueChange = { phone = it.filter { ch -> ch in '0'..'9' }.take(10) },
                                label = stringResource(R.string.retail_phone),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            )
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(model, style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        stringResource(R.string.detected_android, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.VERSION.SECURITY_PATCH),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            EmiTextField(serial, { serial = it.take(50) }, stringResource(R.string.retail_serial))
                            Text(
                                stringResource(R.string.retail_consent_notice),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Checkbox(checked = consent, onCheckedChange = { consent = it })
                                Text(stringResource(R.string.retail_consent), style = MaterialTheme.typography.bodySmall)
                            }
                            EmiPrimaryButton(
                                label = stringResource(R.string.retail_review),
                                enabled = consent && name.isNotBlank() && phone.length == 10 &&
                                    Regex("[A-Za-z0-9-]{5,50}").matches(serial.trim()),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) { step = 4 }
                        }
                        4 -> {
                            Text(stringResource(R.string.retail_review), style = MaterialTheme.typography.titleMedium)
                            Surface(
                                shape = RoundedCornerShape(EmiRadius.md),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(name, style = MaterialTheme.typography.titleSmall)
                                    Text("Mobile · •••• ${phone.takeLast(4)}", style = MaterialTheme.typography.bodySmall)
                                    Text("Device · $model", style = MaterialTheme.typography.bodySmall)
                                    Text("Serial · •••• ${serial.takeLast(4)}", style = MaterialTheme.typography.bodySmall)
                                    Text(
                                        shop?.getJSONObject("shops")?.getString("name").orEmpty() + " · " + branch,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedButton(
                                    enabled = !busy,
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                    onClick = { step = 3 },
                                    modifier = Modifier.weight(1f).height(50.dp),
                                ) { Text(stringResource(R.string.retail_edit)) }
                                EmiPrimaryButton(
                                    label = stringResource(R.string.retail_submit),
                                    busy = busy,
                                    modifier = Modifier.weight(1.4f).height(50.dp),
                                ) {
                                    run {
                                        val data = JSONObject().put("p_shop", checkNotNull(shop).getString("shop"))
                                            .put("p_branch", branch).put("p_request", requestId).put("p_name", name)
                                            .put("p_phone", phone).put("p_serial", serial).put("p_model", model)
                                            .put("p_consent", consent).put("p_metadata", JSONObject()
                                                .put("manufacturer", Build.MANUFACTURER).put("brand", Build.BRAND)
                                                .put("android", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT)
                                                .put("patch", Build.VERSION.SECURITY_PATCH).put("app", BuildConfig.VERSION_NAME))
                                        reference = JSONObject(repo.rpc("enroll_device", data)).getString("reference")
                                        repo.signOut()
                                        name = ""; phone = ""; serial = ""; email = ""
                                        step = 5
                                    }
                                }
                            }
                        }
                        5 -> {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Text(stringResource(R.string.retail_registration_reference), style = MaterialTheme.typography.titleMedium)
                                Surface(
                                    shape = RoundedCornerShape(EmiRadius.md),
                                    color = MaterialTheme.colorScheme.surfaceVariant,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Box(Modifier.padding(12.dp), contentAlignment = Alignment.Center) {
                                        SelectionContainer { Text(reference, style = MaterialTheme.typography.titleSmall) }
                                    }
                                }
                                Text(
                                    stringResource(R.string.retail_pending),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                val qr = remember(reference) {
                                    val size = 264
                                    val matrix = QRCodeWriter().encode("EMIGUARD:REG:1:$reference", BarcodeFormat.QR_CODE, size, size)
                                    val pixels = IntArray(size * size) { index ->
                                        if (matrix[index % size, index / size]) Color.BLACK else Color.WHITE
                                    }
                                    Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888).asImageBitmap()
                                }
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = androidx.compose.ui.graphics.Color.White,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                ) {
                                    Image(
                                        qr,
                                        contentDescription = stringResource(R.string.retail_registration_qr),
                                        modifier = Modifier.padding(12.dp).size(216.dp),
                                    )
                                }
                                Text(
                                    stringResource(R.string.retail_registration_qr_help),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                EmiPrimaryButton(
                                    label = stringResource(R.string.retail_customer_mode),
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                    onClick = onExit,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
