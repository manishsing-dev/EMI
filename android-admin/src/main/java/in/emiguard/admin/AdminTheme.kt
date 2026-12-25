package `in`.emiguard.admin

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.math.BigDecimal
import java.text.NumberFormat
import java.util.Locale

internal object AdminSpacing {
    val xs = 4.dp
    val sm = 8.dp
    val md = 12.dp
    val lg = 16.dp
    val xl = 20.dp
    val xxl = 24.dp
}

internal object AdminRadius {
    val sm = 10.dp
    val md = 14.dp
    val lg = 18.dp
    val xl = 24.dp
    val pill = 999.dp
}

@Immutable
internal data class AdminSemanticColors(
    val commandHeader: Color,
    val onCommandHeader: Color,
    val commandMuted: Color,
    val brandAccent: Color,
    val brandSoft: Color,
    val dealerTeal: Color,
    val dealerTealSoft: Color,
    val border: Color,
    val subtleSurface: Color,
    val success: Color,
    val successSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    val danger: Color,
    val dangerSoft: Color,
)

private val AdminLightTokens = AdminSemanticColors(
    commandHeader = Color(0xFF0F172A),
    onCommandHeader = Color(0xFFF8FAFC),
    commandMuted = Color(0xFF94A3B8),
    brandAccent = Color(0xFFE8590C),
    brandSoft = Color(0xFFFFF4EC),
    dealerTeal = Color(0xFF0D9488),
    dealerTealSoft = Color(0xFFECFDF5),
    border = Color(0xFFE2E8F0),
    subtleSurface = Color(0xFFF1F5F9),
    success = Color(0xFF059669),
    successSoft = Color(0xFFECFDF5),
    warning = Color(0xFFD97706),
    warningSoft = Color(0xFFFFFBEB),
    danger = Color(0xFFDC2626),
    dangerSoft = Color(0xFFFEF2F2),
)

private val AdminDarkTokens = AdminSemanticColors(
    commandHeader = Color(0xFF0B1120),
    onCommandHeader = Color(0xFFF8FAFC),
    commandMuted = Color(0xFF94A3B8),
    brandAccent = Color(0xFFFF9254),
    brandSoft = Color(0xFF3A2215),
    dealerTeal = Color(0xFF2DD4BF),
    dealerTealSoft = Color(0xFF132E2B),
    border = Color(0xFF273244),
    subtleSurface = Color(0xFF1E293B),
    success = Color(0xFF34D399),
    successSoft = Color(0xFF112E24),
    warning = Color(0xFFFBBF24),
    warningSoft = Color(0xFF332611),
    danger = Color(0xFFF87171),
    dangerSoft = Color(0xFF3A1A1A),
)

private val AdminLightScheme = lightColorScheme(
    primary = Color(0xFF0F172A),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE2E8F0),
    onPrimaryContainer = Color(0xFF0F172A),
    secondary = Color(0xFF0D9488),
    onSecondary = Color.White,
    tertiary = Color(0xFFE8590C),
    onTertiary = Color.White,
    background = Color(0xFFF4F6F9),
    onBackground = Color(0xFF0F172A),
    surface = Color.White,
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFF1F5F9),
    onSurfaceVariant = Color(0xFF475569),
    outline = Color(0xFFCBD5E1),
    outlineVariant = Color(0xFFE2E8F0),
    error = Color(0xFFDC2626),
    errorContainer = Color(0xFFFEF2F2),
    onErrorContainer = Color(0xFFB91C1C),
)

private val AdminDarkScheme = darkColorScheme(
    primary = Color(0xFF2DD4BF),
    onPrimary = Color(0xFF042F2E),
    primaryContainer = Color(0xFF132E2B),
    onPrimaryContainer = Color(0xFF99F6E4),
    secondary = Color(0xFFFF9254),
    onSecondary = Color(0xFF2C1004),
    background = Color(0xFF0F172A),
    onBackground = Color(0xFFF8FAFC),
    surface = Color(0xFF182234),
    onSurface = Color(0xFFF8FAFC),
    surfaceVariant = Color(0xFF1E293B),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF334155),
    outlineVariant = Color(0xFF273244),
    error = Color(0xFFF87171),
    errorContainer = Color(0xFF3A1A1A),
    onErrorContainer = Color(0xFFFCA5A5),
)

