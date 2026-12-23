package `in`.emiguard.portal

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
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

/**
 * Loud alarm-stream phone ringer for EMIGuard (works even on silent/vibrate).
 * Auto-stops after 60 seconds and always shows a clear ongoing notification with
 * a one-tap "Stop Ringing" action so the user stays in full control.
 */
internal object DeviceRingManager {
    const val ACTION_STOP_RING = "in.emiguard.portal.ACTION_STOP_RING"
    private const val CHANNEL_ID = "emiguard_phone_ring"
    private const val NOTIFICATION_ID = 202607
    private const val AUTO_STOP_MS = 60_000L

    private val mainHandler = Handler(Looper.getMainLooper())
    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var stopRunnable: Runnable? = null

    private val _isRinging = MutableStateFlow(false)
    val isRinging = _isRinging.asStateFlow()

    @Synchronized
    fun start(context: Context, message: String = "EMIGuard alert from your shop"): Boolean {
        val appContext = context.applicationContext
        stop(appContext)

        return try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

            val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val maxAlarm = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            if (maxAlarm > 0) {
                runCatching {
                    val target = (maxAlarm * 0.85).toInt().coerceAtLeast(1)
                    if (audioManager.getStreamVolume(AudioManager.STREAM_ALARM) < target) {
                        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, target, 0)
                    }
                }
            }

            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()

            val player = MediaPlayer().apply {
                setAudioAttributes(attrs)
                setDataSource(appContext, uri)
                isLooping = true
                prepare()
                start()
            }
            mediaPlayer = player

            val vib = getVibrator(appContext)
            vibrator = vib
            runCatching {
                val pattern = longArrayOf(0, 600, 350, 600, 350)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vib?.vibrate(VibrationEffect.createWaveform(pattern, 0))
                } else {
                    @Suppress("DEPRECATION")
                    vib?.vibrate(pattern, 0)
                }
            }

            showNotification(appContext, message)
            _isRinging.value = true

            val stopper = Runnable { stop(appContext) }
            stopRunnable = stopper
            mainHandler.postDelayed(stopper, AUTO_STOP_MS)
            true
        } catch (_: Exception) {
            stop(appContext)
            false
        }
    }

    @Synchronized
    fun stop(context: Context) {
        val appContext = context.applicationContext
        stopRunnable?.let { mainHandler.removeCallbacks(it) }
        stopRunnable = null

        runCatching {
            mediaPlayer?.let { p ->
                if (p.isPlaying) p.stop()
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
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Phone Ring Alert",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Plays a loud ring alert when requested by your shop"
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
