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
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.Surface
import android.view.TextureView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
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
    var torchOn by remember { mutableStateOf(false) }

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

    val accentIndigo = Color(0xFF4F39F6)
    val accentIndigoSoft = Color(0xFFA5B4FC)

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF0B0E14),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, style = MaterialTheme.typography.titleLarge, color = Color.White)
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = Color(0xFFB8BEC9))
                }
                TextButton(onClick = onDismiss) {
                    Text("Close", color = accentIndigoSoft, style = MaterialTheme.typography.labelLarge)
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color(0xFF151922)),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    manualEntry -> Column(
                        modifier = Modifier.fillMaxWidth().padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Text("Enter agreement code manually", style = MaterialTheme.typography.titleMedium, color = Color.White)
                        OutlinedTextField(
                            value = manualCode,
                            onValueChange = { manualCode = it.take(128) },
                            label = { Text("Agreement code") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                focusedBorderColor = accentIndigo,
                                unfocusedBorderColor = Color(0xFF4B5563),
                                focusedLabelColor = accentIndigoSoft,
                                unfocusedLabelColor = Color(0xFF9CA3AF),
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            enabled = `in`.emiguard.portal.CustomerInvitation.code(manualCode) != null,
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = accentIndigo),
                            modifier = Modifier.fillMaxWidth().height(50.dp),
                            onClick = {
                                val code = manualCode.trim()
                                manualCode = ""
                                onScanned(code)
                            },
                        ) { Text("Link agreement", color = Color.White) }
                    }
                    cameraError != null -> Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        EmiIcon(EmiIconKind.WARNING, Color(0xFFFCA5A5), 32.dp)
                        Text(cameraError.orEmpty(), color = Color(0xFFFCA5A5), style = MaterialTheme.typography.bodyMedium)
                        Button(
                            colors = ButtonDefaults.buttonColors(containerColor = accentIndigo),
                            onClick = {
                                cameraError = null
                                permissionLauncher.launch(Manifest.permission.CAMERA)
                            },
                        ) { Text("Try camera again", color = Color.White) }
                    }
                    !hasPermission -> Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        EmiIcon(EmiIconKind.QR, Color.White, 34.dp)
                        Text("Allow camera access to scan the agreement QR code.", color = Color.White, style = MaterialTheme.typography.bodyMedium)
                        Button(
                            colors = ButtonDefaults.buttonColors(containerColor = accentIndigo),
                            onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                        ) { Text("Allow camera", color = Color.White) }
                    }
                    else -> {
                        Camera2QrPreview(
                            torchEnabled = torchOn,
                            onScanned = onScanned,
                            onError = { cameraError = it },
                        )
                        ScannerViewfinderOverlay(accent = accentIndigo)
                        // Floating Torch Toggle
                        Surface(
                            onClick = { torchOn = !torchOn },
                            shape = CircleShape,
                            color = if (torchOn) accentIndigo else Color(0xCC11161F),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.25f)),
                            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 22.dp).size(52.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                EmiIcon(EmiIconKind.TORCH, Color.White, 22.dp, filled = torchOn)
                            }
                        }
                    }
                }
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (allowManualAgreementCode) {
                    OutlinedButton(
                        modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, Color(0xFF374151)),
                        onClick = { manualEntry = !manualEntry; manualCode = "" },
                    ) {
                        Text(if (manualEntry) "Use camera" else "Enter code", color = Color.White)
                    }
                }
                OutlinedButton(
                    modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, Color(0xFF374151)),
                    onClick = onDismiss,
                ) {
                    Text("Cancel", color = Color(0xFFD1D5DB))
                }
            }
        }
    }
}

