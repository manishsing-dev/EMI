package `in`.emiguard.portal

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Build
import android.os.Bundle

/**
 * Required Android 12+ (API 31+) provisioning handler for ACTION_GET_PROVISIONING_MODE.
 * Only selects PROVISIONING_MODE_FULLY_MANAGED_DEVICE when explicitly allowed by the OS.
 */
class GetProvisioningModeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            setResult(RESULT_CANCELED)
            finish()
            return
        }
        val allowedModes = intent
            ?.getIntegerArrayListExtra(DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES)
            .orEmpty()
        if (!allowedModes.contains(DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE)) {
            setResult(RESULT_CANCELED)
            finish()
            return
        }
        val result = Intent().apply {
            putExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_MODE,
                DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE,
            )
        }
        setResult(RESULT_OK, result)
        finish()
    }
}
