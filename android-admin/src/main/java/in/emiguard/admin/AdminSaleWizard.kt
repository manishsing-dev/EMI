package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

internal data class SaleDraft(
    val customerName: String,
    val phone: String,
    val email: String,
    val deviceModel: String,
    val imei: String,
    val sellingPricePaise: Long,
    val downPaymentPaise: Long,
    val tenureMonths: Int,
    val monthlyEmiPaise: Long,
)

@Composable
internal fun AdminSaleWizard(
    busy: Boolean,
    createdQrPayload: String?,
    onBack: () -> Unit,
    onCreateSale: (SaleDraft) -> Unit,
    onDone: () -> Unit,
) {
    val tokens = adminTokens()
    var step by rememberSaveable { mutableIntStateOf(if (createdQrPayload != null) 3 else 1) }

    var customerName by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var deviceModel by rememberSaveable { mutableStateOf("") }
    var imei by rememberSaveable { mutableStateOf("") }

    var priceRupees by rememberSaveable { mutableStateOf("") }
    var downPaymentRupees by rememberSaveable { mutableStateOf("") }
    var tenureMonths by rememberSaveable { mutableIntStateOf(6) }

    LaunchedEffect(createdQrPayload) {
        if (createdQrPayload != null) step = 3
    }

    val pricePaise = (priceRupees.toLongOrNull() ?: 0L).coerceAtLeast(0L) * 100L
    val downPaise = (downPaymentRupees.toLongOrNull() ?: 0L).coerceAtLeast(0L) * 100L
    val financedPaise = (pricePaise - downPaise).coerceAtLeast(0L)
    val monthlyEmiPaise = if (tenureMonths > 0) financedPaise / tenureMonths else 0L

    val step1Valid = customerName.trim().length >= 2 && phone.filter { it.isDigit() }.length >= 10 && deviceModel.trim().length >= 2
    val step2Valid = pricePaise > 0L && financedPaise > 0L && tenureMonths > 0

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(color = tokens.commandHeader, modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.statusBarsPadding().padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        IconButton(onClick = { if (step == 2) step = 1 else onBack() }) {
                            AdminIcon(AdminIconKind.BACK, tokens.onCommandHeader, 20.dp)
                        }
                        Column(Modifier.weight(1f)) {
                            Text("New EMI Sale", style = MaterialTheme.typography.titleLarge, color = tokens.onCommandHeader)
                            Text("Step $step of 3", style = MaterialTheme.typography.labelSmall, color = tokens.commandMuted)
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (1..3).forEach { idx ->
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(if (idx <= step) tokens.brandAccent else Color.White.copy(alpha = 0.2f)),
                            )
                        }
                    }
                }
            }
        },
        bottomBar = {
            if (step < 3) {
                Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = 6.dp) {
                    Column(Modifier.navigationBarsPadding().imePadding()) {
                        HorizontalDivider(color = tokens.border)
                        if (step == 2 && financedPaise > 0L) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text("Estimated monthly EMI", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text("${formatAdminInr(monthlyEmiPaise)} × $tenureMonths mo", style = MaterialTheme.typography.titleMedium, color = tokens.brandAccent)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text("Financed amount", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(formatAdminInr(financedPaise), style = MaterialTheme.typography.titleSmall)
                                }
                            }
                            HorizontalDivider(color = tokens.border)
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            if (step == 2) {
                                OutlinedButton(
                                    onClick = { step = 1 },
                                    shape = RoundedCornerShape(AdminRadius.md),
                                    modifier = Modifier.weight(0.4f).height(50.dp),
                                ) { Text("Back") }
                            }
                            Button(
                                enabled = !busy && (if (step == 1) step1Valid else step2Valid),
                                shape = RoundedCornerShape(AdminRadius.md),
                                colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = Color.White),
                                modifier = Modifier.weight(1f).height(50.dp),
                                onClick = {
                                    if (step == 1) {
                                        step = 2
                                    } else {
                                        onCreateSale(
                                            SaleDraft(
                                                customerName = customerName.trim(),
                                                phone = phone.trim(),
                                                email = email.trim(),
                                                deviceModel = deviceModel.trim(),
                                                imei = imei.trim(),
                                                sellingPricePaise = pricePaise,
                                                downPaymentPaise = downPaise,
                                                tenureMonths = tenureMonths,
                                                monthlyEmiPaise = monthlyEmiPaise,
                                            ),
                                        )
                                    }
                                },
                            ) {
                                if (busy) {
                                    CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text(if (step == 1) "Continue to Finance Plan" else "Create Agreement & QR", style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            when (step) {
                1 -> {
                    Surface(
                        shape = RoundedCornerShape(AdminRadius.lg),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Customer details", style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = customerName,
                                onValueChange = { customerName = it },
                                label = { Text("Customer full name") },
                                singleLine = true,
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = phone,
                                onValueChange = { phone = it.filter { c -> c.isDigit() || c == '+' }.take(15) },
                                label = { Text("Mobile number") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = email,
                                onValueChange = { email = it },
                                label = { Text("Email (optional)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(AdminRadius.lg),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Handset details", style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = deviceModel,
                                onValueChange = { deviceModel = it },
                                label = { Text("Device model (e.g., Redmi Note 14)") },
                                singleLine = true,
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = imei,
                                onValueChange = { imei = it.filter { c -> c.isDigit() }.take(15) },
                                label = { Text("15-digit IMEI (optional)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                2 -> {
                    Surface(
                        shape = RoundedCornerShape(AdminRadius.lg),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                            Text("Pricing & down payment", style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = priceRupees,
                                onValueChange = { priceRupees = it.filter { c -> c.isDigit() }.take(7) },
                                label = { Text("Selling price (₹)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = downPaymentRupees,
                                onValueChange = { downPaymentRupees = it.filter { c -> c.isDigit() }.take(7) },
                                label = { Text("Down payment received (₹)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Text("EMI tenure", style = MaterialTheme.typography.titleSmall)
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf(3, 6, 9, 12).forEach { months ->
                                    FilterChip(
                                        selected = tenureMonths == months,
                                        onClick = { tenureMonths = months },
                                        label = { Text("${months}m") },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(AdminRadius.lg),
                        color = tokens.commandHeader,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("COUNTER SUMMARY", style = MaterialTheme.typography.labelSmall, color = tokens.commandMuted)
                            Text(
                                "${formatAdminInr(monthlyEmiPaise)} / month",
                                style = MaterialTheme.typography.headlineMedium,
                                color = tokens.onCommandHeader,
                            )
                            HorizontalDivider(color = Color.White.copy(alpha = 0.12f))
                            SummaryDarkRow("Customer", customerName, tokens)
                            SummaryDarkRow("Handset", deviceModel, tokens)
                            SummaryDarkRow("Selling price", formatAdminInr(pricePaise), tokens)
                            SummaryDarkRow("Down payment", formatAdminInr(downPaise), tokens)
                            SummaryDarkRow("Balance financed", formatAdminInr(financedPaise), tokens)
                        }
                    }
                }

                3 -> {
                    Surface(
                        shape = RoundedCornerShape(AdminRadius.xl),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, tokens.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Box(
                                modifier = Modifier.size(56.dp).clip(CircleShape).background(tokens.successSoft),
                                contentAlignment = Alignment.Center,
                            ) {
                                AdminIcon(AdminIconKind.CHECK, tokens.success, 26.dp)
                            }
                            Text("Agreement Ready for Handover", style = MaterialTheme.typography.titleLarge)
                            Text(
                                "Scan this enrollment payload with the customer's EMIGuard app to bind the device.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Surface(
                                shape = RoundedCornerShape(AdminRadius.md),
                                color = tokens.subtleSurface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = createdQrPayload ?: "Enrollment code generated",
                                    modifier = Modifier.padding(14.dp),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                            Button(
                                onClick = onDone,
                                shape = RoundedCornerShape(AdminRadius.md),
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                            ) { Text("Done · Back to Workspace", style = MaterialTheme.typography.labelLarge) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryDarkRow(label: String, value: String, tokens: AdminSemanticColors) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = tokens.commandMuted)
        Text(value, style = MaterialTheme.typography.labelMedium, color = tokens.onCommandHeader)
    }
}
