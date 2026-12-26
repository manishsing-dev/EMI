package `in`.emiguard.portal

import android.content.SharedPreferences

/** Cached display fields belong to one exact agreement, never to a merchant/device generally.
 * This is display data only; no policy, lock settings or management credentials are changed. */
internal val assignmentDisplayKeys = setOf(
    "cached_profile_loan_id", "cached_shop_name", "cached_shop_address", "cached_shop_phone",
    "cached_upi_vpa", "cached_device_label", "cached_device_user", "cached_employee_code",
    "cached_department", "cached_logo_url", "cached_logo_file_url",
    "asset_ref", "recovery_message", "recovery_support_contact", "recovery_active",
)

internal fun clearCachedAssignmentProfile(editor: SharedPreferences.Editor): SharedPreferences.Editor =
    editor.apply { assignmentDisplayKeys.forEach { remove(it) } }
