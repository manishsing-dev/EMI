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
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.*
import `in`.emiguard.portal.R

@Composable
internal fun ShopLogo(size: Dp) {
    Surface(shape = RoundedCornerShape(18.dp), color = Color.White) {
        Box(Modifier.size(size).clipToBounds()) {
            Image(painterResource(R.drawable.shivam_electronics), "Shivam Electronics",
                Modifier.fillMaxSize().graphicsLayer { scaleX = 1.55f; scaleY = 1.55f })
        }
    }
}

@Composable
internal fun ShopHeader() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        ShopLogo(80.dp)
        Column(Modifier.weight(1f)) {
            Text("Shivam Electronics", style = MaterialTheme.typography.titleLarge)
            Text("EMIGuard · Customer portal", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                android.widget.Toast.makeText(context, "Set up Android screen security first.", android.widget.Toast.LENGTH_LONG).show()
            }
        }
        return
    }
    Box(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            ShopLogo(164.dp)
            Text("EMIGuard is locked", style = MaterialTheme.typography.headlineSmall)
            Text("Use your phone’s screen lock to view your EMI account.")
            Button(onClick = {
                val intent = keyguard.createConfirmDeviceCredentialIntent("Shivam Electronics", "Unlock EMIGuard")
                if (intent == null) message = "Set up screen security in Android Settings, then try again."
                else runCatching { confirm.launch(intent) }.onFailure { message = "Android verification unavailable." }
            }) { Text("Unlock app") }
            if (message.isNotEmpty()) Text(message, color = MaterialTheme.colorScheme.error)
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
        canvas.drawBitmap(logo, null, Rect(0,660,1080,1740), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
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
            } catch (e: Exception) { message = "Could not save the wallpaper." }
            finally { busy = false }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        LostDevicePreview()
        Text("Shop wallpaper", style = MaterialTheme.typography.titleMedium)
        Text("Choose Lock screen in the Android preview. Only the shop logo appears on the wallpaper.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedButton(enabled = !busy, onClick = {
            scope.launch {
                busy = true
                message = ""
                try {
                    val file = withContext(Dispatchers.IO) { wallpaperFile(context) }
                    val uri = FileProvider.getUriForFile(context, context.packageName + ".wallpaper", file)
                    val intent = WallpaperManager.getInstance(context).getCropAndSetWallpaperIntent(uri)
                    context.startActivity(intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                } catch (e: CancellationException) { throw e }
                catch (e: Exception) { message = "Preview unavailable. Save the image and open it in your gallery." }
                finally { busy = false }
            }
        }) { Text(if (busy) "Preparing…" else "Preview lock screen wallpaper") }
        TextButton(enabled = !busy, onClick = { save.launch("Shivam-Electronics.png") }) { Text("Save wallpaper image") }
        if (message.isNotEmpty()) Text(message, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun LostDevicePreview() {
    var showing by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { showing = true }) { Text("Preview lost-device screen") }
    if (showing) {
        AlertDialog(
            onDismissRequest = { showing = false },
            icon = { ShopLogo(72.dp) },
            title = { Text("Device reported lost") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Preview only", style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary)
                    Text("If you found this phone, contact Shivam Electronics for help returning it.")
                    Text("In an emergency, use the phone’s emergency calling feature.",
                        style = MaterialTheme.typography.bodySmall)
                }
            },
            confirmButton = {
                TextButton(onClick = { showing = false }) { Text("Close preview") }
            }
        )
    }
}
