package `in`.emiguard.portal.ui

import androidx.compose.material3.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// Corporate presentation only. Generated semantic tokens also power the native admin.
private fun contrastContent(background: Color): Color =
    if (background.luminance() > 0.179f) Color.Black else Color.White

private data class CorporatePalette(
    val background: Color,
    val surface: Color,
    val surfaceSubtle: Color,
    val surfaceSunken: Color,
    val border: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val hero: Color,
    val onHero: Color,
    val heroMuted: Color,
    val accent: Color,
    val accentBright: Color,
    val accentSoft: Color,
    val success: Color,
    val successSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    val danger: Color,
    val dangerSoft: Color,
    val info: Color,
    val infoSoft: Color,
)

private val corporateLight = CorporatePalette(
    background = EmiGeneratedTokens.Light.background,
    surface = EmiGeneratedTokens.Light.surface,
    surfaceSubtle = EmiGeneratedTokens.Light.surfaceSubtle,
    surfaceSunken = EmiGeneratedTokens.Light.surfaceSunken,
    border = EmiGeneratedTokens.Light.border,
    textPrimary = EmiGeneratedTokens.Light.textPrimary,
    textSecondary = EmiGeneratedTokens.Light.textSecondary,
    textMuted = EmiGeneratedTokens.Light.textMuted,
    hero = EmiGeneratedTokens.Light.hero,
    onHero = EmiGeneratedTokens.Light.onHero,
    heroMuted = EmiGeneratedTokens.Light.heroMuted,
    accent = EmiGeneratedTokens.Light.accent,
    accentBright = EmiGeneratedTokens.Light.accentBright,
    accentSoft = EmiGeneratedTokens.Light.accentSoft,
    success = EmiGeneratedTokens.Light.success,
    successSoft = EmiGeneratedTokens.Light.successSoft,
    warning = EmiGeneratedTokens.Light.warning,
    warningSoft = EmiGeneratedTokens.Light.warningSoft,
    danger = EmiGeneratedTokens.Light.danger,
    dangerSoft = EmiGeneratedTokens.Light.dangerSoft,
    info = EmiGeneratedTokens.Light.info,
    infoSoft = EmiGeneratedTokens.Light.infoSoft,
)

private val corporateDark = CorporatePalette(
    background = EmiGeneratedTokens.Dark.background,
    surface = EmiGeneratedTokens.Dark.surface,
    surfaceSubtle = EmiGeneratedTokens.Dark.surfaceSubtle,
    surfaceSunken = EmiGeneratedTokens.Dark.surfaceSunken,
    border = EmiGeneratedTokens.Dark.border,
    textPrimary = EmiGeneratedTokens.Dark.textPrimary,
    textSecondary = EmiGeneratedTokens.Dark.textSecondary,
    textMuted = EmiGeneratedTokens.Dark.textMuted,
    hero = EmiGeneratedTokens.Dark.hero,
    onHero = EmiGeneratedTokens.Dark.onHero,
    heroMuted = EmiGeneratedTokens.Dark.heroMuted,
    accent = EmiGeneratedTokens.Dark.accent,
    accentBright = EmiGeneratedTokens.Dark.accentBright,
    accentSoft = EmiGeneratedTokens.Dark.accentSoft,
    success = EmiGeneratedTokens.Dark.success,
    successSoft = EmiGeneratedTokens.Dark.successSoft,
    warning = EmiGeneratedTokens.Dark.warning,
    warningSoft = EmiGeneratedTokens.Dark.warningSoft,
    danger = EmiGeneratedTokens.Dark.danger,
    dangerSoft = EmiGeneratedTokens.Dark.dangerSoft,
    info = EmiGeneratedTokens.Dark.info,
    infoSoft = EmiGeneratedTokens.Dark.infoSoft,
)

private val corporateOcean = CorporatePalette(
    background = EmiGeneratedTokens.Ocean.background,
    surface = EmiGeneratedTokens.Ocean.surface,
    surfaceSubtle = EmiGeneratedTokens.Ocean.surfaceSubtle,
    surfaceSunken = EmiGeneratedTokens.Ocean.surfaceSunken,
    border = EmiGeneratedTokens.Ocean.border,
    textPrimary = EmiGeneratedTokens.Ocean.textPrimary,
    textSecondary = EmiGeneratedTokens.Ocean.textSecondary,
    textMuted = EmiGeneratedTokens.Ocean.textMuted,
    hero = EmiGeneratedTokens.Ocean.hero,
    onHero = EmiGeneratedTokens.Ocean.onHero,
    heroMuted = EmiGeneratedTokens.Ocean.heroMuted,
    accent = EmiGeneratedTokens.Ocean.accent,
    accentBright = EmiGeneratedTokens.Ocean.accentBright,
    accentSoft = EmiGeneratedTokens.Ocean.accentSoft,
    success = EmiGeneratedTokens.Ocean.success,
    successSoft = EmiGeneratedTokens.Ocean.successSoft,
    warning = EmiGeneratedTokens.Ocean.warning,
    warningSoft = EmiGeneratedTokens.Ocean.warningSoft,
    danger = EmiGeneratedTokens.Ocean.danger,
    dangerSoft = EmiGeneratedTokens.Ocean.dangerSoft,
    info = EmiGeneratedTokens.Ocean.info,
    infoSoft = EmiGeneratedTokens.Ocean.infoSoft,
)