private val AdminTypography = Typography(
    headlineLarge = TextStyle(fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp, fontFeatureSettings = "tnum"),
    headlineMedium = TextStyle(fontSize = 22.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.25).sp, fontFeatureSettings = "tnum"),
    titleLarge = TextStyle(fontSize = 18.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = "tnum"),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 15.sp, fontWeight = FontWeight.Medium),
)

@Composable
internal fun adminTokens(dark: Boolean = isSystemInDarkTheme()): AdminSemanticColors =
    if (dark) AdminDarkTokens else AdminLightTokens

@Composable
internal fun AdminTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) AdminDarkScheme else AdminLightScheme,
        typography = AdminTypography,
        shapes = Shapes(
            small = RoundedCornerShape(AdminRadius.sm),
            medium = RoundedCornerShape(AdminRadius.md),
            large = RoundedCornerShape(AdminRadius.lg),
            extraLarge = RoundedCornerShape(AdminRadius.xl),
        ),
        content = content,
    )
}

internal fun formatAdminInr(paise: Long): String =
    NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
        .format(BigDecimal.valueOf(paise).movePointLeft(2))

internal enum class AdminIconKind {
    SEARCH, PLUS, REFRESH, LOCK, UNLOCK, BELL, RING, PHONE, RUPEE, QR, SHIELD, CHECK, BACK, LOGOUT, DEVICE, WARNING
}

