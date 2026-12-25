package `in`.emiguard.portal

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

internal data class DeviceLocationFix(
    val time: Long,
    val elapsedMs: Long,
    val lat: Double,
    val lng: Double,
    val accuracyM: Float?,
    val source: String,
)

/**
 * Lightweight device location helper using Android's built-in LocationManager
 * (no Google Play Services dependency). Requires runtime location permission.
 */
internal object DeviceLocationHelper {
    fun hasPermission(context: Context): Boolean =
        context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    suspend fun getCurrentFix(context: Context, afterElapsedMs: Long? = null): DeviceLocationFix? = withContext(Dispatchers.IO) {
        if (!hasPermission(context)) return@withContext null
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return@withContext null

        val providers = buildList {
            if (runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)) {
                add(LocationManager.GPS_PROVIDER)
            }
            if (runCatching { lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)) {
                add(LocationManager.NETWORK_PROVIDER)
            }
        }

        // Fast path: return fresh cached fix immediately without blocking on GPS hardware.
        for (provider in providers) {
            if (afterElapsedMs != null) break
            val cached = runCatching { lm.getLastKnownLocation(provider) }.getOrNull() ?: continue
            val elapsed = cached.elapsedRealtimeNanos / 1_000_000
            if (AssistanceRules.recent(android.os.SystemClock.elapsedRealtime() - elapsed)) {
                return@withContext DeviceLocationFix(
                    cached.time, elapsed, cached.latitude, cached.longitude,
                    if (cached.hasAccuracy()) cached.accuracy else null, provider,
                )
            }
        }

        for (provider in providers) {
            val loc = withTimeoutOrNull(4_000L) {
                requestCurrentLocation(lm, provider, context)
            } ?: continue
            val elapsed = loc.elapsedRealtimeNanos / 1_000_000
            if (afterElapsedMs != null && elapsed < afterElapsedMs) continue
            if (!AssistanceRules.recent(android.os.SystemClock.elapsedRealtime() - elapsed)) continue
            return@withContext DeviceLocationFix(
                loc.time, elapsed, loc.latitude, loc.longitude,
                if (loc.hasAccuracy()) loc.accuracy else null, provider,
            )
        }
        null
    }

    @SuppressLint("MissingPermission")
    private suspend fun requestCurrentLocation(
        lm: LocationManager,
        provider: String,
        context: Context,
    ): Location? = suspendCancellableCoroutine { cont ->
        val signal = CancellationSignal()

        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                cont.invokeOnCancellation { signal.cancel() }
                lm.getCurrentLocation(provider, signal, context.mainExecutor) { location ->
                    if (cont.isActive) cont.resume(location)
                }
            } else {
                val listener = object : android.location.LocationListener {
                    override fun onLocationChanged(location: Location) {
                        if (cont.isActive) cont.resume(location)
                    }
                    override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                @Suppress("DEPRECATION")
                lm.requestSingleUpdate(provider, listener, android.os.Looper.getMainLooper())
                cont.invokeOnCancellation { lm.removeUpdates(listener) }
            }
        }.onFailure {
            if (cont.isActive) cont.resume(null)
        }
    }
}
