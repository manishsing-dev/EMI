package `in`.emiguard.portal

import android.content.Context
import android.os.Build
import org.json.JSONObject

/** Non-personal hardware and capability evidence, never an activation decision. */
internal object DeviceCapabilityInspector {
    fun collect(context: Context, owner: Boolean, frp: ProtectionEvidence): JSONObject {
        val gms = runCatching {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo("com.google.android.gms", 0)
            true
        }.getOrDefault(false)
        return JSONObject()
            .put("manufacturer", Build.MANUFACTURER.orEmpty())
            .put("model", Build.MODEL.orEmpty())
            .put("sdk_int", Build.VERSION.SDK_INT)
            .put("device_owner_active", owner)
            .put("gms_available", gms)
            // API/GMS presence is a prerequisite, not proof of support or OEM reset enforcement.
            .put("efrp_prerequisites_present", owner && gms && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            .put("frp_os_evidence", frp.name)
    }
}
