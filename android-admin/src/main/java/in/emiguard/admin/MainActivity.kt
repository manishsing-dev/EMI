package `in`.emiguard.admin

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    private val model: AdminModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            AdminTheme {
                AdminAppRoot(state, model)
            }
        }
    }
}

private enum class AdminRoute { WORKSPACE, NEW_SALE }

@Composable
private fun AdminAppRoot(state: AdminState, model: AdminModel) {
    var route by rememberSaveable { mutableStateOf(AdminRoute.WORKSPACE) }
    var pendingSale by remember { mutableStateOf<Sale?>(null) }

    LaunchedEffect(state.quote, pendingSale) {
        val sale = pendingSale
        if (sale != null && state.quote != null && !state.busy) {
            pendingSale = null
            model.createSale(sale)
        }
    }

    if (!state.verified || state.selected == null) {
        AdminEntryScreen(state, model)
        return
    }

    val workspace = state.workspace
    val shop = checkNotNull(state.selected)
    val today = workspace?.today ?: LocalDate.now()
    val uiAgreements = remember(workspace, today) {
        workspace?.agreements?.map { it.toAdminUi(workspace, today) }.orEmpty()
    }

    state.receipt?.let { receipt ->
        AlertDialog(
            onDismissRequest = model::clearReceipt,
            title = { Text("Payment recorded") },
            text = { Text("Ledger entry $receipt") },
            confirmButton = { TextButton(model::clearReceipt) { Text("Done") } },
        )
    }

    when (route) {
        AdminRoute.WORKSPACE -> AdminWorkspace(
            shopName = shop.name,
            agreements = uiAgreements,
            busy = state.busy,
            errorMessage = state.error,
            onRefresh = { model.refresh() },
            onNewSale = {
                model.clearQuote()
                pendingSale = null
                route = AdminRoute.NEW_SALE
            },
            onRecordPayment = { agreementId, amountPaise, _, reference ->
                val target = workspace?.agreements?.firstOrNull { it.id == agreementId } ?: return@AdminWorkspace
                model.cash(target, amountPaise, reference)
            },
            onDeviceCommand = { agreementId, command, note ->
                val target = workspace?.agreements?.firstOrNull { it.id == agreementId } ?: return@AdminWorkspace
                when (command) {
                    AdminDeviceCommand.UNLOCK -> if (shop.branch == null && shop.role == "owner") {
                        model.release(target, note.ifBlank { null })
                    } else {
                        model.events(target)
                    }
                    else -> model.events(target)
                }
            },
            onSignOut = {
                route = AdminRoute.WORKSPACE
                pendingSale = null
                model.logout()
            },
        )

        AdminRoute.NEW_SALE -> AdminSaleWizard(
            busy = state.busy,
            createdQrPayload = state.created,
            onBack = {
                pendingSale = null
                model.clearQuote()
                route = AdminRoute.WORKSPACE
            },
            onCreateSale = { draft ->
                val ws = workspace ?: return@AdminSaleWizard
                val sale = draft.toSale(ws, today) ?: return@AdminSaleWizard
                pendingSale = sale
                model.quote(sale.terms)
            },
            onDone = {
                pendingSale = null
                model.clearQuote()
                route = AdminRoute.WORKSPACE
            },
        )
    }
}

@Composable
private fun AdminEntryScreen(state: AdminState, model: AdminModel) {
    val tokens = adminTokens()
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var factor by remember(state.factors) { mutableIntStateOf(0) }

    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState()),
        ) {
            Surface(
                color = tokens.commandHeader,
                shape = RoundedCornerShape(bottomStart = 32.dp, bottomEnd = 32.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .statusBarsPadding()
                        .padding(horizontal = 24.dp, vertical = 32.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(CircleShape)
                            .background(tokens.brandAccent.copy(alpha = 0.2f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        AdminIcon(AdminIconKind.SHIELD, tokens.brandAccent, 24.dp)
                    }
                    Text(
                        if (state.verified) "Choose a workspace" else "EMIGuard Admin",
                        style = MaterialTheme.typography.headlineMedium,
                        color = tokens.onCommandHeader,
                    )
                    Text(
                        if (state.verified) "Select a shop or branch to open your dealer console."
                        else "Sign in with your dealer or IT admin credentials to manage financed devices and collections.",
                        style = MaterialTheme.typography.bodySmall,
                        color = tokens.commandMuted,
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(AdminRadius.xl),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, tokens.border),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 24.dp),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    state.error?.let { err ->
                        Surface(
                            shape = RoundedCornerShape(AdminRadius.sm),
                            color = tokens.dangerSoft,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(err, modifier = Modifier.padding(12.dp), style = MaterialTheme.typography.bodySmall, color = tokens.danger)
                        }
                    }

                    when {
                        !state.configured -> Text(
                            "This build needs a Supabase connection.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = tokens.danger,
                        )

                        state.verified -> {
                            state.shops.forEach { shop ->
                                Surface(
                                    shape = RoundedCornerShape(AdminRadius.md),
                                    color = tokens.subtleSurface,
                                    border = BorderStroke(1.dp, tokens.border),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(AdminRadius.md))
                                        .clickable(enabled = !state.busy) { model.select(shop) },
                                ) {
                                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(shop.name, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            listOfNotNull(shop.branch, shop.role.replaceFirstChar(Char::uppercase)).joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                            if (state.shops.isEmpty() && !state.busy) {
                                Text("No active staff workspaces are available.", style = MaterialTheme.typography.bodySmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TextButton(model::shops, enabled = !state.busy) { Text("Reload") }
                                TextButton(model::logout, enabled = !state.busy) { Text("Sign out") }
                            }
                        }

                        state.factors.isNotEmpty() -> {
                            Text("Authenticator verification", style = MaterialTheme.typography.titleLarge)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                state.factors.forEachIndexed { index, _ ->
                                    FilterChip(index == factor, { factor = index }, { Text("Authenticator ${index + 1}") })
                                }
                            }
                            OutlinedTextField(
                                value = code,
                                onValueChange = { code = it.filter(Char::isDigit).take(6) },
                                label = { Text("Six-digit code") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Button(
                                enabled = !state.busy && code.matches(Regex("[0-9]{6}")),
                                onClick = {
                                    model.verify(state.factors[factor], code)
                                    code = ""
                                },
                                shape = RoundedCornerShape(AdminRadius.md),
                                colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = Color.White),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) { Text("Verify") }
                            TextButton(model::logout, enabled = !state.busy) { Text("Use another account") }
                        }

                        else -> {
                            Text("Dealer Sign In", style = MaterialTheme.typography.titleLarge)
                            OutlinedTextField(
                                value = email,
                                onValueChange = { email = it },
                                label = { Text("Admin email") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = { Text("Password") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Button(
                                enabled = !state.busy && email.contains("@") && password.length >= 6,
                                onClick = {
                                    model.signIn(email.trim(), password)
                                    password = ""
                                },
                                shape = RoundedCornerShape(AdminRadius.md),
                                colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = Color.White),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                if (state.busy) {
                                    CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text("Sign In", style = MaterialTheme.typography.labelLarge)
                            }
                            if (state.error != null) {
                                TextButton(model::restore, enabled = !state.busy) { Text("Retry saved session") }
                            }
                        }
                    }
                }
            }
        }
    }
}
