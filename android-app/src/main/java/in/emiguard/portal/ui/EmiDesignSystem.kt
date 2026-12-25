package `in`.emiguard.portal.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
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
    val heroEnd: Color,
    val onHero: Color,
    val heroMuted: Color,
    val brandAccent: Color,
    val brandBright: Color,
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
    val elevatedSurface: Color,
)

private val LightTokens = EmiSemanticColors(
    border = EmiGeneratedTokens.Light.border,
    hero = Color(0xFF181B22),
    heroEnd = Color(0xFF2B2420),
    onHero = EmiGeneratedTokens.Light.onHero,
    heroMuted = EmiGeneratedTokens.Light.heroMuted,
    brandAccent = EmiGeneratedTokens.Light.accentBright,
    brandBright = EmiGeneratedTokens.Light.accent,
    brandSoft = EmiGeneratedTokens.Light.accentSoft,
    success = EmiGeneratedTokens.Light.success,
    successSoft = EmiGeneratedTokens.Light.successSoft,
    warning = EmiGeneratedTokens.Light.warning,
    warningSoft = EmiGeneratedTokens.Light.warningSoft,
    danger = EmiGeneratedTokens.Light.danger,
    dangerSoft = EmiGeneratedTokens.Light.dangerSoft,
    info = EmiGeneratedTokens.Light.info,
    infoSoft = EmiGeneratedTokens.Light.infoSoft,
    subtleSurface = Color(0xFFF1F2F4),
    elevatedSurface = EmiGeneratedTokens.Light.surfaceSubtle,
)

private val DarkTokens = EmiSemanticColors(
    border = EmiGeneratedTokens.Dark.border,
    hero = Color(0xFF1E2430),
    heroEnd = Color(0xFF2D221C),
    onHero = EmiGeneratedTokens.Dark.onHero,
    heroMuted = EmiGeneratedTokens.Dark.heroMuted,
    brandAccent = EmiGeneratedTokens.Dark.accentBright,
    brandBright = EmiGeneratedTokens.Dark.accent,
    brandSoft = EmiGeneratedTokens.Dark.accentSoft,
    success = EmiGeneratedTokens.Dark.success,
    successSoft = EmiGeneratedTokens.Dark.successSoft,
    warning = EmiGeneratedTokens.Dark.warning,
    warningSoft = EmiGeneratedTokens.Dark.warningSoft,
    danger = EmiGeneratedTokens.Dark.danger,
    dangerSoft = EmiGeneratedTokens.Dark.dangerSoft,
    info = EmiGeneratedTokens.Dark.info,
    infoSoft = EmiGeneratedTokens.Dark.infoSoft,
    subtleSurface = EmiGeneratedTokens.Dark.surfaceSubtle,
    elevatedSurface = Color(0xFF252E3C),
)

private val LightScheme: ColorScheme = lightColorScheme(
    primary = EmiGeneratedTokens.Light.accentBright,
    onPrimary = Color.White,
    primaryContainer = EmiGeneratedTokens.Light.accentSoft,
    onPrimaryContainer = EmiGeneratedTokens.Light.accent,
    secondary = EmiGeneratedTokens.Light.hero,
    onSecondary = EmiGeneratedTokens.Light.onHero,
    background = EmiGeneratedTokens.Light.background,
    onBackground = EmiGeneratedTokens.Light.textPrimary,
    surface = EmiGeneratedTokens.Light.surface,
    onSurface = EmiGeneratedTokens.Light.textPrimary,
    surfaceVariant = EmiGeneratedTokens.Light.surfaceSunken,
    onSurfaceVariant = EmiGeneratedTokens.Light.textMuted,
    outline = EmiGeneratedTokens.Light.border,
    outlineVariant = EmiGeneratedTokens.Light.border,
    error = EmiGeneratedTokens.Light.danger,
    errorContainer = EmiGeneratedTokens.Light.dangerSoft,
    onErrorContainer = EmiGeneratedTokens.Light.danger,
)

