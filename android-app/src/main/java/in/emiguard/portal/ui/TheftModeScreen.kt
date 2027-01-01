package `in`.emiguard.portal.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/**
 * Professional company asset recovery / Theft Mode screen.
 * Privacy rule: NEVER displays employee name, employee photo, personal phone,
 * home address, EMI amounts, or payment demands on a publicly visible recovery screen.
 * Always preserves emergency calling (112 / 100 / 108).
 */
@Composable
internal fun TheftModeScreen(
    companyName: String,
    assetId: String,
    companyAddress: String,
    supportPhone: String,
    recoveryStatus: String = "Lost / Theft Mode Active",
    recoveryMessage: String = "This device is a registered company-owned asset and has been reported lost or stolen. Please contact the company using the information below to arrange its safe return.",
) {
    val context = LocalContext.current
    val pulse by rememberInfiniteTransition(label = "theft-pulse").animateFloat(
        initialValue = 0.20f,
        targetValue = 0.45f,
        animationSpec = infiniteRepeatable(tween(1100), RepeatMode.Reverse),
        label = "pulse-alpha",
    )

    val canvasBg = MaterialTheme.colorScheme.background
    val cardBg = MaterialTheme.colorScheme.surface
    val cardBorder = MaterialTheme.colorScheme.outlineVariant
    val ink = MaterialTheme.colorScheme.onSurface
    val crimson = MaterialTheme.colorScheme.error
    val crimsonSoft = MaterialTheme.colorScheme.errorContainer
    val mutedText = MaterialTheme.colorScheme.onSurfaceVariant

    Surface(color = canvasBg, modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Crisp company brand header with logo
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = cardBg,
                border = BorderStroke(1.dp, cardBorder),
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    ShopLogo(46.dp)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            companyName.ifBlank { "Company Asset" },
                            style = MaterialTheme.typography.titleMedium,
                            color = ink,
                        )
                        Text(
                            "FleetAegis · Asset Recovery",
                            style = MaterialTheme.typography.labelSmall,
                            color = mutedText,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = crimsonSoft,
                        border = BorderStroke(1.dp, crimson.copy(alpha = 0.28f)),
                    ) {
                        Box(Modifier.padding(horizontal = 10.dp, vertical = 4.dp)) {
                            Text("Lost", color = crimson, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .size(76.dp)
                    .clip(CircleShape)
                    .background(crimson.copy(alpha = pulse * 0.45f)),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier.size(54.dp).clip(CircleShape).background(crimsonSoft),
                    contentAlignment = Alignment.Center,
                ) {
                    EmiIcon(EmiIconKind.SHIELD, crimson, 26.dp, filled = true)
                }
            }

            Surface(
                shape = RoundedCornerShape(999.dp),
                color = crimsonSoft,
                border = BorderStroke(1.dp, crimson.copy(alpha = 0.28f)),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(crimson))
                    Text(
                        recoveryStatus,
                        color = crimson,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(24.dp),
                color = cardBg,
                border = BorderStroke(1.dp, cardBorder),
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(recoveryMessage, style = MaterialTheme.typography.bodyMedium, color = ink)
                    HorizontalDivider(color = cardBorder)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Asset ID:", style = MaterialTheme.typography.labelMedium, color = mutedText)
                        Text("#$assetId", style = MaterialTheme.typography.titleSmall, color = ink)
                    }
                    HorizontalDivider(color = cardBorder)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text("Return address", style = MaterialTheme.typography.labelMedium, color = mutedText)
                        Spacer(Modifier.width(16.dp))
                        Text(
                            companyAddress.ifBlank { "Contact company IT Support for return location" },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (companyAddress.isNotBlank()) ink else mutedText,
                            textAlign = TextAlign.End,
                        )
                    }
                    if (supportPhone.isNotBlank()) {
                        HorizontalDivider(color = cardBorder)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("IT Support", style = MaterialTheme.typography.labelMedium, color = mutedText)
                            Text(supportPhone, style = MaterialTheme.typography.titleSmall, color = crimson)
                        }
                    }
                }
            }

            if (supportPhone.isNotBlank()) {
                Button(
                    onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$supportPhone"))) }
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = crimson, contentColor = Color.White),
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) {
                    EmiIcon(EmiIconKind.PHONE, Color.White, 18.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Call Company Support ($supportPhone)", style = MaterialTheme.typography.labelLarge)
                }
            }

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Emergency Call (112 / 100 / 108)", style = MaterialTheme.typography.labelSmall, color = mutedText)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    listOf("112" to "Emergency", "100" to "Police", "108" to "Ambulance").forEach { (num, label) ->
                        OutlinedButton(
                            onClick = {
                                runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$num"))) }
                            },
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, crimson.copy(alpha = 0.25f)),
                            colors = ButtonDefaults.outlinedButtonColors(containerColor = cardBg),
                            contentPadding = PaddingValues(vertical = 8.dp, horizontal = 4.dp),
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 50.dp),
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(num, style = MaterialTheme.typography.titleSmall, color = crimson)
                                Text(label, style = MaterialTheme.typography.labelSmall, color = mutedText)
                            }
                        }
                    }
                }
            }
        }
    }
}