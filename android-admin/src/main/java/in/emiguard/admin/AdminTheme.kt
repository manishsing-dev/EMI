package `in`.emiguard.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlin.math.abs

private val Gold = Color(0xFFF3CB82)
private val Ink = Color(0xFF252017)
private val Dark = darkColorScheme(
    primary = Gold, onPrimary = Ink, primaryContainer = Color(0xFF4C3820), onPrimaryContainer = Color(0xFFFFDDA3),
    background = Color(0xFF171613), surface = Color(0xFF1E1C18), onSurface = Color(0xFFF2EAE0),
    surfaceContainer = Color(0xFF26231E), surfaceContainerHigh = Color(0xFF302C26),
    onSurfaceVariant = Color(0xFFD2C6B6), outline = Color(0xFF9A8C7B), outlineVariant = Color(0xFF51483D),
)
private val Light = lightColorScheme(
    primary = Color(0xFF795412), onPrimary = Color.White, primaryContainer = Color(0xFFFFE3AF),
    onPrimaryContainer = Color(0xFF332104), background = Color(0xFFF8F5EF), surface = Color(0xFFFFFCF7),
    onSurface = Color(0xFF251F17), surfaceContainer = Color(0xFFF1EBDF), surfaceContainerHigh = Color(0xFFECE3D5),
    onSurfaceVariant = Color(0xFF645949), outline = Color(0xFF837766), outlineVariant = Color(0xFFDED2C2),
)
private val Base = Typography()
private val AdminTypography = Base.copy(
    displaySmall = Base.displaySmall.copy(fontWeight = FontWeight.SemiBold),
    headlineMedium = Base.headlineMedium.copy(fontWeight = FontWeight.SemiBold),
    headlineSmall = Base.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
    titleLarge = Base.titleLarge.copy(fontWeight = FontWeight.SemiBold),
    titleMedium = Base.titleMedium.copy(fontWeight = FontWeight.SemiBold),
    labelLarge = Base.labelLarge.copy(fontWeight = FontWeight.SemiBold),
)

@Composable
internal fun AdminTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) Dark else Light,
        typography = AdminTypography,
        shapes = Shapes(small = RoundedCornerShape(10.dp), medium = RoundedCornerShape(14.dp),
            large = RoundedCornerShape(20.dp), extraLarge = RoundedCornerShape(28.dp)),
        content = content,
    )
}

@Composable
internal fun BrandHeader(subtitle: String) {
    Surface(color = Ink, contentColor = Color(0xFFFFF5E2), shape = MaterialTheme.shapes.extraLarge) {
        Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Surface(color = Color(0xFF493721), shape = MaterialTheme.shapes.medium) {
                BrandMark(Modifier.size(62.dp).padding(2.dp))
            }
            Text("EMIGuard Admin", style = MaterialTheme.typography.headlineMedium)
            Text(subtitle, style = MaterialTheme.typography.bodyLarge, color = Color(0xFFE0CDB1))
        }
    }
}

@Composable
internal fun BrandMark(modifier: Modifier = Modifier) {
    Icon(painterResource(R.drawable.emiguard_mark), contentDescription = null, modifier = modifier, tint = Color.Unspecified)
}

@Composable
internal fun StatusMessage(message: String, error: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    Surface(
        color = if (error) colors.errorContainer else colors.surfaceContainer,
        contentColor = if (error) colors.onErrorContainer else colors.onSurfaceVariant,
        shape = MaterialTheme.shapes.medium,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
            Icon(Icons.Default.Info, contentDescription = null, modifier = Modifier.size(20.dp))
            Text(message, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
internal fun BalanceCard(label: String, value: String, supporting: String? = null) {
    Surface(color = Ink, contentColor = Color(0xFFFFF5E2), shape = MaterialTheme.shapes.extraLarge) {
        Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(label, color = Gold, style = MaterialTheme.typography.labelLarge)
            Text(value, style = MaterialTheme.typography.displaySmall)
            supporting?.let { Text(it, color = Color(0xFFE0CDB1), style = MaterialTheme.typography.bodyMedium) }
        }
    }
}

@Composable
internal fun PortfolioMetrics(agreements: List<Agreement>, openCollections: () -> Unit) {
    val overdue = agreements.count { it.dpd > 0 }
    val overdueColor = if (overdue > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Metric("Active", agreements.count { it.balance > 0 }, Modifier.weight(1f))
        Metric("Overdue", overdue, Modifier.weight(1f), overdueColor, openCollections)
        Metric("Settled", agreements.count { it.balance == 0L }, Modifier.weight(1f))
    }
}

@Composable
private fun Metric(label: String, count: Int, modifier: Modifier, valueColor: Color = MaterialTheme.colorScheme.onSurface,
                   action: (() -> Unit)? = null) {
    val content: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(count.toString(), style = MaterialTheme.typography.titleLarge, color = valueColor)
            Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    if (action == null) OutlinedCard(modifier = modifier, content = { content() })
    else OutlinedCard(onClick = action, modifier = modifier, content = { content() })
}

@Composable
internal fun CollectionsChart(today: LocalDate, receipts: List<Receipt>) {
    val days = remember(today) { (6L downTo 0L).map { today.minusDays(it) } }
    val totals = remember(days, receipts) {
        val byDay = receipts.groupingBy(Receipt::date).fold(0L) { total, receipt -> total + receipt.amount }
        days.map { byDay[it] ?: 0L }
    }
    var selected by rememberSaveable(today.toString()) { mutableIntStateOf(6) }
    val formatter = remember { DateTimeFormatter.ofPattern("d MMM") }
    val label = days[selected].format(formatter)
    val max = totals.maxOf { abs(it.toDouble()) }.coerceAtLeast(1.0)
    val colors = MaterialTheme.colorScheme
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Net collections", style = MaterialTheme.typography.titleMedium)
            Text("${money(totals[selected])}  ·  $label", style = MaterialTheme.typography.titleLarge)
            Text("Last 7 days", style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
            Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                days.forEachIndexed { index, day ->
                    val amount = totals[index]
                    val barColor = when {
                        amount < 0 -> colors.error
                        index == selected -> colors.primary
                        else -> colors.outline
                    }
                    val height = (abs(amount.toDouble()) / max * 44).dp
                    Column(
                        Modifier.weight(1f).selectable(index == selected, role = Role.Tab, onClick = { selected = index })
                            .semantics { contentDescription = "${day.format(formatter)}, ${money(amount)}" },
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(Modifier.fillMaxWidth().height(92.dp), contentAlignment = Alignment.Center) {
                            HorizontalDivider(color = colors.outlineVariant)
                            if (amount != 0L) {
                                Box(Modifier.offset(y = if (amount > 0) -height / 2 else height / 2)
                                    .width(14.dp).height(height).background(barColor, RoundedCornerShape(4.dp)))
                            }
                        }
                        Text(day.dayOfMonth.toString(), modifier = Modifier.padding(bottom = 5.dp),
                            style = MaterialTheme.typography.labelSmall,
                            color = if (index == selected) colors.primary else colors.onSurfaceVariant)
                    }
                }
            }
        }
    }
}
