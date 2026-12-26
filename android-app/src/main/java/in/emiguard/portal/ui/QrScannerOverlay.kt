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
import kotlin.math.roundToInt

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
    var invalidQr by remember { mutableStateOf(false) }
    var torchOn by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasPermission = granted
        cameraError = if (granted) null else if (allowManualAgreementCode)
            "Camera permission is needed to scan. You can enter the agreement code instead."
        else "Camera permission is needed to scan. You can enter the activation details on the previous screen."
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
                            isError = manualCode.isNotBlank() && `in`.emiguard.portal.CustomerInvitation.code(manualCode) == null,
                            supportingText = {
                                Text("Enter the customer agreement code, not a device activation code.", color = Color(0xFFB8BEC9))
                            },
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
                                hasPermission = context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                                if (!hasPermission) permissionLauncher.launch(Manifest.permission.CAMERA)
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
                            acceptText = { raw -> !allowManualAgreementCode || `in`.emiguard.portal.CustomerInvitation.code(raw) != null },
                            onInvalid = { invalidQr = true },
                            onScanned = onScanned,
                            onError = { cameraError = it },
                        )
                        ScannerViewfinderOverlay(accent = accentIndigo)
                        if (invalidQr) {
                            Text(
                                "This is not a customer agreement QR. Ask your shop for the correct code.",
                                color = Color.White,
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.align(Alignment.TopCenter).padding(12.dp).background(Color(0xCC11161F), RoundedCornerShape(10.dp)).padding(10.dp),
                            )
                        }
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
                        onClick = { manualEntry = !manualEntry; manualCode = ""; invalidQr = false },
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

/**
 * Keep portrait and landscape scan images proportional to the actual preview.
 * Bound the longest edge so the camera loop never allocates full-screen captures.
 */
internal fun scanFrameSize(width: Int, height: Int, maxEdge: Int = 960): Pair<Int, Int>? {
    if (width <= 0 || height <= 0 || maxEdge <= 0) return null
    val scale = minOf(1.0, maxEdge.toDouble() / maxOf(width, height))
    return (width * scale).roundToInt().coerceAtLeast(1) to
        (height * scale).roundToInt().coerceAtLeast(1)
}

