package `in`.emiguard.portal

import android.util.Patterns
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class RecoveryStep { EMAIL, CODE, MFA, PASSWORD, COMPLETE }

@Composable
internal fun PasswordRecovery(initialEmail: String, onExit: () -> Unit) {
    val repository = remember { PortalRepository() }
    val scope = rememberCoroutineScope()
    var step by remember { mutableStateOf(RecoveryStep.EMAIL) }
    var email by remember { mutableStateOf(initialEmail) }
    var code by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun submit(failureMessage: Int, action: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                action()
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: SessionExpired) {
                repository.signOut()
                step = RecoveryStep.EMAIL
                error = R.string.recovery_expired
            } catch (failure: PortalRequestFailed) {
                error = if (failure.status == 429) R.string.recovery_rate_limit else failureMessage
            } catch (_: Exception) {
                error = R.string.recovery_unavailable
            } finally {
                busy = false
            }
        }
    }

    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.recovery_title), style = MaterialTheme.typography.headlineSmall)
        when (step) {
            RecoveryStep.EMAIL -> {
                Text(stringResource(R.string.recovery_intro))
                OutlinedTextField(email, { email = it; error = null }, Modifier.fillMaxWidth(),
                    enabled = !busy, singleLine = true, label = { Text(stringResource(R.string.email)) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                Button(modifier = Modifier.fillMaxWidth(), enabled = !busy, onClick = {
                    email = email.trim()
                    if (!Patterns.EMAIL_ADDRESS.matcher(email).matches()) error = R.string.signup_email_invalid
                    else submit(R.string.recovery_unavailable) {
                        repository.requestPasswordReset(email)
                        step = RecoveryStep.CODE
                    }
                }) { Text(stringResource(R.string.recovery_send)) }
            }
            RecoveryStep.CODE, RecoveryStep.MFA -> {
                val mfa = step == RecoveryStep.MFA
                Text(stringResource(if (mfa) R.string.retail_mfa_help else R.string.recovery_check_email))
                OutlinedTextField(code, { code = it.filter { digit -> digit in '0'..'9' }.take(if (mfa) 6 else 10) },
                    Modifier.fillMaxWidth(), enabled = !busy, singleLine = true,
                    label = { Text(stringResource(if (mfa) R.string.retail_code else R.string.recovery_code)) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
                Button(modifier = Modifier.fillMaxWidth(), enabled = !busy && (if (mfa) code.length == 6 else code.length >= 6), onClick = {
                    val input = code
                    code = ""
                    submit(if (mfa) R.string.recovery_mfa_invalid else R.string.recovery_code_invalid) {
                        if (mfa) {
                            repository.verifyRetailer(input)
                            step = RecoveryStep.PASSWORD
                        } else {
                            step = if (repository.verifyPasswordReset(email, input)) RecoveryStep.MFA else RecoveryStep.PASSWORD
                        }
                    }
                }) { Text(stringResource(R.string.retail_verify)) }
                if (!mfa) TextButton(enabled = !busy, onClick = {
                    code = ""
                    error = null
                    step = RecoveryStep.EMAIL
                }) { Text(stringResource(R.string.recovery_retry)) }
            }
            RecoveryStep.PASSWORD -> {
                OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), enabled = !busy,
                    singleLine = true, label = { Text(stringResource(R.string.recovery_new_password)) },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                OutlinedTextField(confirmation, { confirmation = it }, Modifier.fillMaxWidth(), enabled = !busy,
                    singleLine = true, label = { Text(stringResource(R.string.signup_confirm_password)) },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                Button(modifier = Modifier.fillMaxWidth(), enabled = !busy, onClick = {
                    when {
                        password.length < 12 -> error = R.string.signup_password_length
                        password != confirmation -> error = R.string.signup_password_mismatch
                        else -> {
                            val input = password
                            password = ""
                            confirmation = ""
                            submit(R.string.recovery_save_failed) {
                                repository.updatePassword(input)
                                step = RecoveryStep.COMPLETE
                            }
                        }
                    }
                }) { Text(stringResource(R.string.recovery_save)) }
            }
            RecoveryStep.COMPLETE -> Text(stringResource(R.string.recovery_complete))
        }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
        TextButton(enabled = !busy, onClick = {
            if (step == RecoveryStep.MFA || step == RecoveryStep.PASSWORD) {
                submit(R.string.recovery_unavailable) { repository.signOut(); onExit() }
            } else onExit()
        }) { Text(stringResource(R.string.recovery_back)) }
    }
}
