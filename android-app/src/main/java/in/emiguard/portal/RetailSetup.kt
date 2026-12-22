package `in`.emiguard.portal

import android.os.Build
import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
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

    LazyColumn(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text(stringResource(R.string.retail_setup), style = MaterialTheme.typography.headlineMedium)
            if (!recovering) {
                TextButton(enabled = !busy, onClick = { run { repo.signOut(); onExit() } }) {
                    Text(stringResource(R.string.retail_exit))
                }
            }
        }
        if (busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        error?.let { id -> item { Text(stringResource(id), color = MaterialTheme.colorScheme.error) } }
        if (recovering) {
            item { PasswordRecovery(email) { recovering = false } }
        } else when (step) {
            0 -> item {
                OutlinedTextField(email, { email = it }, label = { Text(stringResource(R.string.email)) }, singleLine = true)
                OutlinedTextField(password, { password = it }, label = { Text(stringResource(R.string.password)) },
                    visualTransformation = PasswordVisualTransformation(), singleLine = true)
                Button(enabled = !busy && email.isNotBlank() && password.isNotEmpty(), onClick = {
                    val input = password
                    password = ""
                    run { repo.signIn(email.trim(), input); step = 1 }
                }) { Text(stringResource(R.string.sign_in)) }
                TextButton(enabled = !busy, onClick = {
                    password = ""
                    recovering = true
                }) { Text(stringResource(R.string.forgot_password)) }
            }
            1 -> item {
                Text(stringResource(R.string.retail_mfa_help))
                OutlinedTextField(code, { code = it.filter(Char::isDigit).take(6) },
                    label = { Text(stringResource(R.string.retail_code)) }, singleLine = true)
                Button(enabled = !busy && code.length == 6, onClick = {
                    val input = code
                    code = ""
                    run {
                        repo.verifyRetailer(input)
                        shops = repo.retailShops()
                        step = 2
                    }
                }) { Text(stringResource(R.string.retail_verify)) }
            }
            2 -> item {
                Text(stringResource(R.string.retail_shop))
                if (shops.length() == 0) Text(stringResource(R.string.retail_access_denied))
                for (index in 0 until shops.length()) {
                    val item = shops.getJSONObject(index)
                    FilterChip(selected = shop == item, onClick = { shop = item; branch = "" },
                        label = { Text(item.getJSONObject("shops").getString("name")) })
                }
                shop?.getJSONObject("shops")?.getJSONArray("branches")?.let { branches ->
                    Text(stringResource(R.string.retail_branch))
                    for (index in 0 until branches.length()) {
                        val option = branches.getString(index)
                        FilterChip(selected = branch == option, onClick = { branch = option }, label = { Text(option) })
                    }
                }
                Button(enabled = branch.isNotEmpty(), onClick = { step = 3 }) { Text(stringResource(R.string.retail_next)) }
            }
            3 -> item {
                OutlinedTextField(name, { name = it.take(120) }, label = { Text(stringResource(R.string.retail_name)) })
                OutlinedTextField(phone, { phone = it.filter { ch -> ch in '0'..'9' }.take(10) },
                    label = { Text(stringResource(R.string.retail_phone)) })
                Text(model)
                Text(stringResource(R.string.detected_android, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.VERSION.SECURITY_PATCH))
                OutlinedTextField(serial, { serial = it.take(50) }, label = { Text(stringResource(R.string.retail_serial)) })
                Text(stringResource(R.string.retail_consent_notice))
                Row {
                    Checkbox(checked = consent, onCheckedChange = { consent = it })
                    Text(stringResource(R.string.retail_consent))
                }
                Button(enabled = consent && name.isNotBlank() && phone.length == 10 &&
                    Regex("[A-Za-z0-9-]{5,50}").matches(serial.trim()), onClick = { step = 4 }) {
                    Text(stringResource(R.string.retail_review))
                }
            }
            4 -> item {
                Text(stringResource(R.string.retail_review), style = MaterialTheme.typography.titleLarge)
                Text(name)
                Text("•••• " + phone.takeLast(4))
                Text(model)
                Text("•••• " + serial.takeLast(4))
                Text(shop?.getJSONObject("shops")?.getString("name").orEmpty() + " · " + branch)
                TextButton(enabled = !busy, onClick = { step = 3 }) { Text(stringResource(R.string.retail_edit)) }
                Button(enabled = !busy, onClick = {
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
                }) { Text(stringResource(R.string.retail_submit)) }
            }
            5 -> item {
                Text(stringResource(R.string.retail_registration_reference))
                SelectionContainer { Text(reference) }
                Text(stringResource(R.string.retail_pending))
                val qr = remember(reference) {
                    val size = 264
                    val matrix = QRCodeWriter().encode("EMIGUARD:REG:1:$reference", BarcodeFormat.QR_CODE, size, size)
                    val pixels = IntArray(size * size) { index ->
                        if (matrix[index % size, index / size]) Color.BLACK else Color.WHITE
                    }
                    Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888).asImageBitmap()
                }
                Image(qr, contentDescription = stringResource(R.string.retail_registration_qr), modifier = Modifier.size(224.dp))
                Text(stringResource(R.string.retail_registration_qr_help))
                Button(onClick = onExit) { Text(stringResource(R.string.retail_customer_mode)) }
            }
        }
    }
}
