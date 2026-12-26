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
    shopAddress: String = "",
    upiVpa: String,
    agreementRef: String,
    overdueAmountPaise: Long,
    dpd: Int,
    lastSyncText: String,
    busy: Boolean,
    showSavedData: Boolean = false,
    themeMode: EmiThemeMode = EmiThemeMode.SYSTEM,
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

    val tokens = emiTokens(themeMode)
    val scheme = MaterialTheme.colorScheme
    val bg = scheme.background
    val cardBg = scheme.surface
    val subtleBg = tokens.subtleSurface
    val border = tokens.border
    val ink = scheme.onSurface
    val muted = scheme.onSurfaceVariant
    val indigo = tokens.brandAccent
    val amber = tokens.warning
    val amberSoft = tokens.warningSoft
    val danger = tokens.danger

    Surface(color = bg, modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = EmiSpacing.lg, vertical = EmiSpacing.md),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Top Brand & Lock Pill
            Surface(
                shape = RoundedCornerShape(EmiRadius.lg),
                color = Color.Transparent,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.weight(1f).padding(end = 8.dp),
                    ) {
                        ShopLogo(44.dp)
                        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(shopName.ifBlank { "Your EMI provider" }, style = MaterialTheme.typography.titleSmall, color = ink)
                            Text("Agreement #$agreementRef", style = MaterialTheme.typography.labelSmall, color = muted)
                            if (shopAddress.isNotBlank()) {
                                Text(shopAddress, style = MaterialTheme.typography.labelSmall, color = muted, maxLines = 2)
                            }
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.pill),
                        color = amberSoft,
                        border = BorderStroke(1.dp, amber.copy(alpha = 0.28f)),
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
            }

            // Main Due Card
            Surface(
                shape = RoundedCornerShape(EmiRadius.lg),
                color = cardBg,
                border = BorderStroke(1.dp, border),
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(
                        modifier = Modifier.size(56.dp).clip(CircleShape).background(amberSoft),
                        contentAlignment = Alignment.Center,
                    ) {
                        EmiIcon(EmiIconKind.LOCK, amber, 26.dp)
                    }
                    Text(
                        "Device Temporarily Paused",
                        style = MaterialTheme.typography.headlineSmall,
                        color = ink,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        if (dpd > 0) "EMI payment is $dpd day${if (dpd == 1) "" else "s"} past due. Contact your provider or complete the due payment. Access status updates after verification."
                        else "Follow your provider’s payment instructions and refresh after verification.",
                        style = MaterialTheme.typography.bodySmall,
                        color = muted,
                        textAlign = TextAlign.Center,
                    )

                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = subtleBg,
                        border = BorderStroke(1.dp, border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(vertical = 16.dp, horizontal = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text("Amount due now", style = MaterialTheme.typography.labelSmall, color = muted)
                            Text(
                                EmiFormat.inr(overdueAmountPaise),
                                style = MaterialTheme.typography.headlineLarge,
                                color = ink,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    // Primary CTA: Toggle UPI QR
                    Button(
                        onClick = { showQr = !showQr },
                        shape = RoundedCornerShape(EmiRadius.md),
                        colors = ButtonDefaults.buttonColors(containerColor = scheme.primary, contentColor = scheme.onPrimary),
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                    ) {
                        EmiIcon(EmiIconKind.UPI, scheme.onPrimary, 18.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(if (showQr) "Hide UPI QR" else "Pay Now · Show UPI QR", style = MaterialTheme.typography.labelLarge)
                    }

                    // Inline brightness-boosted UPI QR panel
                    AnimatedVisibility(visible = showQr) {
                        val uri = remember(upiVpa, shopName) { OwnerUpi.uri(upiVpa, shopName.ifBlank { "Your EMI provider" }) }
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            if (uri == null) {
                                Text("Shop UPI QR not configured. Call the store below.", style = MaterialTheme.typography.bodySmall, color = amber, textAlign = TextAlign.Center)
                            } else {
                                val bmp = remember(uri) {
                                    val m = OwnerUpi.matrix(uri)
                                    val px = IntArray(512 * 512) { if (m[it % 512, it / 512]) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
                                    android.graphics.Bitmap.createBitmap(px, 512, 512, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
                                }
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, border),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(16.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Image(bmp, "Owner UPI QR", Modifier.size(200.dp), filterQuality = FilterQuality.None)
                                        Text(upiVpa, style = MaterialTheme.typography.labelMedium, color = androidx.compose.ui.graphics.Color.Black)
                                    }
                                }
                                OutlinedButton(
                                    onClick = {
                                        val cb = context.getSystemService(ClipboardManager::class.java)
                                        cb?.setPrimaryClip(ClipData.newPlainText("UPI ID", upiVpa))
                                        copied = true
                                    },
                                    shape = RoundedCornerShape(EmiRadius.pill),
                                    border = BorderStroke(1.dp, border),
                                ) {
                                    EmiIcon(if (copied) EmiIconKind.CHECK else EmiIconKind.COPY, ink, 14.dp)
                                    Spacer(Modifier.width(6.dp))
                                    Text(if (copied) "Copied UPI ID" else "Copy UPI ID", color = ink)
                                }
                            }
                        }
                    }

                    // Secondary Row: Refresh Status + Call Shop
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = onRefreshStatus,
                            enabled = !busy,
                            shape = RoundedCornerShape(EmiRadius.md),
                            border = BorderStroke(1.dp, border),
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) {
                            if (busy) {
                                CircularProgressIndicator(strokeWidth = 2.dp, color = ink, modifier = Modifier.size(16.dp))
                            } else {
                                EmiIcon(EmiIconKind.REFRESH, ink, 16.dp)
                            }
                            Spacer(Modifier.width(6.dp))
                            Text("Verify Paid", color = ink)
                        }
                        if (shopPhone.isNotBlank()) {
                            OutlinedButton(
                                onClick = {
                                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$shopPhone"))) }
                                },
                                shape = RoundedCornerShape(EmiRadius.md),
                                border = BorderStroke(1.dp, border),
                                modifier = Modifier.weight(1f).height(48.dp),
                            ) {
                                EmiIcon(EmiIconKind.PHONE, ink, 16.dp)
                                Spacer(Modifier.width(6.dp))
                                Text("Call Shop", color = ink)
                            }
                        }
                    }
                    Text("Last successful refresh · $lastSyncText", style = MaterialTheme.typography.labelSmall, color = muted)
                    if (showSavedData) {
                        Text("Showing saved information. Refresh to verify the current amount and status.",
                            style = MaterialTheme.typography.bodySmall, color = amber, textAlign = TextAlign.Center)
                    }
                }
            }

            // Optional Offline Emergency Unlock Code Entry
            if (onSubmitEmergencyCode != null) {
                TextButton(onClick = { showOfflineUnlock = !showOfflineUnlock; unlockError = false }) {
                    Text(
                        if (showOfflineUnlock) "Hide offline unlock code" else "Have an offline unlock code?",
                        color = indigo,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
                AnimatedVisibility(visible = showOfflineUnlock) {
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = cardBg,
                        border = BorderStroke(1.dp, border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedTextField(
                                value = unlockCode,
                                onValueChange = { unlockCode = it.filter { c -> c.isLetterOrDigit() }.take(24); unlockError = false },
                                label = { Text("24-character unlock code") },
                                singleLine = true,
                                isError = unlockError,
                                shape = RoundedCornerShape(EmiRadius.md),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedTextColor = ink,
                                    unfocusedTextColor = ink,
                                    focusedBorderColor = indigo,
                                    unfocusedBorderColor = border,
                                    focusedLabelColor = indigo,
                                    unfocusedLabelColor = muted,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            if (unlockError) {
                                Text("Code did not match. Ask your shop to confirm.", color = danger, style = MaterialTheme.typography.bodySmall)
                            }
                            Button(
                                enabled = unlockCode.length == 24,
                                onClick = {
                                    val ok = onSubmitEmergencyCode(unlockCode)
                                    unlockError = !ok
                                    if (ok) unlockCode = ""
                                },
                                shape = RoundedCornerShape(EmiRadius.md),
                                colors = ButtonDefaults.buttonColors(containerColor = scheme.primary, contentColor = scheme.onPrimary),
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                            ) { Text("Unlock Device", color = scheme.onPrimary) }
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
                            border = BorderStroke(1.dp, danger.copy(alpha = 0.28f)),
                            colors = ButtonDefaults.outlinedButtonColors(containerColor = cardBg),
                            contentPadding = PaddingValues(vertical = 8.dp),
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 50.dp),
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(num, style = MaterialTheme.typography.titleSmall, color = danger)
                                Text(label, style = MaterialTheme.typography.labelSmall, color = muted)
                            }
                        }
                    }
                }
            }
        }
    }
}
