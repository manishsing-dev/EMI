package `in`.emiguard.portal

import android.util.Patterns
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import `in`.emiguard.portal.ui.EmiPrimaryButton
import `in`.emiguard.portal.ui.EmiRadius
import `in`.emiguard.portal.ui.EmiTextField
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

    Surface(
        shape = RoundedCornerShape(EmiRadius.xl),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth().widthIn(max = 460.dp),
    ) {
        Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.recovery_title), style = MaterialTheme.typography.titleLarge)
            when (step) {
                RecoveryStep.EMAIL -> {
                    Text(
                        stringResource(R.string.recovery_intro),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    EmiTextField(
                        value = email,
                        onValueChange = { email = it; error = null },
                        label = stringResource(R.string.email),
                        enabled = !busy,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    )
                    EmiPrimaryButton(
                        label = stringResource(R.string.recovery_send),
                        busy = busy,
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                    ) {
                        email = email.trim()
                        if (!Patterns.EMAIL_ADDRESS.matcher(email).matches()) error = R.string.signup_email_invalid
                        else submit(R.string.recovery_unavailable) {
                            repository.requestPasswordReset(email)
                            step = RecoveryStep.CODE
                        }
                    }
                }
                RecoveryStep.CODE, RecoveryStep.MFA -> {
                    val mfa = step == RecoveryStep.MFA
                    Text(
                        stringResource(if (mfa) R.string.retail_mfa_help else R.string.recovery_check_email),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    EmiTextField(
                        value = code,
                        onValueChange = { code = it.filter { digit -> digit in '0'..'9' }.take(if (mfa) 6 else 10) },
                        label = stringResource(if (mfa) R.string.retail_code else R.string.recovery_code),
                        enabled = !busy,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    )
                    EmiPrimaryButton(
                        label = stringResource(R.string.retail_verify),
                        enabled = if (mfa) code.length == 6 else code.length >= 6,
                        busy = busy,
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                    ) {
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
                    }
                    if (!mfa) TextButton(
                        enabled = !busy,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                        onClick = {
                            code = ""
                            error = null
                            step = RecoveryStep.EMAIL
                        },
                    ) { Text(stringResource(R.string.recovery_retry)) }
                }
                RecoveryStep.PASSWORD -> {
                    EmiTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = stringResource(R.string.recovery_new_password),
                        enabled = !busy,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                    EmiTextField(
                        value = confirmation,
                        onValueChange = { confirmation = it },
                        label = stringResource(R.string.signup_confirm_password),
                        enabled = !busy,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                    EmiPrimaryButton(
                        label = stringResource(R.string.recovery_save),
                        busy = busy,
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                    ) {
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
                    }
                }
                RecoveryStep.COMPLETE -> Text(
                    stringResource(R.string.recovery_complete),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            error?.let {
                Text(stringResource(it), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            }
            TextButton(
                enabled = !busy,
                modifier = Modifier.align(Alignment.CenterHorizontally),
                onClick = {
                    if (step == RecoveryStep.MFA || step == RecoveryStep.PASSWORD) {
                        submit(R.string.recovery_unavailable) { repository.signOut(); onExit() }
                    } else onExit()
                },
            ) { Text(stringResource(R.string.recovery_back)) }
        }
    }
}
