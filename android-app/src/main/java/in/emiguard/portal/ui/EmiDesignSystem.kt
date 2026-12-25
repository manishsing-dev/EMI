package `in`.emiguard.portal.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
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

/**
 * Shared EMIGuard Design System tokens mapped to Jetpack Compose Material 3.
 * Aligned with web design-system Layer 1/2/3 tokens (admin-web/design-system/tokens/):
 * - Brand accent: Ember (#E8590C / #D95314 light, #FFBD52 / #FF9254 dark)
 * - Spacing grid: 4dp base increments (matching web --p-space-* 4px scale)
 * - Status hues: Emerald success, Amber warning, Rose danger, Cobalt info
 * - Minimum touch target invariant: 48dp regardless of desktop density
 */
internal enum class EmiThemeMode(val wire: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark"),
}

internal enum class EmiDensityMode(val wire: String) {
    COMPACT("compact"),
    COMFORTABLE("comfortable"),
    SPACIOUS("spacious"),
}

internal object EmiSpacing {
    val xs = EmiGeneratedTokens.Spacing.s1
    val sm = EmiGeneratedTokens.Spacing.s2
    val md = EmiGeneratedTokens.Spacing.s3
    val lg = EmiGeneratedTokens.Spacing.s4
    val xl = EmiGeneratedTokens.Spacing.s5
    val xxl = EmiGeneratedTokens.Spacing.s6
    val minTouchTarget = EmiGeneratedTokens.Spacing.minTouch
}

internal object EmiRadius {
    val xs = EmiGeneratedTokens.Radius.rxs
    val sm = EmiGeneratedTokens.Radius.rlg
    val md = EmiGeneratedTokens.Radius.rxl
    val lg = EmiGeneratedTokens.Radius.r2Xl
    val xl = 24.dp
    val pill = EmiGeneratedTokens.Radius.rfull
}

@Immutable
internal data class EmiSemanticColors(
    val border: Color,
    val hero: Color,
    val onHero: Color,
    val heroMuted: Color,
    val brandAccent: Color,
    val brandSoft: Color,
    val success: Color,
    val successSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    val danger: Color,
    val dangerSoft: Color,
    val info: Color,
    val infoSoft: Color,
    val subtleSurface: Color,
)

private val LightTokens = EmiSemanticColors(
    border = Color(0xFFEAE6E1),
    hero = Color(0xFF18181B),
    onHero = Color(0xFFFCFBFA),
    heroMuted = Color(0xFFA1A1AA),
    brandAccent = Color(0xFFE8643A),
    brandSoft = Color(0xFFFDEEE8),
    success = Color(0xFF0D9488),
    successSoft = Color(0xFFE6F7F5),
    warning = Color(0xFFD97706),
    warningSoft = Color(0xFFFEF3E2),
    danger = Color(0xFFDC2626),
    dangerSoft = Color(0xFFFEE2E2),
    info = Color(0xFF2563EB),
    infoSoft = Color(0xFFEFF6FF),
    subtleSurface = Color(0xFFF2EFEA),
)

private val DarkTokens = EmiSemanticColors(
    border = Color(0xFF2A2A2E),
    hero = Color(0xFF1C1C1F),
    onHero = Color(0xFFFAFAFA),
    heroMuted = Color(0xFFA1A1AA),
    brandAccent = Color(0xFFEE744A),
    brandSoft = Color(0xFF33201A),
    success = Color(0xFF2DD4BF),
    successSoft = Color(0xFF132A27),
    warning = Color(0xFFFBBF24),
    warningSoft = Color(0xFF2E2312),
    danger = Color(0xFFF87171),
    dangerSoft = Color(0xFF351919),
    info = Color(0xFF60A5FA),
    infoSoft = Color(0xFF17253D),
    subtleSurface = Color(0xFF222226),
)

