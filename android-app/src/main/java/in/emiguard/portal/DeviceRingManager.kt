package `in`.emiguard.portal

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Receiver invoked when the user taps "Stop Ringing" on the alarm notification.
 */
class StopRingReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == DeviceRingManager.ACTION_STOP_RING) {
            DeviceRingManager.stop(context)
        }
    }
}

internal enum class RingStartOutcome {
    STARTED,
    ALREADY_RINGING,
    COOLDOWN_ACTIVE,
    BLOCKED_NOTIFICATIONS,
    PREPARE_FAILED,
}

/**
 * Loud alarm-stream phone ringer for EMIGuard (uses the configured device volume).
 * Auto-stops after 30 seconds and always shows a clear ongoing notification with
 * a one-tap "Stop Ringing" action so the user stays in full control.
 */
internal object DeviceRingManager {
    const val ACTION_STOP_RING = "in.emiguard.portal.ACTION_STOP_RING"
    private const val CHANNEL_ID = "emiguard_local_ring"
    private const val NOTIFICATION_ID = 202607
    private const val AUTO_STOP_MS = 30_000L

    private val mainHandler = Handler(Looper.getMainLooper())
    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var stopRunnable: Runnable? = null

    private val _isRinging = MutableStateFlow(false)
    val isRinging = _isRinging.asStateFlow()

    private var lastStart: Long? = null
    private val _status = MutableStateFlow("")
    val status = _status.asStateFlow()

    @Synchronized
    fun start(
        context: Context,
        onVerified: ((Boolean, String?) -> Unit)? = null,
    ): RingStartOutcome {
        if (mediaPlayer != null) {
            onVerified?.invoke(_isRinging.value, null)
            return RingStartOutcome.ALREADY_RINGING
        }
        val app = context.applicationContext
        val now = android.os.SystemClock.elapsedRealtime()
        if (!AssistanceRules.canStart(lastStart, now)) {
            _status.value = "Wait one minute between alerts."
            onVerified?.invoke(false, "1-minute ring cooldown active")
            return RingStartOutcome.COOLDOWN_ACTIVE
        }
        val nm = app.getSystemService(NotificationManager::class.java)
        if (nm == null || !nm.areNotificationsEnabled() ||
            nm.getNotificationChannel(CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE) {
            _status.value = "Enable phone alert notifications first."
            onVerified?.invoke(false, "Alert notifications disabled on device")
            return RingStartOutcome.BLOCKED_NOTIFICATIONS
        }
        try {
            val player = MediaPlayer()
            mediaPlayer = player
            player.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            player.setDataSource(app, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            player.isLooping = true
            player.setOnErrorListener { current, what, extra ->
                if (mediaPlayer === current) {
                    failed(app)
                    onVerified?.invoke(false, "MediaPlayer error ($what/$extra)")
                }
                true
            }
            player.setOnPreparedListener { current ->
                if (mediaPlayer !== current) return@setOnPreparedListener
                try {
                    showNotification(app, "Started on this phone. Stops automatically after 30 seconds.")
                    current.start()
                    check(current.isPlaying)
                    _isRinging.value = true
                    _status.value = "Playing at your current alarm volume."
                    vibrator = getVibrator(app)
                    runCatching {
                        vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 400, 800), 0))
                    }
                    onVerified?.invoke(true, "Alarm stream playing at current device volume")
                } catch (err: Exception) {
                    failed(app)
                    onVerified?.invoke(false, err.message ?: "Playback start failed")
                }
            }
            lastStart = now
            _status.value = "Preparing alert…"
            stopRunnable = Runnable { stop(app) }.also { mainHandler.postDelayed(it, AUTO_STOP_MS) }
            player.prepareAsync()
            return RingStartOutcome.STARTED
        } catch (err: Exception) {
            failed(app)
            onVerified?.invoke(false, err.message ?: "Ring initialization failed")
            return RingStartOutcome.PREPARE_FAILED
        }
    }

    private fun failed(context: Context) {
        stop(context)
        _status.value = "Unable to play the alarm. Check notification and audio settings."
    }

    @Synchronized
    fun stop(context: Context) {
        val appContext = context.applicationContext
        stopRunnable?.let { mainHandler.removeCallbacks(it) }
        stopRunnable = null

        runCatching {
            mediaPlayer?.let { p ->
                p.setOnPreparedListener(null)
                p.release()
            }
        }
        mediaPlayer = null

        runCatching { vibrator?.cancel() }
        vibrator = null

        runCatching {
            val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIFICATION_ID)
        }
        _isRinging.value = false
        _status.value = ""
    }

    private fun getVibrator(context: Context): Vibrator? = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
            vm.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
    }.getOrNull()

    private fun showNotification(context: Context, message: String) {
        run {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Phone Ring Alert",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Alerts you start on this phone"
                setSound(null, null)
            }
            nm.createNotificationChannel(channel)

            val openIntent = PendingIntent.getActivity(
                context,
                1,
                Intent(context, CustomerActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val stopIntent = PendingIntent.getBroadcast(
                context,
                2,
                Intent(context, StopRingReceiver::class.java).setAction(ACTION_STOP_RING),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val notification = android.app.Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_emiguard)
                .setContentTitle("EMIGuard · Ringing phone")
                .setContentText(message)
                .setOngoing(true)
                .setContentIntent(openIntent)
                .addAction(
                    android.app.Notification.Action.Builder(
                        null,
                        "Stop Ringing",
                        stopIntent,
                    ).build()
                )
                .build()
            nm.notify(NOTIFICATION_ID, notification)
        }
    }
}
