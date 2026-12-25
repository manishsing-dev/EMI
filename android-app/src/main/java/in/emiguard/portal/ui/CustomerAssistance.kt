package `in`.emiguard.portal.ui

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

private val ASSISTANCE_FAQS = listOf(
    "I already paid — why hasn't my balance updated?" to
        "UPI and cash payments are confirmed by your shop. Tap Refresh on the Home screen after the shop records your receipt.",
    "Why are notifications recommended?" to
        "Payment due reminders and sync confirmations help you avoid late charges or device restrictions.",
    "Can EMIGuard see my photos, chats, or contacts?" to
        "No. EMIGuard never reads contacts, photos, SMS, call logs, or personal files.",
    "What happens when my last EMI is paid?" to
        "Once your balance reaches ₹0 and the shop confirms completion, your phone automatically releases from EMI management.",
)

@Composable
internal fun CustomerAssistance(onRequestNotifications: () -> Unit) {
    val context = LocalContext.current
    val cm = remember(context) { context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager }
    val nm = remember(context) { context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager }

    var isOnline by remember { mutableStateOf(checkOnline(cm)) }
    var notifEnabled by remember { mutableStateOf(nm?.areNotificationsEnabled() == true) }
    var expandedIndex by remember { mutableIntStateOf(-1) }

    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth().animateContentSize(),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primaryContainer),
                        contentAlignment = Alignment.Center,
                    ) {
                        EmiIcon(EmiIconKind.HELP, MaterialTheme.colorScheme.onPrimaryContainer, 18.dp)
                    }
                    Column {
                        Text("Quick assistance", style = MaterialTheme.typography.titleSmall)
                        Text("Live checks & common answers", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                TextButton(
                    onClick = {
                        isOnline = checkOnline(cm)
                        notifEnabled = nm?.areNotificationsEnabled() == true
                    },
                ) {
                    Text("Recheck")
                }
            }

            // Live 2-chip health strip
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistanceStatusTile(
                    modifier = Modifier.weight(1f),
                    label = "Internet",
                    status = if (isOnline) "Connected" else "Offline",
                    ok = isOnline,
                    onClick = {
                        runCatching {
                            context.startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        }
                    },
                )
                AssistanceStatusTile(
                    modifier = Modifier.weight(1f),
                    label = "Alerts",
                    status = if (notifEnabled) "Enabled" else "Turn on",
                    ok = notifEnabled,
                    onClick = {
                        if (!notifEnabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            onRequestNotifications()
                        } else {
                            runCatching {
                                context.startActivity(
                                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                                )
                            }
                        }
                    },
                )
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            // Expandable FAQ rows
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ASSISTANCE_FAQS.forEachIndexed { idx, (question, answer) ->
                    val open = expandedIndex == idx
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.sm),
                        color = if (open) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(EmiRadius.sm))
                            .clickable { expandedIndex = if (open) -1 else idx },
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(question, style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f).padding(end = 8.dp))
                                EmiIcon(EmiIconKind.CHEVRON, MaterialTheme.colorScheme.onSurfaceVariant, 14.dp)
                            }
                            AnimatedVisibility(visible = open) {
                                Text(answer, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }

            // App Settings shortcut
            OutlinedButton(
                onClick = {
                    runCatching {
                        context.startActivity(
                            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                        )
                    }
                },
                shape = RoundedCornerShape(EmiRadius.md),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 44.dp),
            ) {
                EmiIcon(EmiIconKind.SETTINGS, MaterialTheme.colorScheme.onSurface, 16.dp)
                Spacer(Modifier.width(8.dp))
                Text("Open Android app permissions")
            }
        }
    }
}

@Composable
private fun AssistanceStatusTile(
    modifier: Modifier,
    label: String,
    status: String,
    ok: Boolean,
    onClick: () -> Unit,
) {
    val bg = if (ok) EmiGeneratedTokens.Light.successSoft else EmiGeneratedTokens.Light.warningSoft
    val fg = if (ok) EmiGeneratedTokens.Light.success else EmiGeneratedTokens.Light.warning
    Surface(
        modifier = modifier.clip(RoundedCornerShape(EmiRadius.md)).clickable(onClick = onClick),
        shape = RoundedCornerShape(EmiRadius.md),
        color = bg,
        border = BorderStroke(1.dp, fg.copy(alpha = 0.25f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            EmiIcon(if (ok) EmiIconKind.CHECK else EmiIconKind.WARNING, fg, 15.dp)
            Column {
                Text(label, style = MaterialTheme.typography.labelSmall, color = fg.copy(alpha = 0.85f))
                Text(status, style = MaterialTheme.typography.labelLarge, color = fg)
            }
        }
    }
}

private fun checkOnline(cm: ConnectivityManager?): Boolean {
    val caps = cm?.getNetworkCapabilities(cm.activeNetwork) ?: return false
    return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
}