private val LightScheme: ColorScheme = lightColorScheme(
    primary = Color(0xFFE8643A),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFDEEE8),
    onPrimaryContainer = Color(0xFF4A1809),
    secondary = Color(0xFF18181B),
    onSecondary = Color(0xFFFCFBFA),
    background = Color(0xFFF7F5F2),
    onBackground = Color(0xFF18181B),
    surface = Color.White,
    onSurface = Color(0xFF18181B),
    surfaceVariant = Color(0xFFF2EFEA),
    onSurfaceVariant = Color(0xFF52525B),
    outline = Color(0xFFE4E0DA),
    outlineVariant = Color(0xFFEAE6E1),
)

private val DarkScheme: ColorScheme = darkColorScheme(
    primary = Color(0xFFEE744A),
    onPrimary = Color(0xFF2C0E04),
    primaryContainer = Color(0xFF33201A),
    onPrimaryContainer = Color(0xFFFFD8CC),
    secondary = Color(0xFFE4E4E7),
    onSecondary = Color(0xFF18181B),
    background = Color(0xFF111113),
    onBackground = Color(0xFFFAFAFA),
    surface = Color(0xFF1C1C1F),
    onSurface = Color(0xFFFAFAFA),
    surfaceVariant = Color(0xFF242428),
    onSurfaceVariant = Color(0xFFA1A1AA),
    outline = Color(0xFF333338),
    outlineVariant = Color(0xFF2A2A2E),
)

private val EmiTypography = Typography(
    headlineLarge = TextStyle(fontSize = 31.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp),
    headlineMedium = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.25).sp),
    headlineSmall = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
    labelLarge = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium),
)

private val EmiShapes = Shapes(
    small = RoundedCornerShape(EmiRadius.sm),
    medium = RoundedCornerShape(EmiRadius.md),
    large = RoundedCornerShape(EmiRadius.lg),
    extraLarge = RoundedCornerShape(EmiRadius.xl),
)

@Composable
internal fun isDarkEffective(mode: EmiThemeMode): Boolean = when (mode) {
    EmiThemeMode.SYSTEM -> isSystemInDarkTheme()
    EmiThemeMode.LIGHT -> false
    EmiThemeMode.DARK -> true
}

@Composable
internal fun emiTokens(mode: EmiThemeMode): EmiSemanticColors =
    if (isDarkEffective(mode)) DarkTokens else LightTokens

@Composable
internal fun EmiguardTheme(mode: EmiThemeMode = EmiThemeMode.SYSTEM, content: @Composable () -> Unit) {
    val dark = isDarkEffective(mode)
    MaterialTheme(
        colorScheme = if (dark) DarkScheme else LightScheme,
        typography = EmiTypography,
        shapes = EmiShapes,
        content = content,
    )
}

internal enum class EmiIconKind {
    HOME, EMI, PAYMENTS, DEVICE, PROFILE, BELL, REFRESH, CHECK, SHIELD, PHONE, MAIL, DOC, HELP, QR, WARNING, INFO, SETTINGS, UPI, CHEVRON
}

