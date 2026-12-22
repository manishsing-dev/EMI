package `in`.emiguard.portal.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

internal enum class EmiNavTab(val label: String, val icon: EmiIconKind) {
    HOME("Home", EmiIconKind.HOME),
    EMI("EMI", EmiIconKind.EMI),
    PAYMENTS("Payments", EmiIconKind.PAYMENTS),
    DEVICE("My Device", EmiIconKind.DEVICE),
    PROFILE("Profile", EmiIconKind.PROFILE),
}

internal enum class EmiBadgeTone { SUCCESS, WARNING, DANGER, INFO, NEUTRAL }

@Composable
internal fun EmiTopBar(
    greeting: String,
    shopName: String,
    initials: String,
    busy: Boolean,
    hasAlerts: Boolean,
    tokens: EmiSemanticColors,
    onRefresh: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = EmiSpacing.xs),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = EmiSpacing.sm)) {
            Text(
                text = greeting,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = shopName,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm), verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable(enabled = !busy, onClick = onRefresh)
                    .semantics { contentDescription = "Refresh account" },
                contentAlignment = Alignment.Center,
            ) {
                if (busy) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                else EmiIcon(EmiIconKind.REFRESH, MaterialTheme.colorScheme.onSurface, 19.dp)
            }
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable(onClick = onOpenNotifications)
                    .semantics { contentDescription = "Notifications" },
                contentAlignment = Alignment.Center,
            ) {
                EmiIcon(EmiIconKind.BELL, MaterialTheme.colorScheme.onSurface, 19.dp)
                if (hasAlerts) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(11.dp)
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(tokens.brandAccent),
                    )
                }
            }
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(tokens.hero)
                    .clickable(onClick = onOpenProfile)
                    .semantics { contentDescription = "Open profile" },
                contentAlignment = Alignment.Center,
            ) {
                Text(initials, style = MaterialTheme.typography.labelLarge, color = tokens.onHero)
            }
        }
    }
}

