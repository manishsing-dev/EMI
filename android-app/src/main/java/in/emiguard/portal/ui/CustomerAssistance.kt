package `in`.emiguard.portal.ui

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import `in`.emiguard.portal.*
import kotlinx.coroutines.delay
import java.text.DateFormat
import java.util.Date

@Composable
internal fun CustomerAssistance(requestNotifications: () -> Unit) {
    val context = LocalContext.current
    val nm = context.getSystemService(NotificationManager::class.java)
    val cm = context.getSystemService(ConnectivityManager::class.java)
    val lm = context.getSystemService(LocationManager::class.java)
    val bm = context.getSystemService(BatteryManager::class.java)
    val status by DeviceRingManager.status.collectAsState()
    var visible by remember { mutableStateOf(true) }
    var seeking by remember { mutableStateOf(false) }
    var fix by remember { mutableStateOf<DeviceLocationFix?>(null) }
    var note by remember { mutableStateOf("") }
    var last by remember { mutableStateOf<Long?>(null) }
    var health by remember { mutableStateOf("") }
    var gps by remember { mutableStateOf(false) }
    var allowed by remember { mutableStateOf(false) }
    var notifications by remember { mutableStateOf(nm.areNotificationsEnabled()) }
    fun refresh() {
        val level = DeviceSyncJobService.batteryPercent(context)?.let { "$it%" } ?: "unknown"
        val charging = if (bm.isCharging) "charging" else "not charging"
        val network = DeviceSyncJobService.networkType(context)
        val internet = when {
            network == "offline" -> "offline"
            cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true -> "online"
            else -> "internet unverified"
        }
        health = "Battery $level · $charging\nNetwork $network · $internet"
        gps = runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
        allowed = DeviceLocationHelper.hasPermission(context)
        notifications = nm.areNotificationsEnabled()
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { visible = true; refresh() }
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { visible = false; seeking = false; fix = null }
    LaunchedEffect(visible) {
        while (visible) { refresh(); delay(5000) }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        refresh()
        note = if (allowed) "Tap Preview location to continue." else "Location permission denied."
    }
    LaunchedEffect(visible, seeking) {
        if (!visible || !seeking) return@LaunchedEffect
        fix = DeviceLocationHelper.getCurrentFix(context)
        note = if (fix == null) "No fresh location. Check phone location settings." else ""
        seeking = false
    }
    LaunchedEffect(fix) {
        val preview = fix ?: return@LaunchedEffect
        delay((60_000L - (SystemClock.elapsedRealtime() - preview.elapsedMs)).coerceAtLeast(0))
        fix = null
        note = "Preview expired."
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Assistance on this phone", style = MaterialTheme.typography.titleMedium)
            Text(health)
            Text("Camera " + if (context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) "allowed" else "off")
            Text("Notifications " + if (notifications) "allowed" else "off")
            if (status.isNotEmpty()) Text(status)
            if (!notifications) {
                TextButton(onClick = {
                    if (Build.VERSION.SDK_INT >= 33) requestNotifications()
                    else context.startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName))
                }) { Text("Enable notifications") }
            } else {
                OutlinedButton(onClick = { DeviceRingManager.start(context) }) {
                    Text("Ring and vibrate for up to 30 seconds")
                }
            }
            HorizontalDivider()
            Text("GPS " + (if (gps) "on" else "off") + " · Location permission " + (if (allowed) "granted" else "off"))
            Text("Preview one location, then choose who receives it. The app keeps no location history. Recipients may save a copy.")
            if (note.isNotEmpty()) Text(note)
            if (seeking) {
                TextButton(onClick = { seeking = false }) { Text("Cancel location request") }
            } else if (fix == null) {
                OutlinedButton(onClick = {
                    refresh()
                    when {
                        !allowed -> permission.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
                        !AssistanceRules.canStart(last, SystemClock.elapsedRealtime()) -> note = "Wait one minute between requests."
                        else -> { last = SystemClock.elapsedRealtime(); note = ""; seeking = true }
                    }
                }) { Text(if (allowed) "Preview location" else "Allow foreground location") }
            }
            fix?.let { point ->
                val time = DateFormat.getDateTimeInstance().format(Date(point.time))
                val accuracy = point.accuracyM?.let { "±${it.toInt()} m" } ?: "accuracy unknown"
                val link = "https://maps.google.com/?q=${point.lat},${point.lng}"
                Text("${point.lat}, ${point.lng} · $accuracy · $time")
                TextButton(onClick = {
                    fix = null
                    if (visible && DeviceLocationHelper.hasPermission(context) &&
                        AssistanceRules.recent(SystemClock.elapsedRealtime() - point.elapsedMs)) {
                        val intent = Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, "$link · $accuracy · $time")
                        note = if (runCatching { context.startActivity(Intent.createChooser(intent, "Share once")) }.isSuccess)
                            "Share menu opened. Delivery is unconfirmed." else "No sharing app available."
                    } else note = "Preview unavailable."
                }) { Text("Choose recipient") }
                TextButton(onClick = { fix = null }) { Text("Discard preview") }
            }
        }
    }
}