/** Crisp lightweight vector icons drawn on Canvas (zero extra icon-library dependency). */
@Composable
internal fun EmiIcon(kind: EmiIconKind, tint: Color, size: Dp = 20.dp, filled: Boolean = false) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.085f).coerceAtLeast(1.4f)
        val st = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (kind) {
            EmiIconKind.HOME -> {
                val p = Path().apply {
                    moveTo(w * 0.14f, h * 0.46f)
                    lineTo(w * 0.50f, h * 0.14f)
                    lineTo(w * 0.86f, h * 0.46f)
                    lineTo(w * 0.86f, h * 0.86f)
                    lineTo(w * 0.60f, h * 0.86f)
                    lineTo(w * 0.60f, h * 0.60f)
                    lineTo(w * 0.40f, h * 0.60f)
                    lineTo(w * 0.40f, h * 0.86f)
                    lineTo(w * 0.14f, h * 0.86f)
                    close()
                }
                if (filled) drawPath(p, tint) else drawPath(p, tint, style = st)
            }
            EmiIconKind.EMI -> {
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.22f), Size(w * 0.72f, h * 0.64f), CornerRadius(w * 0.14f, w * 0.14f), style = st)
                drawLine(tint, Offset(w * 0.14f, h * 0.42f), Offset(w * 0.86f, h * 0.42f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.12f), Offset(w * 0.34f, h * 0.28f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.66f, h * 0.12f), Offset(w * 0.66f, h * 0.28f), sw, StrokeCap.Round)
                drawCircle(tint, w * 0.055f, Offset(w * 0.36f, h * 0.63f))
                drawCircle(tint, w * 0.055f, Offset(w * 0.64f, h * 0.63f))
            }
            EmiIconKind.PAYMENTS -> {
                drawRoundRect(tint, Offset(w * 0.12f, h * 0.24f), Size(w * 0.76f, h * 0.52f), CornerRadius(w * 0.12f, w * 0.12f), style = st)
                drawLine(tint, Offset(w * 0.12f, h * 0.42f), Offset(w * 0.88f, h * 0.42f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.26f, h * 0.62f), Offset(w * 0.48f, h * 0.62f), sw, StrokeCap.Round)
            }
            EmiIconKind.DEVICE -> {
                drawRoundRect(tint, Offset(w * 0.26f, h * 0.10f), Size(w * 0.48f, h * 0.80f), CornerRadius(w * 0.12f, w * 0.12f), style = st)
                drawCircle(tint, w * 0.045f, Offset(w * 0.50f, h * 0.76f))
            }
            EmiIconKind.PROFILE -> {
                drawCircle(tint, w * 0.18f, Offset(w * 0.50f, h * 0.32f), style = st)
                val p = Path().apply {
                    moveTo(w * 0.18f, h * 0.86f)
                    quadraticTo(w * 0.50f, h * 0.56f, w * 0.82f, h * 0.86f)
                }
                drawPath(p, tint, style = st)
            }
            EmiIconKind.BELL -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.70f)
                    lineTo(w * 0.28f, h * 0.38f)
                    quadraticTo(w * 0.50f, h * 0.10f, w * 0.72f, h * 0.38f)
                    lineTo(w * 0.78f, h * 0.70f)
                    close()
                }
                drawPath(p, tint, style = st)
                drawCircle(tint, w * 0.07f, Offset(w * 0.50f, h * 0.82f))
            }
            EmiIconKind.REFRESH -> {
                drawArc(tint, -30f, 290f, false, Offset(w * 0.18f, h * 0.18f), Size(w * 0.64f, h * 0.64f), style = st)
                drawLine(tint, Offset(w * 0.72f, h * 0.18f), Offset(w * 0.82f, h * 0.34f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.82f, h * 0.34f), Offset(w * 0.64f, h * 0.34f), sw, StrokeCap.Round)
            }
            EmiIconKind.CHECK -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.52f)
                    lineTo(w * 0.42f, h * 0.72f)
                    lineTo(w * 0.80f, h * 0.30f)
                }
                drawPath(p, tint, style = Stroke(sw * 1.25f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            EmiIconKind.SHIELD -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    lineTo(w * 0.82f, h * 0.24f)
                    lineTo(w * 0.80f, h * 0.56f)
                    quadraticTo(w * 0.72f, h * 0.78f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.28f, h * 0.78f, w * 0.20f, h * 0.56f)
                    lineTo(w * 0.18f, h * 0.24f)
                    close()
                }
                if (filled) drawPath(p, tint.copy(alpha = 0.2f))
                drawPath(p, tint, style = st)
            }
            EmiIconKind.PHONE -> {
                val p = Path().apply {
                    moveTo(w * 0.26f, h * 0.18f)
                    lineTo(w * 0.40f, h * 0.34f)
                    lineTo(w * 0.33f, h * 0.44f)
                    quadraticTo(w * 0.44f, h * 0.62f, w * 0.56f, h * 0.67f)
                    lineTo(w * 0.66f, h * 0.60f)
                    lineTo(w * 0.82f, h * 0.74f)
                    quadraticTo(w * 0.78f, h * 0.86f, w * 0.64f, h * 0.84f)
                    quadraticTo(w * 0.24f, h * 0.74f, w * 0.16f, h * 0.36f)
                    quadraticTo(w * 0.14f, h * 0.22f, w * 0.26f, h * 0.18f)
                    close()
                }
                drawPath(p, tint, style = st)
            }
            EmiIconKind.MAIL -> {
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.24f), Size(w * 0.72f, h * 0.52f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                val p = Path().apply { moveTo(w * 0.18f, h * 0.30f); lineTo(w * 0.50f, h * 0.56f); lineTo(w * 0.82f, h * 0.30f) }
                drawPath(p, tint, style = st)
            }
            EmiIconKind.DOC -> {
                drawRoundRect(tint, Offset(w * 0.22f, h * 0.14f), Size(w * 0.56f, h * 0.72f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                drawLine(tint, Offset(w * 0.34f, h * 0.36f), Offset(w * 0.66f, h * 0.36f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.52f), Offset(w * 0.66f, h * 0.52f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.68f), Offset(w * 0.54f, h * 0.68f), sw, StrokeCap.Round)
            }
            EmiIconKind.HELP -> {
                drawCircle(tint, w * 0.38f, Offset(w * 0.50f, h * 0.50f), style = st)
                drawCircle(tint, w * 0.05f, Offset(w * 0.50f, h * 0.70f))
                drawLine(tint, Offset(w * 0.50f, h * 0.34f), Offset(w * 0.50f, h * 0.56f), sw, StrokeCap.Round)
            }
            EmiIconKind.QR -> {
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.14f), Size(w * 0.28f, h * 0.28f), CornerRadius(4f, 4f), style = st)
                drawRoundRect(tint, Offset(w * 0.58f, h * 0.14f), Size(w * 0.28f, h * 0.28f), CornerRadius(4f, 4f), style = st)
                drawRoundRect(tint, Offset(w * 0.14f, h * 0.58f), Size(w * 0.28f, h * 0.28f), CornerRadius(4f, 4f), style = st)
                drawRect(tint, Offset(w * 0.60f, h * 0.60f), Size(w * 0.24f, h * 0.24f))
            }
            EmiIconKind.WARNING -> {
                val p = Path().apply { moveTo(w * 0.50f, h * 0.14f); lineTo(w * 0.88f, h * 0.82f); lineTo(w * 0.12f, h * 0.82f); close() }
                drawPath(p, tint, style = st)
                drawLine(tint, Offset(w * 0.50f, h * 0.38f), Offset(w * 0.50f, h * 0.60f), sw, StrokeCap.Round)
                drawCircle(tint, w * 0.045f, Offset(w * 0.50f, h * 0.72f))
            }
            EmiIconKind.INFO -> {
                drawCircle(tint, w * 0.38f, Offset(w * 0.50f, h * 0.50f), style = st)
                drawCircle(tint, w * 0.05f, Offset(w * 0.50f, h * 0.32f))
                drawLine(tint, Offset(w * 0.50f, h * 0.46f), Offset(w * 0.50f, h * 0.70f), sw, StrokeCap.Round)
            }
            EmiIconKind.SETTINGS -> {
                drawCircle(tint, w * 0.16f, Offset(w * 0.50f, h * 0.50f), style = st)
                drawCircle(tint, w * 0.34f, Offset(w * 0.50f, h * 0.50f), style = Stroke(sw * 1.1f))
            }
            EmiIconKind.UPI -> {
                val p = Path().apply {
                    moveTo(w * 0.56f, h * 0.14f); lineTo(w * 0.24f, h * 0.54f); lineTo(w * 0.48f, h * 0.54f)
                    lineTo(w * 0.44f, h * 0.86f); lineTo(w * 0.76f, h * 0.46f); lineTo(w * 0.52f, h * 0.46f); close()
                }
                drawPath(p, tint)
            }
            EmiIconKind.CHEVRON -> {
                val p = Path().apply { moveTo(w * 0.38f, h * 0.24f); lineTo(w * 0.64f, h * 0.50f); lineTo(w * 0.38f, h * 0.76f) }
                drawPath(p, tint, style = st)
            }
        }
    }
}
