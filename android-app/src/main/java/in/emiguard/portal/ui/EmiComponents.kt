package `in`.emiguard.portal.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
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
    PAYMENTS("Payments", EmiIconKind.PAYMENTS),
    DEVICE("My Device", EmiIconKind.DEVICE),
    SUPPORT("Support", EmiIconKind.HELP),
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
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = EmiSpacing.xs)) {
        val stacked = maxWidth < 350.dp || LocalDensity.current.fontScale > 1.25f
        val identity: @Composable (Modifier) -> Unit = { identityModifier ->
            Column(modifier = identityModifier) {

                Text(
                    text = greeting,
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = shopName,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        val controls: @Composable () -> Unit = {
            Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.xs), verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(EmiSpacing.minTouchTarget)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(1.dp, tokens.border, CircleShape)
                        .clickable(enabled = !busy, role = Role.Button, onClick = onRefresh)
                        .semantics { contentDescription = "Refresh account" },
                    contentAlignment = Alignment.Center,
                ) {
                    if (busy) CircularProgressIndicator(strokeWidth = 2.dp, color = tokens.brandAccent, modifier = Modifier.size(18.dp))
                    else EmiIcon(EmiIconKind.REFRESH, MaterialTheme.colorScheme.onSurface, 18.dp)
                }
                Box(
                    modifier = Modifier
                        .size(EmiSpacing.minTouchTarget)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(1.dp, tokens.border, CircleShape)
                        .clickable(role = Role.Button, onClick = onOpenNotifications)
                        .semantics { contentDescription = "Notifications" },
                    contentAlignment = Alignment.Center,
                ) {
                    EmiIcon(EmiIconKind.BELL, MaterialTheme.colorScheme.onSurface, 18.dp)
                    if (hasAlerts) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(9.dp)
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(tokens.brandAccent),
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .size(EmiSpacing.minTouchTarget)
                        .clip(CircleShape)
                        .background(Brush.linearGradient(listOf(tokens.hero, tokens.heroEnd)))
                        .border(1.5.dp, tokens.brandAccent.copy(alpha = 0.45f), CircleShape)
                        .clickable(role = Role.Button, onClick = onOpenProfile)
                        .semantics { contentDescription = "Open profile" },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(initials, style = MaterialTheme.typography.labelLarge, color = tokens.onHero)
                }
            }
        }
        if (stacked) {
            Column(verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs)) {
                identity(Modifier.fillMaxWidth())
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { controls() }
            }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                identity(Modifier.weight(1f))
                controls()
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
    Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 2.dp) {
        Column {
            HorizontalDivider(color = tokens.border, thickness = 0.8.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .selectableGroup()
                    .padding(horizontal = EmiSpacing.sm, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EmiNavTab.entries.forEach { tab ->
                    val selected = tab == active
                    val tint by animateColorAsState(
                        targetValue = if (selected) tokens.brandAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                        animationSpec = tween(180),
                        label = "nav-tint",
                    )
                    val pillBg by animateColorAsState(
                        targetValue = if (selected) tokens.brandSoft else Color.Transparent,
                        animationSpec = tween(180),
                        label = "nav-pill",
                    )
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 52.dp)
                            .clip(RoundedCornerShape(EmiRadius.md))
                            .selectable(selected = selected, role = Role.Tab, onClick = { onSelect(tab) })
                            .padding(vertical = 4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(56.dp)
                                .height(30.dp)
                                .clip(RoundedCornerShape(EmiRadius.pill))
                                .background(pillBg),
                            contentAlignment = Alignment.Center,
                        ) {
                            EmiIcon(tab.icon, tint, 20.dp, filled = selected)
                        }
                        Text(
                            text = tab.label,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = tint,
                            maxLines = 2,
                            textAlign = TextAlign.Center,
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
    Surface(
        shape = RoundedCornerShape(EmiRadius.pill),
        color = bg,
        border = BorderStroke(0.75.dp, fg.copy(alpha = 0.22f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            EmiIcon(icon, fg, 12.dp)
            Text(label, style = MaterialTheme.typography.labelSmall, color = fg)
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
    val animatedProgress by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = tween(450),
        label = "emi-progress",
    )
    Surface(
        modifier = Modifier.fillMaxWidth().animateContentSize(tween(220)),
        shape = RoundedCornerShape(EmiRadius.xl),
        color = Color.Transparent,
        border = BorderStroke(1.dp, tokens.onHero.copy(alpha = 0.08f)),
    ) {
        Column(
            modifier = Modifier
                .background(Brush.linearGradient(listOf(tokens.hero, tokens.heroEnd)))
                .padding(EmiSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(EmiRadius.pill),
                    color = tokens.onHero.copy(alpha = 0.12f),
                    modifier = Modifier.weight(1f, fill = false),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        EmiIcon(EmiIconKind.DEVICE, tokens.onHero, 13.dp)
                        Text(
                            deviceName,
                            style = MaterialTheme.typography.labelMedium,
                            color = tokens.onHero,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                Surface(
                    shape = RoundedCornerShape(EmiRadius.pill),
                    color = if (progress >= 1f) tokens.success.copy(alpha = 0.24f) else tokens.brandAccent.copy(alpha = 0.22f),
                ) {
                    Text(
                        "${(progress * 100).toInt()}% paid",
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = tokens.onHero,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Outstanding balance", style = MaterialTheme.typography.labelMedium, color = tokens.heroMuted)
                Text(balanceText, style = MaterialTheme.typography.headlineLarge, color = tokens.onHero)
            }

            LinearProgressIndicator(
                progress = { animatedProgress },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(EmiRadius.pill)),
                color = tokens.onHero,
                trackColor = tokens.onHero.copy(alpha = 0.16f),
            )

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(paidSummary, style = MaterialTheme.typography.bodySmall, color = tokens.heroMuted)
                if (nextDueText != null && nextDueDate != null) {
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.sm),
                        color = tokens.onHero.copy(alpha = 0.08f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = EmiSpacing.sm),
                            verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs),
                        ) {
                            Text("Next installment", style = MaterialTheme.typography.labelMedium, color = tokens.heroMuted)
                            Text("$nextDueText · $nextDueDate", style = MaterialTheme.typography.labelLarge, color = tokens.onHero)
                        }
                    }
                }
            }

            if (primaryActionLabel != null) {
                Button(
                    onClick = onPrimaryAction,
                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 50.dp),
                    shape = RoundedCornerShape(EmiRadius.md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                ) {
                    EmiIcon(EmiIconKind.UPI, MaterialTheme.colorScheme.onPrimary, 17.dp)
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
    val animatedProgress by animateFloatAsState(progress.coerceIn(0f, 1f), tween(450), label = "card-progress")
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, tokens.border),
    ) {
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Repayment progress", style = MaterialTheme.typography.titleSmall)
                Surface(shape = RoundedCornerShape(EmiRadius.pill), color = tokens.successSoft) {
                    Text(
                        "$completedCount of $totalCount EMIs",
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = tokens.success,
                    )
                }
            }
            LinearProgressIndicator(
                progress = { animatedProgress },
                modifier = Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(EmiRadius.pill)),
                color = tokens.success,
                trackColor = tokens.subtleSurface,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                Column(Modifier.weight(1f)) {
                    Text("Total", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(totalText, style = MaterialTheme.typography.titleSmall)
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Paid", style = MaterialTheme.typography.labelSmall, color = tokens.success)
                    Text(paidText, style = MaterialTheme.typography.titleSmall, color = tokens.success)
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                    Text("Remaining", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(remainingText, style = MaterialTheme.typography.titleSmall)
                }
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
        border = BorderStroke(
            width = if (item.isNextDue) 1.25.dp else 1.dp,
            color = if (item.isNextDue) tokens.brandAccent.copy(alpha = 0.5f) else tokens.border,
        ),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(
                        when {
                            item.isPaid -> tokens.successSoft
                            item.isNextDue -> tokens.brandAccent
                            else -> tokens.subtleSurface
                        },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                if (item.isPaid) EmiIcon(EmiIconKind.CHECK, tokens.success, 17.dp)
                else Text(
                    "${item.seq}",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (item.isNextDue) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("EMI #${item.seq}", style = MaterialTheme.typography.titleSmall)
                    if (item.isNextDue) {
                        Surface(shape = RoundedCornerShape(EmiRadius.pill), color = tokens.brandAccent.copy(alpha = 0.16f)) {
                            Text(
                                "NEXT DUE",
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                                style = MaterialTheme.typography.labelSmall,
                                color = tokens.brandBright,
                            )
                        }
                    }
                }
                Text(
                    text = when {
                        item.isPaid -> "Paid in full"
                        item.isNextDue -> "${EmiFormat.inr(item.remainingPaise)} remaining"
                        else -> "Scheduled · ${EmiFormat.inr(item.remainingPaise)} left"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = when {
                        item.isPaid -> tokens.success
                        item.isNextDue -> tokens.brandBright
                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(EmiFormat.inr(item.amountPaise), style = MaterialTheme.typography.titleSmall)
                Text(item.day, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(amountText, style = MaterialTheme.typography.titleMedium)
                Text("$day · $reference · $statusLabel", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3)
            }
            OutlinedButton(
                onClick = onReceipt,
                enabled = enabled,
                shape = RoundedCornerShape(EmiRadius.pill),
                border = BorderStroke(1.dp, tokens.border),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget),
            ) {
                EmiIcon(EmiIconKind.DOC, MaterialTheme.colorScheme.onSurface, 14.dp)
                Spacer(Modifier.width(5.dp))
                Text("Receipt", style = MaterialTheme.typography.labelMedium)
            }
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
                    Column(modifier = Modifier.weight(1f)) {
                        Text(model, style = MaterialTheme.typography.titleMedium)
                        Text("Agreement #$agreementRef", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            EmiStatusIndicator(statusLabel, statusTone, tokens)
            HorizontalDivider(color = tokens.border, thickness = 0.75.dp)
            Text(modeLabel, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text("Last synced · $lastSyncText", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
internal fun EmiPrimaryButton(
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    busy: Boolean = false,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = modifier.defaultMinSize(minHeight = 48.dp),
        shape = RoundedCornerShape(EmiRadius.md),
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
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(topStart = EmiRadius.xl, topEnd = EmiRadius.xl),
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = EmiSpacing.lg)
                .padding(bottom = EmiSpacing.xl),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.md),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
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
            Box(modifier = Modifier.size(52.dp).clip(CircleShape).background(tokens.subtleSurface), contentAlignment = Alignment.Center) {
                EmiIcon(icon, MaterialTheme.colorScheme.onSurfaceVariant, 22.dp)
            }
            Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
            Text(
                body,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
            if (actionLabel != null && onAction != null) {
                Spacer(Modifier.height(4.dp))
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
        Column(
            modifier = Modifier.padding(EmiSpacing.md),
            verticalArrangement = Arrangement.spacedBy(EmiSpacing.xs),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm), verticalAlignment = Alignment.Top) {
                EmiIcon(EmiIconKind.WARNING, tokens.danger, 18.dp)
                Text(message, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = tokens.danger)
            }
            if (onRetry != null) {
                TextButton(onClick = onRetry, modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget)) {
                    Text(retryLabel, color = tokens.danger)
                }
            }
        }
    }
}

@Composable
internal fun EmiSkeleton(modifier: Modifier = Modifier, tokens: EmiSemanticColors) {
    val brush = emiShimmerBrush(tokens.subtleSurface)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(EmiRadius.lg))
            .background(brush),
    )
}

@Composable
internal fun EmiSectionHeader(
    title: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).semantics { heading() })
        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction, modifier = Modifier.heightIn(min = EmiSpacing.minTouchTarget)) {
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
        Column(modifier = Modifier.padding(EmiSpacing.lg), verticalArrangement = Arrangement.spacedBy(EmiSpacing.md)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                Box(
                    modifier = Modifier.size(34.dp).clip(CircleShape).background(tokens.successSoft),
                    contentAlignment = Alignment.Center,
                ) {
                    EmiIcon(EmiIconKind.SHIELD, tokens.success, 18.dp, filled = true)
                }
                Column {
                    Text("Shop & Grievance Support", style = MaterialTheme.typography.titleSmall)
                    if (groName.isNotEmpty()) {
                        Text(groName, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (groPhone.isNotEmpty() || groEmail.isNotEmpty()) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                    if (groPhone.isNotEmpty()) {
                        Button(
                            onClick = { onCall(groPhone) },
                            shape = RoundedCornerShape(EmiRadius.md),
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 46.dp),
                        ) {
                            EmiIcon(EmiIconKind.PHONE, MaterialTheme.colorScheme.onPrimary, 16.dp)
                            Spacer(Modifier.width(6.dp))
                            Text("Call Shop")
                        }
                    }
                    if (groEmail.isNotEmpty()) {
                        OutlinedButton(
                            onClick = { onEmail(groEmail) },
                            shape = RoundedCornerShape(EmiRadius.md),
                            border = BorderStroke(1.dp, tokens.border),
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 46.dp),
                        ) {
                            EmiIcon(EmiIconKind.MAIL, MaterialTheme.colorScheme.onSurface, 16.dp)
                            Spacer(Modifier.width(6.dp))
                            Text("Email")
                        }
                    }
                }
            }
            HorizontalDivider(color = tokens.border)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Always-on emergency numbers", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(EmiSpacing.sm)) {
                    listOf("112" to "Emergency", "100" to "Police", "108" to "Ambulance").forEach { (num, label) ->
                        OutlinedButton(
                            modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                            shape = RoundedCornerShape(EmiRadius.md),
                            border = BorderStroke(1.dp, tokens.danger.copy(alpha = 0.28f)),
                            contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp),
                            onClick = { onEmergencyDial(num) },
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(num, style = MaterialTheme.typography.labelLarge, color = tokens.danger)
                                Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}