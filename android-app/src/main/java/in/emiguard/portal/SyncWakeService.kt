package `in`.emiguard.portal

import android.content.Context
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.UUID
import java.util.concurrent.TimeUnit
import com.google.android.gms.tasks.Tasks

internal object SyncWake {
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
}

class SyncWakeService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        if (BuildConfig.PUSH_CONFIGURED) DeviceSyncJobService.wake(this)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (!BuildConfig.PUSH_CONFIGURED || !getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, MODE_PRIVATE)
                .getBoolean("push_enabled", true)) return
        val delivery = SyncWake.validId(message.data) ?: return
        DeviceSyncJobService.wake(this, delivery)
    }
}