private val corporateEditorial = CorporatePalette(
    background = EmiGeneratedTokens.Editorial.background,
    surface = EmiGeneratedTokens.Editorial.surface,
    surfaceSubtle = EmiGeneratedTokens.Editorial.surfaceSubtle,
    surfaceSunken = EmiGeneratedTokens.Editorial.surfaceSunken,
    border = EmiGeneratedTokens.Editorial.border,
    textPrimary = EmiGeneratedTokens.Editorial.textPrimary,
    textSecondary = EmiGeneratedTokens.Editorial.textSecondary,
    textMuted = EmiGeneratedTokens.Editorial.textMuted,
    hero = EmiGeneratedTokens.Editorial.hero,
    onHero = EmiGeneratedTokens.Editorial.onHero,
    heroMuted = EmiGeneratedTokens.Editorial.heroMuted,
    accent = EmiGeneratedTokens.Editorial.accent,
    accentBright = EmiGeneratedTokens.Editorial.accentBright,
    accentSoft = EmiGeneratedTokens.Editorial.accentSoft,
    success = EmiGeneratedTokens.Editorial.success,
    successSoft = EmiGeneratedTokens.Editorial.successSoft,
    warning = EmiGeneratedTokens.Editorial.warning,
    warningSoft = EmiGeneratedTokens.Editorial.warningSoft,
    danger = EmiGeneratedTokens.Editorial.danger,
    dangerSoft = EmiGeneratedTokens.Editorial.dangerSoft,
    info = EmiGeneratedTokens.Editorial.info,
    infoSoft = EmiGeneratedTokens.Editorial.infoSoft,
)

private fun contrastRatio(first: Color, second: Color): Float {
    val a = first.luminance()
    val b = second.luminance()
    return (maxOf(a, b) + 0.05f) / (minOf(a, b) + 0.05f)
}
private fun CorporatePalette.readableAccent(): Color =
    if (contrastRatio(accent, surface) >= 4.5f && contrastRatio(accent, accentSoft) >= 4.5f) accent
    else if (contrastRatio(accentBright, surface) >= 4.5f && contrastRatio(accentBright, accentSoft) >= 4.5f) accentBright
    else textPrimary

private fun CorporatePalette.semanticColors() = EmiSemanticColors(
    border = border,
    hero = hero,
    heroEnd = hero,
    onHero = onHero,
    heroMuted = heroMuted,
    brandAccent = readableAccent(),
    brandBright = readableAccent(),
    brandSoft = accentSoft,
    success = success,
    successSoft = successSoft,
    warning = warning,
    warningSoft = warningSoft,
    danger = danger,
    dangerSoft = dangerSoft,
    info = info,
    infoSoft = infoSoft,
    subtleSurface = surfaceSubtle,
    elevatedSurface = surface,
)

private fun CorporatePalette.colorScheme(isDark: Boolean): ColorScheme {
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

internal val CorporateTypography = Typography(
    headlineLarge = TextStyle(fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp, fontFeatureSettings = "tnum"),
    headlineMedium = TextStyle(fontSize = 22.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.25).sp, fontFeatureSettings = "tnum"),
    headlineSmall = TextStyle(fontSize = 20.sp, lineHeight = 27.sp, fontWeight = FontWeight.SemiBold),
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

private fun corporatePalette(mode: EmiThemeMode, dark: Boolean): CorporatePalette = when (mode) {
    EmiThemeMode.OCEAN -> corporateOcean
    EmiThemeMode.EDITORIAL -> corporateEditorial
    else -> if (dark) corporateDark else corporateLight
}
internal fun corporateTokens(mode: EmiThemeMode, dark: Boolean) = corporatePalette(mode, dark).semanticColors()
internal fun corporateScheme(mode: EmiThemeMode, dark: Boolean) = corporatePalette(mode, dark).colorScheme(dark)
