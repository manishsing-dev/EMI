package `in`.emiguard.portal.ui

import `in`.emiguard.portal.BuildConfig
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
    OCEAN("ocean"),
    EDITORIAL("editorial"),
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
    val xs = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.rxs else 6.dp
    val sm = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.rmd else 8.dp
    val md = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.rlg else 12.dp
    val lg = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.rxl else 20.dp
    val xl = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.r2Xl else 24.dp
    val pill = if (BuildConfig.IS_CORPORATE_MDM) EmiGeneratedTokens.Radius.rfull else 999.dp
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
    border = Color(0xFFE5E7EB),
    hero = Color(0xFF111827),
    heroEnd = Color(0xFF1E1B4B),
    onHero = Color.White,
    heroMuted = Color(0xFFD1D5DB),
    brandAccent = Color(0xFF4F39F6),
    brandBright = Color(0xFF4338CA),
    brandSoft = Color(0xFFEEF2FF),
    success = Color(0xFF059669),
    successSoft = Color(0xFFECFDF5),
    warning = Color(0xFFB45309),
    warningSoft = Color(0xFFFFFBEB),
    danger = Color(0xFFDC2626),
    dangerSoft = Color(0xFFFEF2F2),
    info = Color(0xFF2563EB),
    infoSoft = Color(0xFFEFF6FF),
    subtleSurface = Color(0xFFEEF0F3),
    elevatedSurface = Color(0xFFFAFBFD),
)

private val DarkTokens = EmiSemanticColors(
    border = Color(0xFF1F2937),
    hero = Color(0xFF18202C),
    heroEnd = Color(0xFF1E1B4B),
    onHero = Color(0xFFF4F5F7),
    heroMuted = Color(0xFF9CA3AF),
    brandAccent = Color(0xFF818CF8),
    brandBright = Color(0xFF6366F1),
    brandSoft = Color(0xFF1E1B4B),
    success = Color(0xFF6EE7B7),
    successSoft = Color(0xFF064E3B),
    warning = Color(0xFFFCD34D),
    warningSoft = Color(0xFF451A03),
    danger = Color(0xFFFCA5A5),
    dangerSoft = Color(0xFF450A0A),
    info = Color(0xFF93C5FD),
    infoSoft = Color(0xFF172554),
    subtleSurface = Color(0xFF111827),
    elevatedSurface = Color(0xFF1F2937),
)

private val LightScheme: ColorScheme = lightColorScheme(
    primary = Color(0xFF111827),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFEEF2FF),
    onPrimaryContainer = Color(0xFF4F39F6),
    secondary = Color(0xFF4F39F6),
    onSecondary = Color.White,
    background = Color(0xFFF4F5F7),
    onBackground = Color(0xFF111827),
    surface = Color.White,
    onSurface = Color(0xFF111827),
    surfaceVariant = Color(0xFFEEF0F3),
    onSurfaceVariant = Color(0xFF6B7280),
    outline = Color(0xFFE5E7EB),
    outlineVariant = Color(0xFFE5E7EB),
    error = Color(0xFFDC2626),
    errorContainer = Color(0xFFFEF2F2),
    onErrorContainer = Color(0xFFDC2626),
)

private val DarkScheme: ColorScheme = darkColorScheme(
    primary = Color(0xFF4F39F6),
    onPrimary = Color.White,
    primaryContainer = Color(0xFF1E1B4B),
    onPrimaryContainer = Color(0xFFA5B4FC),
    secondary = Color(0xFF818CF8),
    onSecondary = Color(0xFF0B0F17),
    background = Color(0xFF0B0F17),
    onBackground = Color(0xFFF4F5F7),
    surface = Color(0xFF18202C),
    onSurface = Color(0xFFF4F5F7),
    surfaceVariant = Color(0xFF111827),
    onSurfaceVariant = Color(0xFF9CA3AF),
    outline = Color(0xFF1F2937),
    outlineVariant = Color(0xFF1F2937),
    error = Color(0xFFFCA5A5),
    errorContainer = Color(0xFF450A0A),
    onErrorContainer = Color(0xFFFCA5A5),
)

