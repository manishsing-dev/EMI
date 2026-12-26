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
        val prefs = getSharedPreferences("admin_appearance", MODE_PRIVATE)
        val initialAppearance = AdminAppearance.entries.firstOrNull { it.name == prefs.getString("mode", null) }
            ?: AdminAppearance.SYSTEM
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            var appearance by remember { mutableStateOf(initialAppearance) }
            AdminTheme(appearance = appearance) {
                AdminAppRoot(state, model, appearance) { next ->
                    appearance = next
                    prefs.edit().putString("mode", next.name).apply()
                }
            }
        }
    }
}

private enum class AdminRoute { WORKSPACE, NEW_SALE }

@Composable
private fun AdminAppRoot(
    state: AdminState,
    model: AdminModel,
    appearance: AdminAppearance,
    onAppearanceChange: (AdminAppearance) -> Unit,
) {
    var route by rememberSaveable { mutableStateOf(AdminRoute.WORKSPACE) }

    LaunchedEffect(state.selected?.id, state.selected?.branch, state.verified) {
        if (!state.verified || state.selected == null) route = AdminRoute.WORKSPACE
    }

    if (!state.verified || state.selected == null) {
        AdminEntryScreen(state, model)
        return
    }

    val workspace = state.workspace
    val shop = checkNotNull(state.selected)
    val today = workspace?.today
    when (route) {
        AdminRoute.WORKSPACE -> key(shop.id, shop.branch, shop.role) {
            AdminWorkspace(
                state = state,
                appearance = appearance,
                onAppearanceChange = onAppearanceChange,
                onRefresh = { model.refresh() },
                onChangeShop = { route = AdminRoute.WORKSPACE; model.shops() },
                onNewSale = {
                    if (workspace != null && today != null && shop.branch == null &&
                        shop.role == "owner" && shop.inventoryEnabled && !state.busy) {
                        model.clearQuote()
                        route = AdminRoute.NEW_SALE
                    }
                },
                onRecordPayment = { agreement, amount, mode, reference -> model.payment(agreement, amount, mode, reference) },
                onPaymentDismiss = model::clearReceipt,
                onRetailPayment = model::retailPayment,
                onRetailReverse = model::reverseRetailPayment,
                onLoadDevice = model::events,
                onRequestRelease = { agreement, reason -> model.release(agreement, reason) },
                onLoadStaff = model::staff,
                onUpdateStaff = model::updateStaff,
                onOpenDispute = model::openDispute,
                onResolveDispute = model::resolveDispute,
                onCreateCustomer = model::createCustomer,
                onArchiveCustomer = model::archive,
                onPage = { page -> model.refresh(page) },
                onRegisterInventory = model::registerInventory,
                onIssueInvite = model::issueInvite,
                onClearInvite = model::clearInvite,
                onSignOut = { route = AdminRoute.WORKSPACE; model.logout() },
            )
        }

        AdminRoute.NEW_SALE -> if (workspace != null && today != null && shop.branch == null && shop.role == "owner" && shop.inventoryEnabled) {
            AdminSaleWizard(
                workspace = workspace,
                today = today,
                busy = state.busy,
                error = state.error,
                quote = state.quote,
                createdAgreementId = state.created,
                onBack = { model.clearQuote(); route = AdminRoute.WORKSPACE },
                onQuote = model::quote,
                onClearQuote = model::clearQuote,
                onCreateSale = model::createSale,
                onDone = { model.clearQuote(); route = AdminRoute.WORKSPACE },
            )
        } else {
            Column(Modifier.fillMaxSize().safeDrawingPadding().padding(AdminSpacing.lg), verticalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
                Text("Sale workspace unavailable", style = MaterialTheme.typography.titleLarge)
                Text("Refresh the authorized workspace before creating a sale.")
                Button(onClick = { route = AdminRoute.WORKSPACE }) { Text("Back to workspace") }
            }
        }
    }
}

@Composable
private fun AdminEntryScreen(state: AdminState, model: AdminModel) {
    val tokens = adminTokens()
    var email by remember { mutableStateOf("") }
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
                        AdminIcon(AdminIconKind.SHIELD, tokens.onCommandHeader, 24.dp)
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
                    if (BuildConfig.APPLICATION_ID.endsWith(".qa")) {
                        Text("Connected QA · test installation. Uses the configured shop backend; actions can affect actual records.",
                            style = MaterialTheme.typography.bodySmall, color = tokens.warning)
                    }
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
                            adminBackendIssue(BuildConfig.BACKEND_URL, BuildConfig.PUBLISHABLE_KEY) ?: "Backend configuration unavailable.",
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
                                colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = tokens.onBrandAccent),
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
                                colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = tokens.onBrandAccent),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) {
                                if (state.busy) {
                                    CircularProgressIndicator(strokeWidth = 2.dp, color = tokens.onBrandAccent, modifier = Modifier.size(18.dp))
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