private val DarkScheme: ColorScheme = darkColorScheme(
    primary = EmiGeneratedTokens.Dark.accentBright,
    onPrimary = Color(0xFF2A1404),
    primaryContainer = EmiGeneratedTokens.Dark.accentSoft,
    onPrimaryContainer = EmiGeneratedTokens.Dark.accent,
    secondary = EmiGeneratedTokens.Dark.textSecondary,
    onSecondary = EmiGeneratedTokens.Dark.background,
    background = EmiGeneratedTokens.Dark.background,
    onBackground = EmiGeneratedTokens.Dark.textPrimary,
    surface = EmiGeneratedTokens.Dark.surface,
    onSurface = EmiGeneratedTokens.Dark.textPrimary,
    surfaceVariant = EmiGeneratedTokens.Dark.surfaceSubtle,
    onSurfaceVariant = EmiGeneratedTokens.Dark.textMuted,
    outline = EmiGeneratedTokens.Dark.border,
    outlineVariant = EmiGeneratedTokens.Dark.border,
    error = EmiGeneratedTokens.Dark.danger,
    errorContainer = EmiGeneratedTokens.Dark.dangerSoft,
    onErrorContainer = EmiGeneratedTokens.Dark.danger,
)

/** Tabular numerals ("tnum") keep rupee values aligned; +2..4sp line-height prevents Hindi/Gujarati clipping. */
private val EmiTypography = Typography(
    headlineLarge = TextStyle(
        fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold,
        letterSpacing = (-0.6).sp, fontFeatureSettings = "tnum",
    ),
    headlineMedium = TextStyle(
        fontSize = 23.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold,
        letterSpacing = (-0.3).sp, fontFeatureSettings = "tnum",
    ),
    headlineSmall = TextStyle(fontSize = 20.sp, lineHeight = 27.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 18.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(
        fontSize = 16.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold,
        fontFeatureSettings = "tnum",
    ),
    titleSmall = TextStyle(
        fontSize = 14.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold,
        fontFeatureSettings = "tnum",
    ),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 22.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(
        fontSize = 13.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold,
        fontFeatureSettings = "tnum",
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium,
        fontFeatureSettings = "tnum",
    ),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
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

@Composable
internal fun emiShimmerBrush(baseColor: Color): Brush {
    val transition = rememberInfiniteTransition(label = "emi-shimmer")
    val translate by transition.animateFloat(
        initialValue = -300f,
        targetValue = 900f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "emi-shimmer-x",
    )
    return Brush.linearGradient(
        colors = listOf(baseColor, baseColor.copy(alpha = 0.45f), baseColor),
        start = Offset(translate, 0f),
        end = Offset(translate + 280f, 180f),
    )
}

internal enum class EmiIconKind {
    HOME, EMI, PAYMENTS, DEVICE, PROFILE, BELL, REFRESH, CHECK, SHIELD, PHONE,
    MAIL, DOC, HELP, QR, WARNING, INFO, SETTINGS, UPI, CHEVRON,
    LOCK, COPY, TORCH, SPARKLE,
}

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
                    moveTo(w * 0.14f, h * 0.46f); lineTo(w * 0.50f, h * 0.14f); lineTo(w * 0.86f, h * 0.46f)
                    lineTo(w * 0.86f, h * 0.86f); lineTo(w * 0.60f, h * 0.86f); lineTo(w * 0.60f, h * 0.60f)
                    lineTo(w * 0.40f, h * 0.60f); lineTo(w * 0.40f, h * 0.86f); lineTo(w * 0.14f, h * 0.86f); close()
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
                if (filled) {
                    drawRoundRect(tint.copy(alpha = 0.16f), Offset(w * 0.12f, h * 0.24f), Size(w * 0.76f, h * 0.52f), CornerRadius(w * 0.12f, w * 0.12f))
                }
                drawRoundRect(tint, Offset(w * 0.12f, h * 0.24f), Size(w * 0.76f, h * 0.52f), CornerRadius(w * 0.12f, w * 0.12f), style = st)
                drawLine(tint, Offset(w * 0.12f, h * 0.42f), Offset(w * 0.88f, h * 0.42f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.26f, h * 0.62f), Offset(w * 0.48f, h * 0.62f), sw, StrokeCap.Round)
            }
            EmiIconKind.DEVICE -> {
                if (filled) {
                    drawRoundRect(tint.copy(alpha = 0.16f), Offset(w * 0.26f, h * 0.10f), Size(w * 0.48f, h * 0.80f), CornerRadius(w * 0.12f, w * 0.12f))
                }
                drawRoundRect(tint, Offset(w * 0.26f, h * 0.10f), Size(w * 0.48f, h * 0.80f), CornerRadius(w * 0.12f, w * 0.12f), style = st)
                drawCircle(tint, w * 0.045f, Offset(w * 0.50f, h * 0.76f))
            }
            EmiIconKind.PROFILE -> {
                drawCircle(tint, w * 0.18f, Offset(w * 0.50f, h * 0.32f), style = st)
                val p = Path().apply {
                    moveTo(w * 0.18f, h * 0.86f); quadraticTo(w * 0.50f, h * 0.56f, w * 0.82f, h * 0.86f)
                }
                drawPath(p, tint, style = st)
            }
            EmiIconKind.BELL -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.70f); lineTo(w * 0.28f, h * 0.38f)
                    quadraticTo(w * 0.50f, h * 0.10f, w * 0.72f, h * 0.38f)
                    lineTo(w * 0.78f, h * 0.70f); close()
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
                    moveTo(w * 0.22f, h * 0.52f); lineTo(w * 0.42f, h * 0.72f); lineTo(w * 0.80f, h * 0.30f)
                }
                drawPath(p, tint, style = Stroke(sw * 1.25f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            EmiIconKind.SHIELD -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f); lineTo(w * 0.82f, h * 0.24f); lineTo(w * 0.80f, h * 0.56f)
                    quadraticTo(w * 0.72f, h * 0.78f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.28f, h * 0.78f, w * 0.20f, h * 0.56f)
                    lineTo(w * 0.18f, h * 0.24f); close()
                }
                if (filled) drawPath(p, tint.copy(alpha = 0.22f))
                drawPath(p, tint, style = st)
            }
            EmiIconKind.PHONE -> {
                val p = Path().apply {
                    moveTo(w * 0.26f, h * 0.18f); lineTo(w * 0.40f, h * 0.34f); lineTo(w * 0.33f, h * 0.44f)
                    quadraticTo(w * 0.44f, h * 0.62f, w * 0.56f, h * 0.67f); lineTo(w * 0.66f, h * 0.60f)
                    lineTo(w * 0.82f, h * 0.74f); quadraticTo(w * 0.78f, h * 0.86f, w * 0.64f, h * 0.84f)
                    quadraticTo(w * 0.24f, h * 0.74f, w * 0.16f, h * 0.36f)
                    quadraticTo(w * 0.14f, h * 0.22f, w * 0.26f, h * 0.18f); close()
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
                if (filled) drawCircle(tint.copy(alpha = 0.16f), w * 0.38f, Offset(w * 0.50f, h * 0.50f))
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
            EmiIconKind.LOCK -> {
                drawRoundRect(tint, Offset(w * 0.20f, h * 0.44f), Size(w * 0.60f, h * 0.42f), CornerRadius(w * 0.10f, w * 0.10f), style = st)
                drawArc(tint, 180f, 180f, false, Offset(w * 0.31f, h * 0.14f), Size(w * 0.38f, h * 0.52f), style = st)
                drawCircle(tint, w * 0.055f, Offset(w * 0.50f, h * 0.65f))
            }
            EmiIconKind.COPY -> {
                drawRoundRect(tint, Offset(w * 0.34f, h * 0.30f), Size(w * 0.50f, h * 0.56f), CornerRadius(w * 0.08f, w * 0.08f), style = st)
                val back = Path().apply {
                    moveTo(w * 0.64f, h * 0.30f); lineTo(w * 0.64f, h * 0.18f)
                    lineTo(w * 0.18f, h * 0.18f); lineTo(w * 0.18f, h * 0.70f); lineTo(w * 0.34f, h * 0.70f)
                }
                drawPath(back, tint, style = st)
            }
            EmiIconKind.TORCH -> {
                val p = Path().apply {
                    moveTo(w * 0.32f, h * 0.14f); lineTo(w * 0.68f, h * 0.14f)
                    lineTo(w * 0.62f, h * 0.38f); lineTo(w * 0.58f, h * 0.86f)
                    lineTo(w * 0.42f, h * 0.86f); lineTo(w * 0.38f, h * 0.38f); close()
                }
                if (filled) drawPath(p, tint.copy(alpha = 0.25f))
                drawPath(p, tint, style = st)
                drawCircle(tint, w * 0.045f, Offset(w * 0.50f, h * 0.54f))
            }
            EmiIconKind.SPARKLE -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    quadraticTo(w * 0.54f, h * 0.46f, w * 0.88f, h * 0.50f)
                    quadraticTo(w * 0.54f, h * 0.54f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.46f, h * 0.54f, w * 0.12f, h * 0.50f)
                    quadraticTo(w * 0.46f, h * 0.46f, w * 0.50f, h * 0.12f)
                    close()
                }
                drawPath(p, tint)
            }
        }
    }
}   