@Composable
private fun ScannerViewfinderOverlay(accent: Color) {
    val scanLinePos by rememberInfiniteTransition(label = "scan-beam").animateFloat(
        initialValue = 0.08f,
        targetValue = 0.92f,
        animationSpec = infiniteRepeatable(tween(1900, easing = LinearEasing), RepeatMode.Reverse),
        label = "beam-y",
    )
    Canvas(
        modifier = Modifier
            .fillMaxSize()
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen },
    ) {
        val boxSide = (size.minDimension * 0.68f).coerceAtMost(260.dp.toPx())
        val left = (size.width - boxSide) / 2f
        val top = (size.height - boxSide) / 2f
        val radius = 22.dp.toPx()

        // Dimmed scrim with transparent center cutout
        drawRect(Color(0xA6090C12))
        drawRoundRect(
            color = Color.Transparent,
            topLeft = Offset(left, top),
            size = Size(boxSide, boxSide),
            cornerRadius = CornerRadius(radius, radius),
            blendMode = BlendMode.Clear,
        )

        // Subtle animated laser line inside viewfinder
        val lineY = top + boxSide * scanLinePos
        drawLine(
            brush = Brush.horizontalGradient(
                listOf(Color.Transparent, accent.copy(alpha = 0.9f), Color.Transparent),
                startX = left + 16f,
                endX = left + boxSide - 16f,
            ),
            start = Offset(left + 16f, lineY),
            end = Offset(left + boxSide - 16f, lineY),
            strokeWidth = 3.dp.toPx(),
            cap = StrokeCap.Round,
        )

        // Crisp L-shaped corner brackets
        val stroke = 4.dp.toPx()
        val len = 28.dp.toPx()
        val right = left + boxSide
        val bottom = top + boxSide
        // Top-left
        drawLine(accent, Offset(left, top + len), Offset(left, top), stroke, StrokeCap.Round)
        drawLine(accent, Offset(left, top), Offset(left + len, top), stroke, StrokeCap.Round)
        // Top-right
        drawLine(accent, Offset(right - len, top), Offset(right, top), stroke, StrokeCap.Round)
        drawLine(accent, Offset(right, top), Offset(right, top + len), stroke, StrokeCap.Round)
        // Bottom-left
        drawLine(accent, Offset(left, bottom - len), Offset(left, bottom), stroke, StrokeCap.Round)
        drawLine(accent, Offset(left, bottom), Offset(left + len, bottom), stroke, StrokeCap.Round)
        // Bottom-right
        drawLine(accent, Offset(right - len, bottom), Offset(right, bottom), stroke, StrokeCap.Round)
        drawLine(accent, Offset(right, bottom), Offset(right, bottom - len), stroke, StrokeCap.Round)
    }
}

@SuppressLint("MissingPermission")
@Composable
private fun Camera2QrPreview(
    torchEnabled: Boolean,
    onScanned: (String) -> Unit,
    onError: (String) -> Unit,
) {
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
    var previewSurface by remember { mutableStateOf<Surface?>(null) }
    var hasFlash by remember { mutableStateOf(false) }
    val bgThread = remember { HandlerThread("emiguard-qr-scan").apply { start() } }
    val bgHandler = remember { Handler(bgThread.looper) }
    val mainHandler = remember { Handler(Looper.getMainLooper()) }

    // Apply live torch toggle whenever user taps the torch pill
    LaunchedEffect(torchEnabled, captureSession, cameraDevice, previewSurface, hasFlash) {
        val cam = cameraDevice ?: return@LaunchedEffect
        val session = captureSession ?: return@LaunchedEffect
        val surface = previewSurface ?: return@LaunchedEffect
        if (!hasFlash) return@LaunchedEffect
        runCatching {
            val req = cam.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                addTarget(surface)
                set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
                set(
                    CaptureRequest.FLASH_MODE,
                    if (torchEnabled) CameraMetadata.FLASH_MODE_TORCH else CameraMetadata.FLASH_MODE_OFF,
                )
            }.build()
            session.setRepeatingRequest(req, null, bgHandler)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            dispatched.set(true)
            runCatching { captureSession?.close() }
            runCatching { cameraDevice?.close() }
            captureSession = null
            cameraDevice = null
            previewSurface = null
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
                    val bitmap: Bitmap? = runCatching { textureView.getBitmap(800, 450) }.getOrNull()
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
                hasFlash = runCatching {
                    manager.getCameraCharacteristics(cameraId).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                }.getOrDefault(false)

                runCatching {
                    manager.openCamera(
                        cameraId,
                        object : CameraDevice.StateCallback() {
                            override fun onOpened(camera: CameraDevice) {
                                cameraDevice = camera
                                val surface = Surface(surfaceTexture)
                                previewSurface = surface
                                runCatching {
                                    @Suppress("DEPRECATION")
                                    camera.createCaptureSession(
                                        listOf(surface),
                                        object : CameraCaptureSession.StateCallback() {
                                            override fun onConfigured(session: CameraCaptureSession) {
                                                captureSession = session
                                                val req = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                                                    addTarget(surface)
                                                    set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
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
                                }.onFailure { latestOnError("Camera preview failed to initialize.") }
                            }
                            override fun onDisconnected(camera: CameraDevice) { camera.close(); cameraDevice = null }
                            override fun onError(camera: CameraDevice, error: Int) {
                                camera.close(); cameraDevice = null
                                latestOnError("Camera error ($error). Close other camera apps and try again.")
                            }
                        },
                        bgHandler,
                    )
                }.onFailure { latestOnError("Unable to open camera. Check permission or paste the code manually.") }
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