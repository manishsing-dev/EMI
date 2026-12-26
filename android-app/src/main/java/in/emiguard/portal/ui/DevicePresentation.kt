package `in`.emiguard.portal.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext

/** Presentation only: no change to policy, credential, or job scheduling behavior. */
internal enum class InternetReadiness { OFFLINE, UNVALIDATED, VALIDATED }
internal fun internetReadiness(hasNetwork: Boolean, internet: Boolean, validated: Boolean): InternetReadiness = when {
    !hasNetwork -> InternetReadiness.OFFLINE
    internet && validated -> InternetReadiness.VALIDATED
    else -> InternetReadiness.UNVALIDATED
}

internal fun readInternetReadiness(context: Context): InternetReadiness = runCatching {
    val manager = context.getSystemService(ConnectivityManager::class.java)
    val network = manager?.activeNetwork
    val caps = network?.let { manager?.getNetworkCapabilities(it) }
    internetReadiness(network != null,
        caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true,
        caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
}.getOrDefault(InternetReadiness.OFFLINE)

@Composable
internal fun rememberInternetReadiness(): InternetReadiness {
    val context = LocalContext.current
    var value by remember(context) { mutableStateOf(readInternetReadiness(context)) }
    DisposableEffect(context) {
        val manager = context.getSystemService(ConnectivityManager::class.java)
        val handler = Handler(Looper.getMainLooper())
        var active = true
        fun refresh() = handler.post { if (active) value = readInternetReadiness(context) }
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { refresh() }
            override fun onLost(network: Network) { refresh() }
            override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) { refresh() }
        }
        val registered = runCatching { manager?.registerDefaultNetworkCallback(callback); manager != null }.getOrDefault(false)
        refresh()
        onDispose {
            active = false
            if (registered) runCatching { manager?.unregisterNetworkCallback(callback) }
        }
    }
    return value
}

internal enum class SyncDisplay { REFRESHING, OFFLINE, NO_INTERNET, ACCESS_REQUIRED, RETRY, WAITING, SYNCED }
internal fun syncDisplay(network: InternetReadiness, busy: Boolean, revoked: Boolean, failed: Boolean,
                         attempt: Long?, success: Long?): SyncDisplay = when {
    revoked -> SyncDisplay.ACCESS_REQUIRED
    network == InternetReadiness.OFFLINE -> SyncDisplay.OFFLINE
    network == InternetReadiness.UNVALIDATED -> SyncDisplay.NO_INTERNET
    busy -> SyncDisplay.REFRESHING
    failed || (attempt != null && (success == null || attempt > success)) -> SyncDisplay.RETRY
    success == null -> SyncDisplay.WAITING
    else -> SyncDisplay.SYNCED
}

internal fun visibleWorkValue(value: String?): String? = value?.trim()?.takeIf {
    it.isNotEmpty() && !it.equals("null", ignoreCase = true) && !it.equals("Customer", ignoreCase = true)
}