@Composable
internal fun AdminIcon(kind: AdminIconKind, tint: Color, size: Dp = 18.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.09f).coerceAtLeast(1.5f)
        val st = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (kind) {
            AdminIconKind.SEARCH -> {
                drawCircle(tint, w * 0.28f, Offset(w * 0.44f, h * 0.44f), style = st)
                drawLine(tint, Offset(w * 0.65f, h * 0.65f), Offset(w * 0.86f, h * 0.86f), sw, StrokeCap.Round)
            }
            AdminIconKind.PLUS -> {
                drawLine(tint, Offset(w * 0.50f, h * 0.18f), Offset(w * 0.50f, h * 0.82f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.18f, h * 0.50f), Offset(w * 0.82f, h * 0.50f), sw, StrokeCap.Round)
            }
            AdminIconKind.REFRESH -> {
                drawArc(tint, -30f, 290f, false, Offset(w * 0.18f, h * 0.18f), Size(w * 0.64f, h * 0.64f), style = st)
                drawLine(tint, Offset(w * 0.72f, h * 0.18f), Offset(w * 0.82f, h * 0.34f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.82f, h * 0.34f), Offset(w * 0.64f, h * 0.34f), sw, StrokeCap.Round)
            }
            AdminIconKind.LOCK -> {
                drawRoundRect(tint, Offset(w * 0.20f, h * 0.44f), Size(w * 0.60f, h * 0.42f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                drawArc(tint, 180f, 180f, false, Offset(w * 0.31f, h * 0.14f), Size(w * 0.38f, h * 0.52f), style = st)
            }
            AdminIconKind.UNLOCK -> {
                drawRoundRect(tint, Offset(w * 0.20f, h * 0.44f), Size(w * 0.60f, h * 0.42f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                drawArc(tint, 180f, 130f, false, Offset(w * 0.31f, h * 0.14f), Size(w * 0.38f, h * 0.52f), style = st)
            }
            AdminIconKind.BELL, AdminIconKind.RING -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.70f); lineTo(w * 0.28f, h * 0.38f)
                    quadraticTo(w * 0.50f, h * 0.12f, w * 0.72f, h * 0.38f)
                    lineTo(w * 0.78f, h * 0.70f); close()
                }
                drawPath(p, tint, style = st)
                drawCircle(tint, w * 0.06f, Offset(w * 0.50f, h * 0.82f))
            }
            AdminIconKind.PHONE -> {
                val p = Path().apply {
                    moveTo(w * 0.26f, h * 0.18f); lineTo(w * 0.40f, h * 0.34f); lineTo(w * 0.33f, h * 0.44f)
                    quadraticTo(w * 0.44f, h * 0.62f, w * 0.56f, h * 0.67f); lineTo(w * 0.66f, h * 0.60f)
                    lineTo(w * 0.82f, h * 0.74f); quadraticTo(w * 0.78f, h * 0.86f, w * 0.64f, h * 0.84f)
                    quadraticTo(w * 0.24f, h * 0.74f, w * 0.16f, h * 0.36f)
                    quadraticTo(w * 0.14f, h * 0.22f, w * 0.26f, h * 0.18f); close()
                }
                drawPath(p, tint, style = st)
            }
            AdminIconKind.RUPEE -> {
                drawLine(tint, Offset(w * 0.24f, h * 0.22f), Offset(w * 0.76f, h * 0.22f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.24f, h * 0.40f), Offset(w * 0.76f, h * 0.40f), sw, StrokeCap.Round)
                val p = Path().apply {
                    moveTo(w * 0.36f, h * 0.22f)
                    quadraticTo(w * 0.66f, h * 0.22f, w * 0.62f, h * 0.44f)
                    quadraticTo(w * 0.58f, h * 0.58f, w * 0.30f, h * 0.58f)
                    lineTo(w * 0.66f, h * 0.86f)
                }
                drawPath(p, tint, style = st)
            }
            AdminIconKind.QR -> {
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.14f), Size(w * 0.28f, h * 0.28f), CornerRadius(3f, 3f), style = st)
                drawRoundRect(tint, Offset(w * 0.58f, h * 0.14f), Size(w * 0.28f, h * 0.28f), CornerRadius(3f, 3f), style = st)
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.58f), Size(w * 0.28f, h * 0.28f), CornerRadius(3f, 3f), style = st)
                drawRect(tint, Offset(w * 0.60f, h * 0.60f), Size(w * 0.24f, h * 0.24f))
            }
            AdminIconKind.SHIELD -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f); lineTo(w * 0.82f, h * 0.24f); lineTo(w * 0.80f, h * 0.56f)
                    quadraticTo(w * 0.72f, h * 0.78f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.28f, h * 0.78f, w * 0.20f, h * 0.56f)
                    lineTo(w * 0.18f, h * 0.24f); close()
                }
                drawPath(p, tint, style = st)
            }
            AdminIconKind.CHECK -> {
                val p = Path().apply {
                    moveTo(w * 0.20f, h * 0.52f); lineTo(w * 0.42f, h * 0.74f); lineTo(w * 0.82f, h * 0.28f)
                }
                drawPath(p, tint, style = st)
            }
            AdminIconKind.BACK -> {
                val p = Path().apply {
                    moveTo(w * 0.62f, h * 0.20f); lineTo(w * 0.30f, h * 0.50f); lineTo(w * 0.62f, h * 0.80f)
                }
                drawPath(p, tint, style = st)
            }
            AdminIconKind.LOGOUT -> {
                drawLine(tint, Offset(w * 0.48f, h * 0.20f), Offset(w * 0.20f, h * 0.20f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.20f, h * 0.20f), Offset(w * 0.20f, h * 0.80f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.20f, h * 0.80f), Offset(w * 0.48f, h * 0.80f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.46f, h * 0.50f), Offset(w * 0.84f, h * 0.50f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.68f, h * 0.34f), Offset(w * 0.84f, h * 0.50f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.68f, h * 0.66f), Offset(w * 0.84f, h * 0.50f), sw, StrokeCap.Round)
            }
            AdminIconKind.DEVICE -> {
                drawRoundRect(tint, Offset(w * 0.26f, h * 0.12f), Size(w * 0.48f, h * 0.76f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                drawCircle(tint, w * 0.04f, Offset(w * 0.50f, h * 0.76f))
            }
            AdminIconKind.WARNING -> {
                val p = Path().apply { moveTo(w * 0.50f, h * 0.14f); lineTo(w * 0.88f, h * 0.82f); lineTo(w * 0.12f, h * 0.82f); close() }
                drawPath(p, tint, style = st)
                drawLine(tint, Offset(w * 0.50f, h * 0.38f), Offset(w * 0.50f, h * 0.60f), sw, StrokeCap.Round)
                drawCircle(tint, w * 0.045f, Offset(w * 0.50f, h * 0.72f))
            }
        }
    }
}
