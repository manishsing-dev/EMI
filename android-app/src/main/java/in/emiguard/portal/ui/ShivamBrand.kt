package `in`.emiguard.portal.ui

import android.app.Activity
import android.app.KeyguardManager
import android.app.WallpaperManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Rect
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import `in`.emiguard.portal.R
import `in`.emiguard.portal.BuildConfig
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun ShopLogo(size: Dp) {
    if (BuildConfig.IS_CORPORATE_MDM) {
        Surface(shape = RoundedCornerShape(EmiRadius.md), color = colorResource(R.color.fleet_launcher_background),
            modifier = Modifier.size(size)) {
            Image(painter = painterResource(R.drawable.fleet_aegis_mark), contentDescription = "FleetAegis",
                modifier = Modifier.fillMaxSize())
        }
        return
    }
    Surface(
        shape = RoundedCornerShape(EmiRadius.md),
        color = Color.White,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        shadowElevation = 1.dp,
    ) {
        Box(Modifier.size(size).clipToBounds()) {
            Image(
                painter = painterResource(R.drawable.shivam_electronics),
                contentDescription = "Shivam Electronics",
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        scaleX = 1.55f
                        scaleY = 1.55f
                    },
            )
        }
    }
}

@Composable
internal fun ShopHeader() {
    Surface(
        shape = RoundedCornerShape(EmiRadius.lg),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = EmiSpacing.md, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            ShopLogo(56.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = if (BuildConfig.IS_CORPORATE_MDM) "FleetAegis" else "Shivam Electronics",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    EmiIcon(EmiIconKind.SHIELD, MaterialTheme.colorScheme.primary, 13.dp, filled = true)
                    Text(
                        text = if (BuildConfig.IS_CORPORATE_MDM) "Company device portal" else "EMIGuard · Customer portal",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Suppress("DEPRECATION")
@Composable
internal fun AppPrivacyGate(content: @Composable (() -> Unit) -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("emiguard_ui_prefs", Context.MODE_PRIVATE) }
    var locked by remember { mutableStateOf(prefs.getBoolean("privacy_lock", false)) }
    val keyguard = context.getSystemService(KeyguardManager::class.java)
    var message by remember { mutableStateOf("") }

    val confirm = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == Activity.RESULT_OK) {
            prefs.edit().remove("privacy_lock").apply()
            locked = false
            message = ""
        }
    }

    if (!locked) {
        content {
            if (keyguard.isDeviceSecure && prefs.edit().putBoolean("privacy_lock", true).commit()) {
                locked = true
            } else {
                android.widget.Toast.makeText(
                    context,
                    "Set up Android screen security first.",
                    android.widget.Toast.LENGTH_LONG,
                ).show()
            }
        }
        return
    }

    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
        Box(
            modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                shape = RoundedCornerShape(EmiRadius.xl),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth().widthIn(max = 420.dp),
            ) {
                Column(
                    modifier = Modifier
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 24.dp, vertical = 28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    ShopLogo(112.dp)

                    Surface(
                        shape = RoundedCornerShape(EmiRadius.pill),
                        color = MaterialTheme.colorScheme.primaryContainer,
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            EmiIcon(EmiIconKind.LOCK, MaterialTheme.colorScheme.onPrimaryContainer, 14.dp)
                            Text(
                                "Privacy lock active",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        }
                    }

                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            if (BuildConfig.IS_CORPORATE_MDM) "FleetAegis is locked" else "EMIGuard is locked",
                            style = MaterialTheme.typography.headlineSmall,
                            textAlign = TextAlign.Center,
                        )
                        Text(
                            if (BuildConfig.IS_CORPORATE_MDM) "Verify with your phone’s PIN, pattern, or fingerprint to view your company device portal." else "Verify with your phone’s PIN, pattern, or fingerprint to view your EMI account.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                    }

                    Button(
                        onClick = {
                            val intent = keyguard.createConfirmDeviceCredentialIntent(
                                if (BuildConfig.IS_CORPORATE_MDM) "FleetAegis" else "Shivam Electronics",
                                if (BuildConfig.IS_CORPORATE_MDM) "Unlock FleetAegis" else "Unlock EMIGuard",
                            )
                            if (intent == null) {
                                message = "Set up screen security in Android Settings, then try again."
                            } else {
                                runCatching { confirm.launch(intent) }
                                    .onFailure { message = "Android verification unavailable." }
                            }
                        },
                        shape = RoundedCornerShape(EmiRadius.md),
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                    ) {
                        EmiIcon(EmiIconKind.LOCK, MaterialTheme.colorScheme.onPrimary, 17.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(if (BuildConfig.IS_CORPORATE_MDM) "Unlock FleetAegis" else "Unlock EMIGuard", style = MaterialTheme.typography.labelLarge)
                    }

                    if (message.isNotEmpty()) {
                        Surface(
                            shape = RoundedCornerShape(EmiRadius.sm),
                            color = MaterialTheme.colorScheme.errorContainer,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = message,
                                modifier = Modifier.padding(12.dp),
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                style = MaterialTheme.typography.bodySmall,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun wallpaperFile(context: Context): File {
    val file = File(context.cacheDir, "shop-wallpaper/shivam.png")
    file.parentFile?.mkdirs()
    val logo = BitmapFactory.decodeResource(context.resources, R.drawable.shivam_electronics)
    val page = Bitmap.createBitmap(1080, 2400, Bitmap.Config.ARGB_8888)
    try {
        val canvas = Canvas(page)
        canvas.drawColor(0xFFFFF9F2.toInt())
        canvas.drawBitmap(
            logo,
            null,
            Rect(0, 660, 1080, 1740),
            android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG),
        )
        file.outputStream().use { check(page.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        return file
    } finally {
        logo.recycle()
        page.recycle()
    }
}

@Composable
internal fun ShopWallpaper() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }

    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png")) { uri ->
        if (uri != null) scope.launch {
            busy = true
            try {
                withContext(Dispatchers.IO) {
                    checkNotNull(context.contentResolver.openOutputStream(uri)).use { output ->
                        wallpaperFile(context).inputStream().use { it.copyTo(output) }
                    }
                }
                message = "Wallpaper saved. Choose it in Android’s wallpaper settings."
            } catch (e: Exception) {
                message = "Could not save the wallpaper."
            } finally {
                busy = false
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        LostDevicePreview()
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Shop lock screen wallpaper", style = MaterialTheme.typography.titleSmall)
            Text(
                "Choose Lock screen in the Android preview. Only the shop logo appears on the wallpaper.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                enabled = !busy,
                shape = RoundedCornerShape(EmiRadius.md),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.weight(1f).defaultMinSize(minHeight = 46.dp),
                onClick = {
                    scope.launch {
                        busy = true
                        message = ""
                        try {
                            val file = withContext(Dispatchers.IO) { wallpaperFile(context) }
                            val uri = FileProvider.getUriForFile(context, context.packageName + ".wallpaper", file)
                            val intent = WallpaperManager.getInstance(context).getCropAndSetWallpaperIntent(uri)
                            context.startActivity(intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            message = "Preview unavailable. Save the image and open it in your gallery."
                        } finally {
                            busy = false
                        }
                    }
                },
            ) {
                Text(if (busy) "Preparing…" else "Preview", maxLines = 1)
            }
            FilledTonalButton(
                enabled = !busy,
                shape = RoundedCornerShape(EmiRadius.md),
                modifier = Modifier.weight(1f).defaultMinSize(minHeight = 46.dp),
                onClick = { save.launch("Shivam-Electronics.png") },
            ) {
                Text("Save PNG", maxLines = 1)
            }
        }
        if (message.isNotEmpty()) {
            Surface(
                shape = RoundedCornerShape(EmiRadius.sm),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    message,
                    modifier = Modifier.padding(10.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun LostDevicePreview() {
    var showing by remember { mutableStateOf(false) }
    OutlinedButton(
        onClick = { showing = true },
        shape = RoundedCornerShape(EmiRadius.md),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 46.dp),
    ) {
        EmiIcon(EmiIconKind.SHIELD, MaterialTheme.colorScheme.primary, 16.dp)
        Spacer(Modifier.width(8.dp))
        Text("Preview lost-device recovery screen")
    }
    if (showing) {
        AlertDialog(
            onDismissRequest = { showing = false },
            shape = RoundedCornerShape(EmiRadius.xl),
            icon = { ShopLogo(64.dp) },
            title = { Text("Device reported lost", fontWeight = FontWeight.SemiBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        shape = RoundedCornerShape(EmiRadius.pill),
                        color = MaterialTheme.colorScheme.primaryContainer,
                    ) {
                        Text(
                            "Preview only",
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                    }
                    Text(
                        if (BuildConfig.IS_CORPORATE_MDM) "If you found this phone, contact the company for help returning it." else "If you found this phone, contact Shivam Electronics for help returning it.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        "In an emergency, use the phone’s emergency calling feature (112 / 100 / 108).",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = {
                Button(onClick = { showing = false }, shape = RoundedCornerShape(EmiRadius.pill)) {
                    Text("Close preview")
                }
            },
        )
    }
}