private val OceanTokens = LightTokens.copy(
    border = EmiGeneratedTokens.Ocean.border,
    hero = EmiGeneratedTokens.Ocean.hero,
    heroEnd = EmiGeneratedTokens.Ocean.accentBright,
    onHero = EmiGeneratedTokens.Ocean.onHero,
    heroMuted = EmiGeneratedTokens.Ocean.heroMuted,
    brandAccent = EmiGeneratedTokens.Ocean.accentBright,
    brandBright = EmiGeneratedTokens.Ocean.accentBright,
    brandSoft = EmiGeneratedTokens.Ocean.accentSoft,
    subtleSurface = EmiGeneratedTokens.Ocean.surfaceSubtle,
    elevatedSurface = EmiGeneratedTokens.Ocean.surface,
)
private val OceanScheme = LightScheme.copy(
    primary = EmiGeneratedTokens.Ocean.hero,
    onPrimary = EmiGeneratedTokens.Ocean.onHero,
    primaryContainer = EmiGeneratedTokens.Ocean.accentSoft,
    onPrimaryContainer = EmiGeneratedTokens.Ocean.accentBright,
    secondary = EmiGeneratedTokens.Ocean.accentBright,
    background = EmiGeneratedTokens.Ocean.background,
    onBackground = EmiGeneratedTokens.Ocean.textPrimary,
    surface = EmiGeneratedTokens.Ocean.surface,
    onSurface = EmiGeneratedTokens.Ocean.textPrimary,
    surfaceVariant = EmiGeneratedTokens.Ocean.surfaceSubtle,
    onSurfaceVariant = EmiGeneratedTokens.Ocean.textSecondary,
    outline = EmiGeneratedTokens.Ocean.textMuted,
    outlineVariant = EmiGeneratedTokens.Ocean.border,
)

private val EditorialTokens = LightTokens.copy(
    border = EmiGeneratedTokens.Editorial.border,
    hero = EmiGeneratedTokens.Editorial.hero,
    heroEnd = EmiGeneratedTokens.Editorial.accentBright,
    onHero = EmiGeneratedTokens.Editorial.onHero,
    heroMuted = EmiGeneratedTokens.Editorial.heroMuted,
    brandAccent = EmiGeneratedTokens.Editorial.accentBright,
    brandBright = EmiGeneratedTokens.Editorial.accentBright,
    brandSoft = EmiGeneratedTokens.Editorial.accentSoft,
    subtleSurface = EmiGeneratedTokens.Editorial.surfaceSubtle,
    elevatedSurface = EmiGeneratedTokens.Editorial.surface,
)
private val EditorialScheme = LightScheme.copy(
    primary = EmiGeneratedTokens.Editorial.hero,
    onPrimary = EmiGeneratedTokens.Editorial.onHero,
    primaryContainer = EmiGeneratedTokens.Editorial.accentSoft,
    onPrimaryContainer = EmiGeneratedTokens.Editorial.accentBright,
    secondary = EmiGeneratedTokens.Editorial.accentBright,
    background = EmiGeneratedTokens.Editorial.background,
    onBackground = EmiGeneratedTokens.Editorial.textPrimary,
    surface = EmiGeneratedTokens.Editorial.surface,
    onSurface = EmiGeneratedTokens.Editorial.textPrimary,
    surfaceVariant = EmiGeneratedTokens.Editorial.surfaceSubtle,
    onSurfaceVariant = EmiGeneratedTokens.Editorial.textSecondary,
    outline = EmiGeneratedTokens.Editorial.textMuted,
    outlineVariant = EmiGeneratedTokens.Editorial.border,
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
    EmiThemeMode.LIGHT, EmiThemeMode.OCEAN, EmiThemeMode.EDITORIAL -> false
    EmiThemeMode.DARK -> true
}

@Composable
internal fun emiTokens(mode: EmiThemeMode): EmiSemanticColors =
    if (BuildConfig.IS_CORPORATE_MDM) corporateTokens(mode, isDarkEffective(mode)) else when(mode) {
        EmiThemeMode.OCEAN -> OceanTokens
        EmiThemeMode.EDITORIAL -> EditorialTokens
        else -> if (isDarkEffective(mode)) DarkTokens else LightTokens
    }

@Composable
internal fun EmiguardTheme(mode: EmiThemeMode = EmiThemeMode.SYSTEM, content: @Composable () -> Unit) {
    val dark = isDarkEffective(mode)
    MaterialTheme(
        colorScheme = if (BuildConfig.IS_CORPORATE_MDM) corporateScheme(mode, dark) else when(mode) {
            EmiThemeMode.OCEAN -> OceanScheme
            EmiThemeMode.EDITORIAL -> EditorialScheme
            else -> if (dark) DarkScheme else LightScheme
        },
        typography = if (BuildConfig.IS_CORPORATE_MDM) CorporateTypography else EmiTypography,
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