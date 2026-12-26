package `in`.emiguard.portal

import org.json.JSONArray
import org.json.JSONObject

/**
 * Formal EMIGuard Android customer startup state machine.
 */
internal enum class AppStartupState {
    /** State A: No valid device enrollment or session stored locally. */
    FIRST_INSTALL,
    /** State B: Active device-bound enrollment validated and displaying dashboard. */
    ENROLLED,
    /** State C: Network unavailable; rendering encrypted cached snapshot with staleness warning. */
    OFFLINE,
    /** State D: Server explicitly rejected/revoked/expired the stored enrollment token. */
    REVOKED_OR_EXPIRED,
    /** State E: Active enrollment whose remaining balance has reached ₹0. */
    COMPLETED,
}

internal data class ActivationPayload(
    val agreementId: String,
    val enrollmentToken: String,
)

internal object EnrollmentParser {
    private val UUID_RE = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

    /**
     * Parses an enrollment activation QR payload or manual code.
     * Supported formats:
     * 1. JSON provisioning/activation payload containing agreementId/loanId + enrollmentToken
     * 2. Compact code format: "<agreement-uuid>:<enrollment-token>" or "<agreement-uuid>|<enrollment-token>"
     * 3. Manual separate Agreement ID + Activation Token inputs
     */
    fun parseActivationInput(raw: String, fallbackAgreementId: String = ""): ActivationPayload? {
        val text = raw.trim()
        if (text.isEmpty()) return null

        // Compact prefixed format "EMIGUARD:ACT:1:<uuid>:<token>"
        if (text.startsWith("EMIGUARD:ACT:1:")) {
            val rest = text.removePrefix("EMIGUARD:ACT:1:")
            val parts = rest.split(':', limit = 2)
            if (parts.size == 2) return validate(parts[0].trim(), parts[1].trim())
        }

        // Portal URL hash format "...#loan=<uuid>&token=<token>"
        if (text.contains("loan=") && text.contains("token=")) {
            val query = text.substringAfter('#', text.substringAfter('?', text))
            val params = query.split('&').mapNotNull { pair ->
                val kv = pair.split('=', limit = 2)
                if (kv.size == 2) kv[0].trim().lowercase() to kv[1].trim() else null
            }.toMap()
            val loan = params["loan"].orEmpty().ifBlank { fallbackAgreementId.trim() }
            val tok = params["token"].orEmpty()
            return validate(loan, tok)
        }

        // JSON format (EMIGuard / Android Enterprise extras) — pure Kotlin extraction works on both Android & JVM tests
        if (text.startsWith("{")) {
            fun jsonString(vararg keys: String): String {
                for (key in keys) {
                    val match = Regex("\"${Regex.escape(key)}\"\\s*:\\s*\"([^\"]+)\"").find(text)
                    if (match != null) return match.groupValues[1].trim()
                }
                return ""
            }
            val agreement = jsonString("agreement_id", "loan_id", "loanId").ifBlank { fallbackAgreementId.trim() }
            val token = jsonString("enrollment_token", "enrollmentToken", "token")
            return validate(agreement, token)
        }

        // Delimited format "<uuid>:<token>" or "<uuid>|<token>"
        val sep = when {
            ':' in text -> ':'
            '|' in text -> '|'
            else -> null
        }
        if (sep != null) {
            val parts = text.split(sep, limit = 2)
            if (parts.size == 2) {
                return validate(parts[0].trim(), parts[1].trim())
            }
        }

        // Fallback separate fields
        return validate(fallbackAgreementId.trim(), text)
    }

    private fun validate(agreementId: String, token: String): ActivationPayload? {
        if (!UUID_RE.matches(agreementId)) return null
        if (token.length < 12 || token.length > 512) return null
        return ActivationPayload(agreementId.lowercase(), token)
    }

    /**
     * Converts a `borrower_status_by_token` JSON response into the normalized
     * (agreementsArray, policiesMap) shape shared with `EmiCustomerApp`.
     */
    fun normalizeBorrowerStatus(status: JSONObject): Pair<JSONArray, Map<String, JSONObject>> {
        val agreementId = status.getString("agreement_id")
        if (agreementId.isBlank() || status.isNull("balance") || status.getLong("balance") < 0L)
            throw org.json.JSONException("Incomplete agreement status")
        val model = listOfNotNull(
            status.optString("device_brand").takeIf { it.isNotBlank() && it != "null" },
            status.optString("device_model").takeIf { it.isNotBlank() && it != "null" },
        ).joinToString(" ").ifBlank { "Enrolled device" }

        val schedule = status.getJSONArray("schedule")
        val entries = status.getJSONArray("entries")

        val record = JSONObject()
            .put("id", agreementId)
            .put("shop", status.optString("shop_name", "EMIGuard Shop"))
            .put("customer", status.optString("customer_name", "Customer"))
            .put("device", model)
            .put("as_of", status.optString("as_of", ""))
            .put("price", status.getLong("price"))
            .put("deposit", status.getLong("deposit"))
            .put("on_hold", status.optBoolean("on_hold", false))
            .put("schedule", schedule)
            .put("entries", entries)

        val policy = JSONObject()
            .put("agreement_id", agreementId)
            .put("shop_name", status.optString("shop_name", "Safety Guard"))
            .put("shop_phone", status.optString("shop_phone", ""))
            .put("shop_address", status.optString("shop_address", ""))
            .put("enrollment_reference", status.optString("enrollment_reference", ""))
            .put("asset_ref", status.optString("asset_ref", ""))
            .put("management_mode", status.optString("management_mode", ""))
            .put("employee_code", status.optString("employee_code", ""))
            .put("department", status.optString("department", ""))
            .put("device_brand", status.optString("device_brand", ""))
            .put("device_model", status.optString("device_model", ""))
            .put("serial_tail", status.optString("serial_tail", ""))
            .put("credential_kind", status.optString("credential_kind", ""))
            .put("credential_expires_at", status.optString("credential_expires_at", ""))
            .put("upi_vpa", status.optString("upi_vpa", ""))
            .put("balance", status.getLong("balance"))
            .put("dpd", status.optInt("dpd", 0))
            .put("on_hold", status.optBoolean("on_hold", false))
            .put("policy_tier", status.optString("policy_tier", "unrestricted"))
            .put("compliance_state", status.optString("compliance_state", "ACTIVE_UNRESTRICTED"))
            .put("gro", JSONObject()
                .put("name", status.optString("gro_name", ""))
                .put("phone", status.optString("gro_phone", ""))
                .put("email", status.optString("gro_email", "")))

        return JSONArray().put(record) to mapOf(agreementId to policy)
    }

    /** Computes the effective startup state from local/network facts. */
    fun resolveStartupState(
        hasEnrollment: Boolean,
        revoked: Boolean,
        offline: Boolean,
        balancePaise: Long?,
    ): AppStartupState = when {
        revoked -> AppStartupState.REVOKED_OR_EXPIRED
        !hasEnrollment -> AppStartupState.FIRST_INSTALL
        offline -> AppStartupState.OFFLINE
        balancePaise == 0L -> AppStartupState.COMPLETED
        else -> AppStartupState.ENROLLED
    }
}
