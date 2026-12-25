package `in`.emiguard.portal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.UUID
import java.util.concurrent.TimeUnit
import com.google.android.gms.tasks.Tasks

internal object SyncWake {
    private const val CHANNEL_ID = "emiguard_device_sync"
    private const val NOTIFICATION_ID = 202611
    const val LOCATION_COMMAND_EXTRA = "in.emiguard.portal.LOCATION_COMMAND"

    fun validId(data: Map<String,String>): String? {
        if (data.keys != setOf("wake", "delivery") || data["wake"] != "sync") return null
        val id = data["delivery"] ?: return null
        return runCatching { UUID.fromString(id).toString() }.getOrNull()?.takeIf { it == id }
    }

    fun registrationToken(context: Context): String? {
        if (!BuildConfig.PUSH_CONFIGURED) return null
        val prefs = context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("push_enabled", true)) return ""
        return Tasks.await(FirebaseMessaging.getInstance().token, 8L, TimeUnit.SECONDS)
    }

    /** Shows a visible, privacy-safe notification (no names/amounts/codes) when a high-priority wake arrives. */
    fun notifySyncWake(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (!nm.areNotificationsEnabled()) return
        runCatching {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Device Sync",
                NotificationManager.IMPORTANCE_DEFAULT,
            )
            nm.createNotificationChannel(channel)
            val open = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                Intent(context, CustomerActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val note = Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_emiguard)
                .setContentTitle("EMIGuard")
                .setContentText("Checking account and device status…")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(open)
                .build()
            nm.notify(NOTIFICATION_ID, note)
        }
    }

    /** Shows a visible consent prompt notification when admin requests a foreground location share. */
    fun notifyLocationRequest(context: Context, commandId: String? = null): Boolean {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return false
        if (!nm.areNotificationsEnabled()) return false
        return runCatching {
            val channel = NotificationChannel(
                "emiguard_location_request",
                "Location requests",
                NotificationManager.IMPORTANCE_HIGH,
            )
            nm.createNotificationChannel(channel)
            if (nm.getNotificationChannel(channel.id)?.importance == NotificationManager.IMPORTANCE_NONE) {
                return false
            }
            val open = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID + 1,
                Intent(context, CustomerActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    commandId?.let {
                        data = android.net.Uri.fromParts("emiguard-recovery", it, null)
                        putExtra(LOCATION_COMMAND_EXTRA, it)
                    }
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val note = Notification.Builder(context, channel.id)
                .setSmallIcon(R.drawable.ic_emiguard)
                .setContentTitle("Location share requested")
                .setContentText(if (commandId == null) "Open Support to preview and share your location." else "Open Safety Guard to review this company recovery request.")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setTimeoutAfter(15 * 60 * 1000L)
                .setContentIntent(open)
                .build()
            nm.notify(commandId, NOTIFICATION_ID + 1, note)
            true
        }.getOrDefault(false)
    }
}

class SyncWakeService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        if (BuildConfig.PUSH_CONFIGURED) {
            DeviceSyncJobService.wake(this)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (!BuildConfig.PUSH_CONFIGURED || !getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, MODE_PRIVATE)
                .getBoolean("push_enabled", true)) return
        val delivery = SyncWake.validId(message.data) ?: return
        val urgent = message.priority == RemoteMessage.PRIORITY_HIGH
        if (urgent) SyncWake.notifySyncWake(this)
        DeviceSyncJobService.wake(this, delivery, expedited = urgent)
    }
}
