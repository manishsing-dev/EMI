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
    border = Color(0xFFE6E1D9),
    hero = Color(0xFF1F242B),
    onHero = Color(0xFFFCFBF9),
    heroMuted = Color(0xFFC2C8D1),
    brandAccent = Color(0xFFD95314),
    brandSoft = Color(0xFFFFF0E7),
    success = Color(0xFF1C6B45),
    successSoft = Color(0xFFE7F5ED),
    warning = Color(0xFFB35309),
    warningSoft = Color(0xFFFFF4E6),
    danger = Color(0xFFB42318),
    dangerSoft = Color(0xFFFEECEB),
    info = Color(0xFF1E56A0),
    infoSoft = Color(0xFFEAF2FC),
    subtleSurface = Color(0xFFF3EFE8),
)

private val DarkTokens = EmiSemanticColors(
    border = Color(0xFF303742),
    hero = Color(0xFF232A34),
    onHero = Color(0xFFF7F5F2),
    heroMuted = Color(0xFFB5BDC9),
    brandAccent = Color(0xFFFF9254),
    brandSoft = Color(0xFF3B2419),
    success = Color(0xFF6DD4A2),
    successSoft = Color(0xFF173326),
    warning = Color(0xFFFFC178),
    warningSoft = Color(0xFF3B2B17),
    danger = Color(0xFFFF958E),
    dangerSoft = Color(0xFF3D1E1D),
    info = Color(0xFF8FBDF8),
    infoSoft = Color(0xFF1A2B43),
    subtleSurface = Color(0xFF1E242D),
)

private val LightScheme: ColorScheme = lightColorScheme(
    primary = Color(0xFFD95314),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFF0E7),
    onPrimaryContainer = Color(0xFF431600),
    secondary = Color(0xFF1F242B),
    onSecondary = Color(0xFFFCFBF9),
    background = Color(0xFFF8F6F2),
    onBackground = Color(0xFF1A1F26),
    surface = Color.White,
    onSurface = Color(0xFF1A1F26),
    surfaceVariant = Color(0xFFF1ECE5),
    onSurfaceVariant = Color(0xFF5A6370),
    outline = Color(0xFFD8D2C8),
    outlineVariant = Color(0xFFEAE5DC),
)

private val DarkScheme: ColorScheme = darkColorScheme(
    primary = Color(0xFFFF9254),
    onPrimary = Color(0xFF3B1500),
    primaryContainer = Color(0xFF3B2419),
    onPrimaryContainer = Color(0xFFFFDBCA),
    secondary = Color(0xFFE2E6EC),
    onSecondary = Color(0xFF1B2028),
    background = Color(0xFF12161C),
    onBackground = Color(0xFFF4F2EE),
    surface = Color(0xFF1A2029),
    onSurface = Color(0xFFF4F2EE),
    surfaceVariant = Color(0xFF232A34),
    onSurfaceVariant = Color(0xFFAEB6C3),
    outline = Color(0xFF3A4351),
    outlineVariant = Color(0xFF29313C),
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
