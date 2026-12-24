package `in`.emiguard.portal

import android.app.Activity
import android.os.Bundle

/**
 * Required Android 12+ (API 31+) provisioning handler for ACTION_ADMIN_POLICY_COMPLIANCE.
 * Persists enrollment extras into SecureDpcStore and schedules periodic sync without
 * applying any unauthorized restrictions.
 */
class AdminPolicyComplianceActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        intent?.let { EmiguardDeviceAdminReceiver.saveProvisioningExtras(this, it) }
        if (EmiguardFeatureFlags.APPLY_PROTECTION_ON_PROVISIONING) {
            DeviceControlManager.applyActiveEmiProtection(this)
        }
        DeviceSyncJobService.schedule(this)
        setResult(RESULT_OK)
        finish()
    }
}