@SuppressLint("MissingPermission")
@Composable
private fun Camera2QrPreview(
    torchEnabled: Boolean,
    acceptText: (String) -> Boolean,
    onInvalid: () -> Unit,
    onScanned: (String) -> Unit,
    onError: (String) -> Unit,
) {
    val latestOnScanned by rememberUpdatedState(onScanned)
    val latestAcceptText by rememberUpdatedState(acceptText)
    val latestOnInvalid by rememberUpdatedState(onInvalid)
    val latestOnError by rememberUpdatedState(onError)

    val dispatched = remember { AtomicBoolean(false) }
    val disposed = remember { AtomicBoolean(false) }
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
    var autofocusMode by remember { mutableStateOf(CaptureRequest.CONTROL_AF_MODE_OFF) }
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
                set(CaptureRequest.CONTROL_AF_MODE, autofocusMode)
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
            disposed.set(true)
            dispatched.set(true)
            runCatching { captureSession?.close() }
            runCatching { cameraDevice?.close() }
            captureSession = null
            cameraDevice = null
            runCatching { previewSurface?.release() }
            previewSurface = null
            bgThread.quitSafely()
        }
    }

    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            val textureView = TextureView(ctx)
            // Capture on the view thread, decode off-main. Reuse the bounded buffers
            // and never schedule another capture until the previous decode finishes.
            var frame: Bitmap? = null
            var pixels = IntArray(0)
            var scanInProgress = false
            var surfaceGeneration = 0
            fun reportError(message: String) {
                mainHandler.post {
                    if (!disposed.get() && !dispatched.get()) latestOnError(message)
                }
            }
            val scanRunnable = object : Runnable {
                override fun run() {
                    if (disposed.get() || dispatched.get() || !textureView.isAvailable || scanInProgress || captureSession == null) return
                    val size = scanFrameSize(textureView.width, textureView.height)
                    if (size == null) {
                        mainHandler.postDelayed(this, 350L)
                        return
                    }
                    val (w, h) = size
                    val generation = surfaceGeneration
                    val bitmap = frame?.takeIf { it.width == w && it.height == h }
                        ?: Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also {
                            frame?.recycle()
                            frame = it
                        }
                    val captured = runCatching { textureView.getBitmap(bitmap) }.getOrNull()
                    if (captured == null) {
                        mainHandler.postDelayed(this, 350L)
                        return
                    }
                    scanInProgress = true
                    if (!bgHandler.post {
                        val decoded = runCatching {
                            if (pixels.size != w * h) pixels = IntArray(w * h)
                            captured.getPixels(pixels, 0, w, 0, 0, w, h)
                            val source = RGBLuminanceSource(w, h, pixels)
                            reader.decodeWithState(BinaryBitmap(HybridBinarizer(source))).text.trim()
                        }.getOrNull()
                        reader.reset()
                        mainHandler.post deliver@{
                            scanInProgress = false
                            if (disposed.get() || dispatched.get() || !textureView.isAvailable) return@deliver
                            if (generation != surfaceGeneration) {
                                mainHandler.postDelayed(this, 350L)
                                return@deliver
                            }
                            if (!decoded.isNullOrEmpty()) {
                                if (latestAcceptText(decoded)) {
                                    if (dispatched.compareAndSet(false, true)) latestOnScanned(decoded)
                                    return@deliver
                                }
                                latestOnInvalid()
                            }
                            mainHandler.postDelayed(this, 350L)
                        }
                    }) {
                        scanInProgress = false
                    }
                }
            }

            fun openCamera(surfaceTexture: SurfaceTexture) {
                if (disposed.get()) return
                runCatching {
                    val manager = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                    val cameraId = manager.cameraIdList.firstOrNull { id ->
                        manager.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
                    } ?: manager.cameraIdList.firstOrNull()
                    if (cameraId == null) {
                        reportError("No camera found on this device.")
                        return
                    }
                    val characteristics = manager.getCameraCharacteristics(cameraId)
                    hasFlash = characteristics.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                    val modes = characteristics.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: intArrayOf()
                    autofocusMode = when {
                        CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE in modes -> CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE
                        CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO in modes -> CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO
                        else -> CaptureRequest.CONTROL_AF_MODE_OFF
                    }
                    // Ask Camera2 for a supported surface size, including legacy cameras.
                    val sizes = characteristics.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
                        ?.getOutputSizes(SurfaceTexture::class.java).orEmpty()
                    val preferred = sizes.filter { it.width <= 1920 && it.height <= 1080 }
                        .minByOrNull { kotlin.math.abs(it.width - 1280) + kotlin.math.abs(it.height - 720) }
                        ?: sizes.minByOrNull { it.width.toLong() * it.height }
                    preferred?.let { surfaceTexture.setDefaultBufferSize(it.width, it.height) }
                    manager.openCamera(
                        cameraId,
                        object : CameraDevice.StateCallback() {
                            override fun onOpened(camera: CameraDevice) {
                                if (disposed.get() || !textureView.isAvailable || textureView.surfaceTexture !== surfaceTexture) { camera.close(); return }
                                cameraDevice = camera
                                val surface = Surface(surfaceTexture)
                                previewSurface = surface
                                runCatching {
                                    @Suppress("DEPRECATION")
                                    camera.createCaptureSession(
                                        listOf(surface),
                                        object : CameraCaptureSession.StateCallback() {
                                            override fun onConfigured(session: CameraCaptureSession) {
                                                if (disposed.get() || !textureView.isAvailable || textureView.surfaceTexture !== surfaceTexture) { session.close(); return }
                                                captureSession = session
                                                runCatching {
                                                    val req = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                                                        addTarget(surface)
                                                        set(CaptureRequest.CONTROL_AF_MODE, autofocusMode)
                                                    }.build()
                                                    session.setRepeatingRequest(req, null, bgHandler)
                                                }
                                                    .onSuccess { mainHandler.postDelayed(scanRunnable, 400L) }
                                                    .onFailure { reportError("Camera preview failed. Close other camera apps and try again.") }
                                            }
                                            override fun onConfigureFailed(session: CameraCaptureSession) {
                                                reportError("Could not start camera preview for QR scanning.")
                                            }
                                        },
                                        mainHandler,
                                    )
                                }.onFailure { reportError("Camera preview failed to initialize.") }
                            }
                            override fun onDisconnected(camera: CameraDevice) { camera.close(); cameraDevice = null; reportError("Camera disconnected. Try again.") }
                            override fun onError(camera: CameraDevice, error: Int) {
                                camera.close(); cameraDevice = null
                                reportError("Camera error ($error). Close other camera apps and try again.")
                            }
                        },
                        mainHandler,
                    )
                }.onFailure { reportError("Unable to open the camera. Check permission and try again.") }
            }

            textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
                    surfaceGeneration++
                    openCamera(surface)
                }
                override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {}
                override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                    surfaceGeneration++
                    mainHandler.removeCallbacks(scanRunnable)
                    runCatching { captureSession?.close() }
                    runCatching { cameraDevice?.close() }
                    runCatching { previewSurface?.release() }
                    captureSession = null
                    cameraDevice = null
                    previewSurface = null
                    return true
                }
                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}
            }
            textureView
        },
    )
}