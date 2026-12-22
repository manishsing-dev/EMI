package `in`.emiguard.portal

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

@Immutable
internal data class EmiguardPalette(
    val hero: Color,
    val onHero: Color,
    val heroMuted: Color,
    val tileSurface: Color,
    val paid: Color,
    val paidSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    val border: Color,
    val accent: Color,
    val onAccent: Color,
)

internal val LightEmiguardPalette = EmiguardPalette(
    hero = Color(0xFF1D332B),
    onHero = Color(0xFFFDFBF6),
    heroMuted = Color(0xFFC2CFC8),
    tileSurface = Color(0xFFF1ECE2),
    paid = Color(0xFF236B4D),
    paidSoft = Color(0xFFE3F1E9),
    warning = Color(0xFFC4551A),
    warningSoft = Color(0xFFFCEEE5),
    border = Color(0xFFE6E0D3),
    accent = Color(0xFFC4551A),
    onAccent = Color.White,
)

internal val DarkEmiguardPalette = EmiguardPalette(
    hero = Color(0xFF1E352C),
    onHero = Color(0xFFF5F1E7),
    heroMuted = Color(0xFFA9BBAE),
    tileSurface = Color(0xFF222D28),
    paid = Color(0xFF67C596),
    paidSoft = Color(0xFF1B3328),
    warning = Color(0xFFFF9B64),
    warningSoft = Color(0xFF3A2418),
    border = Color(0xFF2B3832),
    accent = Color(0xFFFF9B64),
    onAccent = Color(0xFF2D1405),
)

private val LightScheme: ColorScheme = lightColorScheme(
    primary = Color(0xFF1D332B),
    onPrimary = Color(0xFFFDFBF6),
    primaryContainer = Color(0xFFE8E2D5),
    onPrimaryContainer = Color(0xFF1D332B),
    secondary = Color(0xFFC4551A),
    onSecondary = Color.White,
    background = Color(0xFFFAF7F1),
    onBackground = Color(0xFF19211D),
    surface = Color.White,
    onSurface = Color(0xFF19211D),
    surfaceVariant = Color(0xFFF1ECE2),
    onSurfaceVariant = Color(0xFF5A655F),
    outline = Color(0xFFDAD3C5),
    outlineVariant = Color(0xFFEAE4D8),
)

private val DarkScheme: ColorScheme = darkColorScheme(
    primary = Color(0xFF8CD1AC),
    onPrimary = Color(0xFF0E291D),
    primaryContainer = Color(0xFF22362D),
    onPrimaryContainer = Color(0xFFEAF3ED),
    secondary = Color(0xFFFF9B64),
    onSecondary = Color(0xFF2F1405),
    background = Color(0xFF101513),
    onBackground = Color(0xFFF3EFE6),
    surface = Color(0xFF18201C),
    onSurface = Color(0xFFF3EFE6),
    surfaceVariant = Color(0xFF222D28),
    onSurfaceVariant = Color(0xFFAEB9B2),
    outline = Color(0xFF34433C),
    outlineVariant = Color(0xFF25312B),
)

private val EmiguardTypography = Typography(
    headlineLarge = TextStyle(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp),
    headlineMedium = TextStyle(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    headlineSmall = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 19.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
    labelLarge = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium),
)

private val EmiguardShapes = Shapes(
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
internal fun EmiguardTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    MaterialTheme(
        colorScheme = if (dark) DarkScheme else LightScheme,
        typography = EmiguardTypography,
        shapes = EmiguardShapes,
        content = content,
    )
}

@Composable
internal fun currentPalette(): EmiguardPalette =
    if (isSystemInDarkTheme()) DarkEmiguardPalette else LightEmiguardPalette

internal enum class UiIcon {
    HOME, PLAN, PAYMENTS, SUPPORT, REFRESH, CHECK, SHIELD, DOC, DISPUTE, PHONE, MAIL, UPI, SETTINGS
}

