package `in`.emiguard.portal.ui

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

@Composable
internal fun EmiLockScreen(
    shopName: String,
    shopPhone: String,
    upiVpa: String,
    agreementRef: String,
    overdueAmountPaise: Long,
    dpd: Int,
    lastSyncText: String,
    busy: Boolean,
    onRefreshStatus: () -> Unit,
    onSubmitEmergencyCode: ((String) -> Boolean)? = null,
) {
    val context = LocalContext.current
    val activity = context as? Activity
    var showQr by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }
    var showOfflineUnlock by remember { mutableStateOf(false) }
    var unlockCode by remember { mutableStateOf("") }
    var unlockError by remember { mutableStateOf(false) }

    // Boost screen brightness when showing QR so a family member's phone can scan easily
    DisposableEffect(showQr, activity) {
        val window = activity?.window
        val prev = window?.attributes?.screenBrightness ?: -1f
        if (showQr && window != null) {
            window.attributes = window.attributes.apply { screenBrightness = 0.95f }
        }
        onDispose {
            if (window != null) {
                window.attributes = window.attributes.apply { screenBrightness = prev }
            }
        }
    }

    val darkBg = Color(0xFF0F131A)
    val cardBg = Color(0xFF171D27)
    val border = Color(0xFF283141)
    val accent = Color(0xFFE8590C)
    val amber = Color(0xFFF59E0B)
    val muted = Color(0xFF9CA3AF)

    Surface(color = darkBg, modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Top Brand & Lock Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ShopLogo(40.dp)
                    Column {
                        Text(shopName.ifBlank { "Shivam Electronics" }, style = MaterialTheme.typography.titleSmall, color = Color.White)
                        Text("Agreement #$agreementRef", style = MaterialTheme.typography.labelSmall, color = muted)
                    }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = amber.copy(alpha = 0.16f),
                    border = BorderStroke(1.dp, amber.copy(alpha = 0.4f)),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        EmiIcon(EmiIconKind.LOCK, amber, 13.dp)
                        Text("Paused", style = MaterialTheme.typography.labelSmall, color = amber)
                    }
                }
            }

            // Main Due Card
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = cardBg,
                border = BorderStroke(1.dp, border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier.size(54.dp).clip(CircleShape).background(amber.copy(alpha = 0.14f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        EmiIcon(EmiIconKind.LOCK, amber, 26.dp)
                    }
                    Text(
                        "Device Temporarily Paused",
                        style = MaterialTheme.typography.headlineSmall,
                        color = Color.White,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        if (dpd > 0) "EMI payment is $dpd day${if (dpd == 1) "" else "s"} past due. Clear the due amount to restore full access automatically."
                        else "Clear your overdue installment to restore full access automatically.",
                        style = MaterialTheme.typography.bodySmall,
                        color = muted,
                        textAlign = TextAlign.Center,
                    )

                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = darkBg,
                        border = BorderStroke(1.dp, border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(vertical = 14.dp, horizontal = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text("Amount due now", style = MaterialTheme.typography.labelSmall, color = muted)
                            Text(
                                EmiFormat.inr(overdueAmountPaise),
                                style = MaterialTheme.typography.headlineLarge,
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    // Primary CTA: Toggle UPI QR
                    Button(
                        onClick = { showQr = !showQr },
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = Color.White),
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                    ) {
                        EmiIcon(EmiIconKind.UPI, Color.White, 18.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(if (showQr) "Hide UPI QR" else "Pay Now · Show UPI QR", style = MaterialTheme.typography.labelLarge)
                    }

                    // Inline brightness-boosted UPI QR panel
                    AnimatedVisibility(visible = showQr) {
                        val uri = remember(upiVpa, shopName) { OwnerUpi.uri(upiVpa, shopName.ifBlank { "Shivam Electronics" }) }
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            if (uri == null) {
                                Text("Shop UPI QR not configured. Call the store below.", style = MaterialTheme.typography.bodySmall, color = amber)
                            } else {
                                val bmp = remember(uri) {
                                    val m = OwnerUpi.matrix(uri)
                                    val px = IntArray(512 * 512) { if (m[it % 512, it / 512]) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
                                    android.graphics.Bitmap.createBitmap(px, 512, 512, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
                                }
                                Surface(shape = RoundedCornerShape(18.dp), color = Color.White) {
                                    Column(
                                        modifier = Modifier.padding(16.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Image(bmp, "Owner UPI QR", Modifier.size(200.dp), filterQuality = FilterQuality.None)
                                        Text(upiVpa, style = MaterialTheme.typography.labelMedium, color = Color(0xFF11161F))
                                    }
                                }
                                OutlinedButton(
                                    onClick = {
                                        val cb = context.getSystemService(ClipboardManager::class.java)
                                        cb?.setPrimaryClip(ClipData.newPlainText("UPI ID", upiVpa))
                                        copied = true
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                    border = BorderStroke(1.dp, border),
                                ) {
                                    EmiIcon(if (copied) EmiIconKind.CHECK else EmiIconKind.COPY, Color.White, 14.dp)
                                    Spacer(Modifier.width(6.dp))
                                    Text(if (copied) "Copied UPI ID" else "Copy UPI ID", color = Color.White)
                                }
                            }
                        }
                    }

                    // Secondary Row: Refresh Status + Call Shop
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = onRefreshStatus,
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, border),
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) {
                            if (busy) {
                                CircularProgressIndicator(strokeWidth = 2.dp, color = Color.White, modifier = Modifier.size(16.dp))
                            } else {
                                EmiIcon(EmiIconKind.REFRESH, Color.White, 16.dp)
                            }
                            Spacer(Modifier.width(6.dp))
                            Text("Verify Paid", color = Color.White)
                        }
                        if (shopPhone.isNotBlank()) {
                            OutlinedButton(
                                onClick = {
                                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$shopPhone"))) }
                                },
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.dp, border),
                                modifier = Modifier.weight(1f).height(48.dp),
                            ) {
                                EmiIcon(EmiIconKind.PHONE, Color.White, 16.dp)
                                Spacer(Modifier.width(6.dp))
                                Text("Call Shop", color = Color.White)
                            }
                        }
                    }
                    Text("Last checked · $lastSyncText", style = MaterialTheme.typography.labelSmall, color = muted)
                }
            }

            // Optional Offline Emergency Unlock Code Entry
            if (onSubmitEmergencyCode != null) {
                TextButton(onClick = { showOfflineUnlock = !showOfflineUnlock; unlockError = false }) {
                    Text(
                        if (showOfflineUnlock) "Hide offline unlock code" else "Have an offline unlock code?",
                        color = muted,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
                AnimatedVisibility(visible = showOfflineUnlock) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = cardBg,
                        border = BorderStroke(1.dp, border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedTextField(
                                value = unlockCode,
                                onValueChange = { unlockCode = it.filter { c -> c.isLetterOrDigit() }.take(24); unlockError = false },
                                label = { Text("24-character unlock code") },
                                singleLine = true,
                                isError = unlockError,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White,
                                    focusedBorderColor = accent,
                                    unfocusedBorderColor = border,
                                    focusedLabelColor = accent,
                                    unfocusedLabelColor = muted,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            if (unlockError) {
                                Text("Code did not match. Ask your shop to confirm.", color = Color(0xFFFCA5A5), style = MaterialTheme.typography.bodySmall)
                            }
                            Button(
                                enabled = unlockCode.length == 24,
                                onClick = {
                                    val ok = onSubmitEmergencyCode(unlockCode)
                                    unlockError = !ok
                                    if (ok) unlockCode = ""
                                },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = accent),
                                modifier = Modifier.fillMaxWidth().height(46.dp),
                            ) { Text("Unlock Device", color = Color.White) }
                        }
                    }
                }
            }

            // Always-on Emergency Calling Strip
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Emergency numbers always available", style = MaterialTheme.typography.labelSmall, color = muted)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    listOf("112" to "Emergency", "100" to "Police", "108" to "Ambulance").forEach { (num, label) ->
                        OutlinedButton(
                            onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$num"))) } },
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, border),
                            contentPadding = PaddingValues(vertical = 8.dp),
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(num, style = MaterialTheme.typography.titleSmall, color = Color.White)
                                Text(label, style = MaterialTheme.typography.labelSmall, color = muted)
                            }
                        }
                    }
                }
            }
        }
    }
}