@Composable
internal fun EmiBottomNavigation(
    active: EmiNavTab,
    tokens: EmiSemanticColors,
    onSelect: (EmiNavTab) -> Unit,
) {
    Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = 4.dp) {
        Column {
            HorizontalDivider(color = tokens.border, thickness = 0.8.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = EmiSpacing.xs, vertical = EmiSpacing.xs),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EmiNavTab.entries.forEach { tab ->
                    val selected = tab == active
                    val tint = if (selected) tokens.brandAccent else MaterialTheme.colorScheme.onSurfaceVariant
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 48.dp)
                            .clip(RoundedCornerShape(EmiRadius.sm))
                            .clickable { onSelect(tab) }
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        EmiIcon(tab.icon, tint, 20.dp, filled = selected)
                        Text(
                            text = tab.label,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = tint,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun EmiStatusIndicator(
    label: String,
    tone: EmiBadgeTone,
    tokens: EmiSemanticColors,
) {
    val (bg, fg, icon) = when (tone) {
        EmiBadgeTone.SUCCESS -> Triple(tokens.successSoft, tokens.success, EmiIconKind.CHECK)
        EmiBadgeTone.WARNING -> Triple(tokens.warningSoft, tokens.warning, EmiIconKind.WARNING)
        EmiBadgeTone.DANGER -> Triple(tokens.dangerSoft, tokens.danger, EmiIconKind.WARNING)
        EmiBadgeTone.INFO -> Triple(tokens.infoSoft, tokens.info, EmiIconKind.INFO)
        EmiBadgeTone.NEUTRAL -> Triple(tokens.subtleSurface, MaterialTheme.colorScheme.onSurfaceVariant, EmiIconKind.INFO)
    }
    Surface(shape = RoundedCornerShape(EmiRadius.pill), color = bg) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            EmiIcon(icon, fg, 13.dp)
            Text(label, style = MaterialTheme.typography.labelSmall, color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
internal fun EmiBalanceCard(
    deviceName: String,
    balanceText: String,
    nextDueText: String?,
    nextDueDate: String?,
    progress: Float,
    paidSummary: String,
    primaryActionLabel: String?,
    tokens: EmiSemanticColors,
    onPrimaryAction: () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth().animateContentSize(tween(200)),
        shape = RoundedCornerShape(EmiRadius.xl),
        color = tokens.hero,
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.xl), verticalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(shape = RoundedCornerShape(EmiRadius.pill), color = tokens.onHero.copy(alpha = 0.14f)) {
                    Text(
                        deviceName,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                        style = MaterialTheme.typography.labelMedium,
                        color = tokens.onHero,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text("${(progress * 100).toInt()}% paid", style = MaterialTheme.typography.labelMedium, color = tokens.heroMuted)
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Outstanding balance", style = MaterialTheme.typography.labelMedium, color = tokens.heroMuted)
                Text(balanceText, style = MaterialTheme.typography.headlineLarge, color = tokens.onHero)
            }
            LinearProgressIndicator(
                progress = { progress },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(EmiRadius.pill)),
                color = if (progress >= 1f) tokens.success else tokens.brandAccent,
                trackColor = tokens.onHero.copy(alpha = 0.2f),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(paidSummary, style = MaterialTheme.typography.bodySmall, color = tokens.heroMuted)
                    if (nextDueText != null && nextDueDate != null) {
                        Text("Next due: $nextDueText · $nextDueDate", style = MaterialTheme.typography.labelMedium, color = tokens.onHero)
                    }
                }
            }
            if (primaryActionLabel != null) {
                Button(
                    onClick = onPrimaryAction,
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    shape = RoundedCornerShape(EmiRadius.pill),
                    colors = ButtonDefaults.buttonColors(containerColor = tokens.brandAccent, contentColor = Color.White),
                ) {
                    EmiIcon(EmiIconKind.UPI, Color.White, 16.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(primaryActionLabel, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
internal fun EmiProgressCard(
    totalText: String,
    paidText: String,
    remainingText: String,
    completedCount: Int,
    totalCount: Int,
    progress: Float,
    tokens: EmiSemanticColors,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Repayment progress", style = MaterialTheme.typography.titleSmall)
                Text("$completedCount of $totalCount EMIs", style = MaterialTheme.typography.labelMedium, color = tokens.success)
            }
            LinearProgressIndicator(
                progress = { progress },
                modifier = Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(EmiRadius.pill)),
                color = tokens.success,
                trackColor = tokens.subtleSurface,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column { Text("Total", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant); Text(totalText, style = MaterialTheme.typography.titleSmall) }
                Column(horizontalAlignment = Alignment.CenterHorizontally) { Text("Paid", style = MaterialTheme.typography.labelSmall, color = tokens.success); Text(paidText, style = MaterialTheme.typography.titleSmall, color = tokens.success) }
                Column(horizontalAlignment = Alignment.End) { Text("Remaining", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant); Text(remainingText, style = MaterialTheme.typography.titleSmall) }
            }
        }
    }
}

@Composable
internal fun EmiInstallmentCard(
    item: InstallmentProgress,
    tokens: EmiSemanticColors,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.md),
        color = if (item.isNextDue) tokens.brandSoft else MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, if (item.isNextDue) tokens.brandAccent.copy(alpha = 0.45f) else tokens.border),
    ) {
        Row(
            modifier = Modifier.padding(EmiSpacing.md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(
                        when {
                            item.isPaid -> tokens.success
                            item.isNextDue -> tokens.brandAccent
                            else -> tokens.subtleSurface
                        },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                if (item.isPaid) EmiIcon(EmiIconKind.CHECK, Color.White, 16.dp)
                else Text("${item.seq}", style = MaterialTheme.typography.labelMedium, color = if (item.isNextDue) Color.White else MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text("EMI #${item.seq}", style = MaterialTheme.typography.titleSmall)
                Text(
                    text = when {
                        item.isPaid -> "Paid"
                        item.isNextDue -> "Next due · ${EmiFormat.inr(item.remainingPaise)} left"
                        else -> "Upcoming · ${EmiFormat.inr(item.remainingPaise)} left"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = when {
                        item.isPaid -> tokens.success
                        item.isNextDue -> tokens.brandAccent
                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(item.day, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(EmiFormat.inr(item.amountPaise), style = MaterialTheme.typography.titleSmall)
            }
        }
    }
}

@Composable
internal fun EmiPaymentCard(
    reference: String,
    day: String,
    amountText: String,
    statusLabel: String,
    enabled: Boolean,
    tokens: EmiSemanticColors,
    onReceipt: () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.md),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Row(
            modifier = Modifier.padding(EmiSpacing.md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Box(
                modifier = Modifier.size(40.dp).clip(CircleShape).background(tokens.successSoft),
                contentAlignment = Alignment.Center,
            ) { EmiIcon(EmiIconKind.CHECK, tokens.success, 18.dp) }
            Column(modifier = Modifier.weight(1f)) {
                Text(amountText, style = MaterialTheme.typography.titleMedium)
                Text("$day · $reference · $statusLabel", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            OutlinedButton(
                onClick = onReceipt,
                enabled = enabled,
                shape = RoundedCornerShape(EmiRadius.pill),
                border = BorderStroke(1.dp, tokens.border),
                modifier = Modifier.defaultMinSize(minHeight = 40.dp),
            ) { Text("Receipt", style = MaterialTheme.typography.labelMedium) }
        }
    }
}

@Composable
internal fun EmiDeviceCard(
    model: String,
    agreementRef: String,
    statusLabel: String,
    statusTone: EmiBadgeTone,
    lastSyncText: String,
    modeLabel: String,
    tokens: EmiSemanticColors,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm), modifier = Modifier.weight(1f)) {
                    Box(modifier = Modifier.size(42.dp).clip(RoundedCornerShape(EmiRadius.sm)).background(tokens.subtleSurface), contentAlignment = Alignment.Center) {
                        EmiIcon(EmiIconKind.DEVICE, MaterialTheme.colorScheme.onSurface, 22.dp)
                    }
                    Column {
                        Text(model, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("Agreement $agreementRef", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                EmiStatusIndicator(statusLabel, statusTone, tokens)
            }
            Text(modeLabel, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text("Last synced: $lastSyncText", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
internal fun EmiPrimaryButton(
    label: String,
    enabled: Boolean = true,
    busy: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = modifier.defaultMinSize(minHeight = 48.dp),
        shape = RoundedCornerShape(EmiRadius.pill),
    ) {
        if (busy) {
            CircularProgressIndicator(strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(label, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
internal fun EmiTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    isError: Boolean = false,
    supportingText: String? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        label = { Text(label) },
        singleLine = singleLine,
        enabled = enabled,
        isError = isError,
        supportingText = supportingText?.let { { Text(it) } },
        shape = RoundedCornerShape(EmiRadius.md),
        keyboardOptions = keyboardOptions,
        visualTransformation = visualTransformation,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EmiBottomSheet(
    title: String,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = EmiSpacing.xl).padding(bottom = EmiSpacing.xxl),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge)
            content()
        }
    }
}

@Composable
internal fun EmiEmptyState(
    title: String,
    body: String,
    icon: EmiIconKind = EmiIconKind.INFO,
    tokens: EmiSemanticColors,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(
            modifier = Modifier.padding(EmiSpacing.xxl),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
        ) {
            Box(modifier = Modifier.size(48.dp).clip(CircleShape).background(tokens.subtleSurface), contentAlignment = Alignment.Center) {
                EmiIcon(icon, MaterialTheme.colorScheme.onSurfaceVariant, 22.dp)
            }
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (actionLabel != null && onAction != null) {
                OutlinedButton(onClick = onAction, shape = RoundedCornerShape(EmiRadius.pill), modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                    Text(actionLabel)
                }
            }
        }
    }
}

@Composable
internal fun EmiErrorState(
    message: String,
    tokens: EmiSemanticColors,
    retryLabel: String = "Retry",
    onRetry: (() -> Unit)? = null,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.md),
        color = tokens.dangerSoft,
        border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.35f)),
    ) {
        Row(
            modifier = Modifier.padding(EmiSpacing.md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm),
        ) {
            EmiIcon(EmiIconKind.WARNING, tokens.danger, 18.dp)
            Text(message, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = tokens.danger)
            if (onRetry != null) {
                TextButton(onClick = onRetry, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                    Text(retryLabel, color = tokens.danger)
                }
            }
        }
    }
}

@Composable
internal fun EmiSkeleton(modifier: Modifier = Modifier, tokens: EmiSemanticColors) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(EmiRadius.md))
            .background(tokens.subtleSurface),
    )
}

@Composable
internal fun EmiSectionHeader(
    title: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                Text(actionLabel, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@Composable
internal fun EmiSupportCard(
    groName: String,
    groPhone: String,
    groEmail: String,
    tokens: EmiSemanticColors,
    onCall: (String) -> Unit,
    onEmail: (String) -> Unit,
    onEmergencyDial: (String) -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                EmiIcon(EmiIconKind.SHIELD, tokens.success, 18.dp)
                Text("Shop & Grievance Support", style = MaterialTheme.typography.titleSmall)
            }
            if (groName.isNotEmpty()) Text(groName, style = MaterialTheme.typography.bodyMedium)
            if (groPhone.isNotEmpty() || groEmail.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                    if (groPhone.isNotEmpty()) {
                        OutlinedButton(onClick = { onCall(groPhone) }, shape = RoundedCornerShape(EmiRadius.pill), modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                            EmiIcon(EmiIconKind.PHONE, MaterialTheme.colorScheme.onSurface, 16.dp)
                            Spacer(Modifier.width(6.dp))
                            Text("Call")
                        }
                    }
                    if (groEmail.isNotEmpty()) {
                        OutlinedButton(onClick = { onEmail(groEmail) }, shape = RoundedCornerShape(EmiRadius.pill), modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
                            EmiIcon(EmiIconKind.MAIL, MaterialTheme.colorScheme.onSurface, 16.dp)
                            Spacer(Modifier.width(6.dp))
                            Text("Email")
                        }
                    }
                }
            }
            HorizontalDivider(color = tokens.border)
            Text("Always-on emergency numbers", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                listOf("112", "100", "108").forEach { num ->
                    OutlinedButton(
                        modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                        shape = RoundedCornerShape(EmiRadius.pill),
                        border = BorderStroke(1.dp, tokens.border),
                        onClick = { onEmergencyDial(num) },
                    ) { Text(num, style = MaterialTheme.typography.labelLarge) }
                }
            }
        }
    }
}