/** Ultra-lightweight vector glyphs drawn directly on Canvas — zero icon-library dependency bloat. */
@Composable
internal fun MinimalIcon(
    icon: UiIcon,
    tint: Color,
    size: Dp = 20.dp,
    filled: Boolean = false,
) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.085f).coerceAtLeast(1.4f)
        val stroke = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (icon) {
            UiIcon.HOME -> {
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
                if (filled) drawPath(p, tint) else drawPath(p, tint, style = stroke)
            }
            UiIcon.PLAN -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.14f, h * 0.22f),
                    size = Size(w * 0.72f, h * 0.64f),
                    cornerRadius = CornerRadius(w * 0.14f, w * 0.14f),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.14f, h * 0.42f), Offset(w * 0.86f, h * 0.42f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.12f), Offset(w * 0.34f, h * 0.28f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.66f, h * 0.12f), Offset(w * 0.66f, h * 0.28f), sw, StrokeCap.Round)
                drawCircle(tint, w * 0.055f, Offset(w * 0.36f, h * 0.62f))
                drawCircle(tint, w * 0.055f, Offset(w * 0.64f, h * 0.62f))
            }
            UiIcon.PAYMENTS -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.12f, h * 0.24f),
                    size = Size(w * 0.76f, h * 0.52f),
                    cornerRadius = CornerRadius(w * 0.12f, w * 0.12f),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.12f, h * 0.42f), Offset(w * 0.88f, h * 0.42f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.26f, h * 0.62f), Offset(w * 0.48f, h * 0.62f), sw, StrokeCap.Round)
            }
            UiIcon.SUPPORT -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    lineTo(w * 0.84f, h * 0.26f)
                    lineTo(w * 0.80f, h * 0.56f)
                    quadraticTo(w * 0.74f, h * 0.78f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.26f, h * 0.78f, w * 0.20f, h * 0.56f)
                    lineTo(w * 0.16f, h * 0.26f)
                    close()
                }
                if (filled) drawPath(p, tint.copy(alpha = 0.22f))
                drawPath(p, tint, style = stroke)
                drawLine(tint, Offset(w * 0.37f, h * 0.50f), Offset(w * 0.46f, h * 0.60f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.46f, h * 0.60f), Offset(w * 0.65f, h * 0.40f), sw, StrokeCap.Round)
            }
            UiIcon.REFRESH -> {
                drawArc(
                    color = tint,
                    startAngle = -30f,
                    sweepAngle = 290f,
                    useCenter = false,
                    topLeft = Offset(w * 0.18f, h * 0.18f),
                    size = Size(w * 0.64f, h * 0.64f),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.72f, h * 0.18f), Offset(w * 0.82f, h * 0.34f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.82f, h * 0.34f), Offset(w * 0.64f, h * 0.34f), sw, StrokeCap.Round)
            }
            UiIcon.CHECK -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.52f)
                    lineTo(w * 0.42f, h * 0.72f)
                    lineTo(w * 0.80f, h * 0.30f)
                }
                drawPath(p, tint, style = Stroke(width = sw * 1.25f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            UiIcon.SHIELD -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    lineTo(w * 0.82f, h * 0.24f)
                    lineTo(w * 0.80f, h * 0.56f)
                    quadraticTo(w * 0.72f, h * 0.78f, w * 0.50f, h * 0.88f)
                    quadraticTo(w * 0.28f, h * 0.78f, w * 0.20f, h * 0.56f)
                    lineTo(w * 0.18f, h * 0.24f)
                    close()
                }
                drawPath(p, tint, style = stroke)
            }
            UiIcon.DOC -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.22f, h * 0.14f),
                    size = Size(w * 0.56f, h * 0.72f),
                    cornerRadius = CornerRadius(w * 0.10f, w * 0.10f),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.34f, h * 0.36f), Offset(w * 0.66f, h * 0.36f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.52f), Offset(w * 0.66f, h * 0.52f), sw, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.34f, h * 0.68f), Offset(w * 0.54f, h * 0.68f), sw, StrokeCap.Round)
            }
            UiIcon.DISPUTE -> {
                drawCircle(tint, w * 0.36f, Offset(w * 0.50f, h * 0.50f), style = stroke)
                drawLine(tint, Offset(w * 0.50f, h * 0.30f), Offset(w * 0.50f, h * 0.54f), sw, StrokeCap.Round)
                drawCircle(tint, w * 0.055f, Offset(w * 0.50f, h * 0.69f))
            }
            UiIcon.PHONE -> {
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
                drawPath(p, tint, style = stroke)
            }
            UiIcon.MAIL -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.14f, h * 0.24f),
                    size = Size(w * 0.72f, h * 0.52f),
                    cornerRadius = CornerRadius(w * 0.10f, w * 0.10f),
                    style = stroke,
                )
                val p = Path().apply {
                    moveTo(w * 0.18f, h * 0.30f)
                    lineTo(w * 0.50f, h * 0.56f)
                    lineTo(w * 0.82f, h * 0.30f)
                }
                drawPath(p, tint, style = stroke)
            }
            UiIcon.UPI -> {
                val p = Path().apply {
                    moveTo(w * 0.56f, h * 0.14f)
                    lineTo(w * 0.24f, h * 0.54f)
                    lineTo(w * 0.48f, h * 0.54f)
                    lineTo(w * 0.44f, h * 0.86f)
                    lineTo(w * 0.76f, h * 0.46f)
                    lineTo(w * 0.52f, h * 0.46f)
                    close()
                }
                drawPath(p, tint)
            }
            UiIcon.SETTINGS -> {
                drawCircle(tint, w * 0.16f, Offset(w * 0.50f, h * 0.50f), style = stroke)
                drawCircle(tint, w * 0.34f, Offset(w * 0.50f, h * 0.50f), style = Stroke(width = sw * 1.1f))
            }
        }
    }
}
