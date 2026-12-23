package `in`.emiguard.portal.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.Surface
import android.view.TextureView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Self-contained Camera2 + ZXing QR code scanner for enrolling the 2nd device APK
 * without typing Agreement IDs or tokens by hand. Uses the already-bundled
 * `com.google.zxing:core` library so no extra Gradle dependencies are needed.
 */
@Composable
internal fun QrScannerOverlay(
    title: String = "Scan EMIGuard QR code",
    subtitle: String = "Point the camera at the QR code shown in the Admin Web portal.",
    onScanned: (String) -> Unit,
    onDismiss: () -> Unit,
    allowManualAgreementCode: Boolean = false,
) {
    val context = LocalContext.current
    var hasPermission by remember {
        mutableStateOf(
            context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var manualEntry by remember { mutableStateOf(false) }
    var manualCode by remember { mutableStateOf("") }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasPermission = granted
        if (!granted) {
            cameraError = "Camera permission is required to scan the QR code."
        }
    }

    LaunchedEffect(Unit) {
        if (!hasPermission) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        color = Color(0xFF0E1014),
    ) {
        Column(
            modifier = Modifier.fillMaxSize().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(title, style = MaterialTheme.typography.titleLarge, color = Color.White)
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = Color(0xFFB8BEC9))
                }
                TextButton(onClick = onDismiss) {
                    Text("Close", color = Color(0xFFFB923C))
                }
            }

            if (allowManualAgreementCode) {
                TextButton(onClick = { manualEntry = !manualEntry; manualCode = "" }) {
                    Text(if (manualEntry) "Back to camera" else "Enter agreement code")
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color(0xFF181B22)),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    manualEntry -> Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(value = manualCode, onValueChange = { manualCode = it.take(128) },
                            label = { Text("Agreement code") }, singleLine = true)
                        Button(enabled = `in`.emiguard.portal.CustomerInvitation.code(manualCode) != null, onClick = {
                            val code = manualCode.trim()
                            manualCode = ""
                            onScanned(code)
                        }) { Text("Link agreement") }
                    }
                    cameraError != null -> {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                cameraError.orEmpty(),
                                color = Color(0xFFFCA5A5),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Button(onClick = {
                                cameraError = null
                                permissionLauncher.launch(Manifest.permission.CAMERA)
                            }) {
                                Text("Try camera again")
                            }
                        }
                    }
                    !hasPermission -> {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                "Allow camera access to scan the agreement QR code.",
                                color = Color.White,
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                                Text("Allow camera")
                            }
                        }
                    }
                    else -> {
                        Camera2QrPreview(
                            onScanned = onScanned,
                            onError = { cameraError = it },
                        )
                        Box(
                            modifier = Modifier
                                .size(240.dp)
                                .border(BorderStroke(3.dp, Color(0xFFEA580C)), RoundedCornerShape(20.dp))
                        )
                    }
                }
            }

            OutlinedButton(
                modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                shape = RoundedCornerShape(50.dp),
                border = BorderStroke(1.dp, Color(0xFF4B5563)),
                onClick = onDismiss,
            ) {
                Text("Cancel and enter manually", color = Color.White)
            }
        }
    }
}

@SuppressLint("MissingPermission")
@Composable
private fun Camera2QrPreview(
    onScanned: (String) -> Unit,
    onError: (String) -> Unit,
) {
    val context = LocalContext.current
    val latestOnScanned by rememberUpdatedState(onScanned)
    val latestOnError by rememberUpdatedState(onError)

    val dispatched = remember { AtomicBoolean(false) }
    val reader = remember {
        MultiFormatReader().apply {
            setHints(
                mapOf(
                    DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
                    DecodeHintType.TRY_HARDER to true,
                )
            )
        }
    }

    var cameraDevice by remember { mutableStateOf<CameraDevice?>(null) }
    var captureSession by remember { mutableStateOf<CameraCaptureSession?>(null) }
    val bgThread = remember { HandlerThread("emiguard-qr-scan").apply { start() } }
    val bgHandler = remember { Handler(bgThread.looper) }
    val mainHandler = remember { Handler(Looper.getMainLooper()) }

    DisposableEffect(Unit) {
        onDispose {
            dispatched.set(true)
            runCatching { captureSession?.close() }
            runCatching { cameraDevice?.close() }
            captureSession = null
            cameraDevice = null
            bgThread.quitSafely()
        }
    }

    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            val textureView = TextureView(ctx)
            val scanRunnable = object : Runnable {
                override fun run() {
                    if (dispatched.get() || !textureView.isAvailable) return
                    val bitmap: Bitmap? = runCatching {
                        // Preserve the 1280x720 camera buffer aspect ratio for ZXing.
                        textureView.getBitmap(800, 450)
                    }.getOrNull()
                    if (bitmap != null) {
                        val w = bitmap.width
                        val h = bitmap.height
                        val pixels = IntArray(w * h)
                        bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
                        bitmap.recycle()

                        val source = RGBLuminanceSource(w, h, pixels)
                        val binary = BinaryBitmap(HybridBinarizer(source))
                        val result = runCatching { reader.decodeWithState(binary) }.getOrNull()
                        reader.reset()

                        val text = result?.text?.trim().orEmpty()
                        if (text.isNotEmpty() && dispatched.compareAndSet(false, true)) {
                            mainHandler.post { latestOnScanned(text) }
                            return
                        }
                    }
                    if (!dispatched.get()) {
                        bgHandler.postDelayed(this, 260L)
                    }
                }
            }

            fun openCamera(surfaceTexture: SurfaceTexture) {
                val manager = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                val cameraId = manager.cameraIdList.firstOrNull { id ->
                    manager.getCameraCharacteristics(id)
                        .get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
                } ?: manager.cameraIdList.firstOrNull()

                if (cameraId == null) {
                    latestOnError("No camera found on this device.")
                    return
                }

                runCatching {
                    manager.openCamera(
                        cameraId,
                        object : CameraDevice.StateCallback() {
                            override fun onOpened(camera: CameraDevice) {
                                cameraDevice = camera
                                val surface = Surface(surfaceTexture)
                                runCatching {
                                    @Suppress("DEPRECATION")
                                    camera.createCaptureSession(
                                        listOf(surface),
                                        object : CameraCaptureSession.StateCallback() {
                                            override fun onConfigured(session: CameraCaptureSession) {
                                                captureSession = session
                                                val req = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                                                    addTarget(surface)
                                                    set(
                                                        CaptureRequest.CONTROL_AF_MODE,
                                                        CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE,
                                                    )
                                                }.build()
                                                runCatching { session.setRepeatingRequest(req, null, bgHandler) }
                                                bgHandler.postDelayed(scanRunnable, 400L)
                                            }

                                            override fun onConfigureFailed(session: CameraCaptureSession) {
                                                latestOnError("Could not start camera preview for QR scanning.")
                                            }
                                        },
                                        bgHandler,
                                    )
                                }.onFailure {
                                    latestOnError("Camera preview failed to initialize.")
                                }
                            }

                            override fun onDisconnected(camera: CameraDevice) {
                                camera.close()
                                cameraDevice = null
                            }

                            override fun onError(camera: CameraDevice, error: Int) {
                                camera.close()
                                cameraDevice = null
                                latestOnError("Camera error ($error). Close other camera apps and try again.")
                            }
                        },
                        bgHandler,
                    )
                }.onFailure {
                    latestOnError("Unable to open camera. Check permission or paste the code manually.")
                }
            }

            textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
                    surface.setDefaultBufferSize(1280, 720)
                    openCamera(surface)
                }
                override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {}
                override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean = true
                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}
            }
            textureView
        },
    )
}
