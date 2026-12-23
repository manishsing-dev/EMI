package `in`.emiguard.portal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONObject

/** Opt-in local alerts from verified sync results. FCM payloads are never displayed. */
internal object AccountAlerts {
    const val PREFS = "customer_alert_preferences"
    private const val CHANNEL = "account_updates"
    private const val ID = 202610

    fun changed(old: String?, current: String) = old != null && old != current

    fun update(context: Context, status: JSONObject) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("enabled", false)) return
        val entries = status.getJSONArray("entries")
        val schedule = status.getJSONArray("schedule")
        val today = status.getString("as_of")
        var paid = (0 until entries.length()).sumOf { entries.getJSONObject(it).getLong("amount") }
        var due = false
        for (i in 0 until schedule.length()) {
            val row = schedule.getJSONObject(i)
            paid -= row.getLong("amount")
            if (paid < 0 && row.getString("day") <= today) { due = true; break }
        }
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        val state = listOf("agreement_id", "enrollment_status", "on_hold", "balance", "entries", "schedule")
            .joinToString("|") { status.optString(it) }
        val fingerprint = android.util.Base64.encodeToString(digest.digest(state.toByteArray()), android.util.Base64.NO_WRAP)
        val previous = prefs.getString("snapshot", null)
        val remind = due && !status.optBoolean("on_hold") && prefs.getString("reminder", null) != today
        if ((changed(previous, fingerprint) || remind) && !post(context)) return
        val edit = prefs.edit().putString("snapshot", fingerprint)
        if (remind) edit.putString("reminder", today)
        edit.apply()
    }

    fun released(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit().remove("snapshot").remove("reminder").apply()
        if (prefs.getBoolean("enabled", false)) post(context)
    }

    private fun post(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return false
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Account updates", NotificationManager.IMPORTANCE_DEFAULT))
        if (manager.getNotificationChannel(CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE) return false
        val open = PendingIntent.getActivity(context, ID, Intent(context, CustomerActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        manager.notify(ID, Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_emiguard).setContentTitle("EMIGuard")
            .setContentText("Open the app to review your account.")
            .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true)
            .setAutoCancel(true).setContentIntent(open).build())
        return true
    }

    fun disable(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        context.getSystemService(NotificationManager::class.java).cancel(ID)
    }
}
