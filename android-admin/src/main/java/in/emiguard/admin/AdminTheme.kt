package `in`.emiguard.admin

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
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
    val xs = AdminGeneratedTokens.Spacing.s1
    val sm = AdminGeneratedTokens.Spacing.s2
    val md = AdminGeneratedTokens.Spacing.s3
    val lg = AdminGeneratedTokens.Spacing.s4
    val xl = AdminGeneratedTokens.Spacing.s5
    val xxl = AdminGeneratedTokens.Spacing.s6
}

internal object AdminRadius {
    val sm = AdminGeneratedTokens.Radius.rmd
    val md = AdminGeneratedTokens.Radius.rlg
    val lg = AdminGeneratedTokens.Radius.rxl
    val xl = AdminGeneratedTokens.Radius.r2Xl
    val pill = AdminGeneratedTokens.Radius.rfull
}

internal enum class AdminAppearance {
    SYSTEM, LIGHT, DARK, OCEAN, EDITORIAL,
}

private fun contrastContent(background: Color): Color =
    if (background.luminance() > 0.179f) Color.Black else Color.White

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
) {
    val onBrandAccent: Color get() = contrastContent(brandAccent)
    val onDealerTeal: Color get() = contrastContent(dealerTeal)
    val onSuccess: Color get() = contrastContent(success)
    val onWarning: Color get() = contrastContent(warning)
    val onDanger: Color get() = contrastContent(danger)
}

private fun AdminGeneratedTokens.Palette.semanticColors() = AdminSemanticColors(
    commandHeader = hero,
    onCommandHeader = onHero,
    commandMuted = heroMuted,
    brandAccent = accent,
    brandSoft = accentSoft,
    dealerTeal = success,
    dealerTealSoft = successSoft,
    border = border,
    subtleSurface = surfaceSubtle,
    success = success,
    successSoft = successSoft,
    warning = warning,
    warningSoft = warningSoft,
    danger = danger,
    dangerSoft = dangerSoft,
)

private fun AdminGeneratedTokens.Palette.colorScheme(isDark: Boolean): ColorScheme {
    val primaryAction = if (isDark) accent else hero
    val base = if (isDark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = primaryAction,
        onPrimary = contrastContent(primaryAction),
        primaryContainer = accentSoft,
        onPrimaryContainer = textPrimary,
        inversePrimary = accent,
        secondary = success,
        onSecondary = contrastContent(success),
        secondaryContainer = successSoft,
        onSecondaryContainer = success,
        tertiary = accent,
        onTertiary = contrastContent(accent),
        tertiaryContainer = accentSoft,
        onTertiaryContainer = textPrimary,
        background = background,
        onBackground = textPrimary,
        surface = surface,
        onSurface = textPrimary,
        surfaceVariant = surfaceSubtle,
        onSurfaceVariant = textSecondary,
        surfaceTint = primaryAction,
        inverseSurface = if (isDark) textPrimary else hero,
        inverseOnSurface = if (isDark) background else onHero,
        surfaceBright = surface,
        surfaceDim = surfaceSunken,
        surfaceContainerLowest = surfaceSunken,
        surfaceContainerLow = surface,
        surfaceContainer = surface,
        surfaceContainerHigh = surfaceSubtle,
        surfaceContainerHighest = surfaceSubtle,
        outline = textMuted,
        outlineVariant = border,
        scrim = Color.Black,
        error = danger,
        onError = contrastContent(danger),
        errorContainer = dangerSoft,
        onErrorContainer = danger,
    )
}

private val LocalAdminSemanticColors = staticCompositionLocalOf {
    AdminGeneratedTokens.light.semanticColors()
}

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
internal fun adminTokens(): AdminSemanticColors = LocalAdminSemanticColors.current

@Composable
internal fun AdminTheme(
    appearance: AdminAppearance = AdminAppearance.SYSTEM,
    content: @Composable () -> Unit,
) {
    val darkTheme = appearance == AdminAppearance.DARK ||
        (appearance == AdminAppearance.SYSTEM && isSystemInDarkTheme())
    val palette = when (appearance) {
        AdminAppearance.OCEAN -> AdminGeneratedTokens.ocean
        AdminAppearance.EDITORIAL -> AdminGeneratedTokens.editorial
        else -> if (darkTheme) AdminGeneratedTokens.dark else AdminGeneratedTokens.light
    }
    CompositionLocalProvider(LocalAdminSemanticColors provides palette.semanticColors()) {
        MaterialTheme(
            colorScheme = palette.colorScheme(darkTheme),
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
