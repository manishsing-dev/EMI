package `in`.emiguard.admin

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URL
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection

internal class BackendError(val status: Int, val code: String) : IOException()

internal fun adminBackendIssue(url: String, key: String): String? = when {
    url.contains("ci-fixture.supabase.co", ignoreCase = true) || key == "sb_publishable_ci_fixture_key" ->
        "This is a CI-only test APK. It cannot sign in or synchronize with your shop. Install the connected QA or signed release APK instead."
    !url.startsWith("https://") || !key.startsWith("sb_publishable_") ->
        "This installation does not have a valid backend configuration. Contact your app administrator."
    else -> null
}

internal class AdminApi {
    val configured = adminBackendIssue(BuildConfig.BACKEND_URL, BuildConfig.PUBLISHABLE_KEY) == null

    private fun request(path: String, token: String? = null, body: JSONObject? = null,
                        method: String = if (body == null) "GET" else "POST", prefer: String? = null): String {
        check(configured)
        val connection = URL(BuildConfig.BACKEND_URL + path).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 12_000
            connection.readTimeout = 20_000
            connection.requestMethod = method
            connection.setRequestProperty("apikey", BuildConfig.PUBLISHABLE_KEY)
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            if (prefer != null) connection.setRequestProperty("Prefer", prefer)
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            if (status !in 200..299) {
                val code = runCatching {
                    val response = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    JSONObject(response).optString("code")
                }.getOrDefault("")
                throw BackendError(status, code)
            }
            return connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    fun password(email: String, password: String) = Session.from(JSONObject(request(
        "/auth/v1/token?grant_type=password", body = json("email" to email, "password" to password)
    )))

    fun refresh(refresh: String) = Session.from(JSONObject(request(
        "/auth/v1/token?grant_type=refresh_token", body = json("refresh_token" to refresh)
    )))

    fun factors(session: Session) = JSONObject(request("/auth/v1/user", session.access))
        .rows("factors").filter { it.text("factor_type") == "totp" && it.text("status") == "verified" }
        .map { it.getString("id") }

    fun verify(session: Session, factor: String, code: String): Session {
        val challenge = JSONObject(request(
            "/auth/v1/factors/$factor/challenge", session.access, JSONObject()
        )).getString("id")
        return Session.from(JSONObject(request("/auth/v1/factors/$factor/verify", session.access,
            json("challenge_id" to challenge, "code" to code))))
    }

    fun logout(session: Session) {
        request("/auth/v1/logout?scope=local", session.access, method = "POST")
    }

    fun shops(session: Session): List<Shop> {
        val members = JSONArray(request("/rest/v1/members?select=shop,role,shops(name,inventory_integration_enabled,branches,management_mode)&order=shop", session.access))
            .objects().map {
                val details = it.getJSONObject("shops")
                val branches = details.getJSONArray("branches")
                Shop(it.getString("shop"), details.getString("name"), it.getString("role"),
                    inventoryEnabled = details.getBoolean("inventory_integration_enabled"),
                    branches = (0 until branches.length()).map { index -> branches.getString(index) },
                    managementMode = details.opt("management_mode") as? String)
            }
        val branches = JSONArray(rpc(session, "my_branches", JSONObject())).objects().map {
            Shop(it.getString("shop"), it.getString("name"), it.getString("job"), it.getString("branch"))
        }
        return members + branches
    }

    fun workspace(session: Session, shop: Shop, page: Int): Workspace =
        if (shop.branch == null) {
            Workspace.shop(JSONObject(rpc(session, "retail_snapshot", json("p_shop" to shop.id))), shop)
        } else {
            Workspace.branch(JSONObject(rpc(session, "branch_workspace", json("p_shop" to shop.id,
                "p_action" to "read", "p_data" to json("page" to page)))), shop, page)
        }

    fun corporateOverview(session: Session, shop: Shop): AdminCorporateOverview {
        require(shop.canReviewCorporateOverview())
        val data = JSONObject(rpc(session, "corporate_workspace_summary", json("p_company" to shop.id)))
        return corporateOverviewFromFields(shop.scope, corporateOverviewFieldNames.associateWith { data.opt(it) })
    }

    fun corporateRead(session: Session, shop: Shop, read: CorporateReadRequest): CorporateReadPage {
        require(session.aal2 && shop.canReviewCorporateOverview() && read.scope == shop.scope)
        fun rows(array: JSONArray): List<Map<String, Any?>> {
            require(array.length() <= read.section.limit + if (read.section.paginated) 1 else 0)
            return (0 until array.length()).map { i ->
                val row = array.getJSONObject(i)
                val fields = when (read.section) {
                    CorporateReadSection.FLEET -> listOf("asset_tag", "display_name", "assigned", "enrollment")
                    CorporateReadSection.ASSIGNMENTS -> listOf("id", "asset_tag", "display_name", "assigned", "employee_code", "enrollment")
                    CorporateReadSection.EMPLOYEES -> listOf("employee_code", "name", "active")
                    CorporateReadSection.COMPLIANCE -> listOf("asset_tag", "device_name", "enrollment", "acknowledgement", "provider_status")
                    CorporateReadSection.SUPPORT -> listOf("company_id", "id", "state", "updated_at")
                    CorporateReadSection.ACTIVITY -> listOf("id", "action", "occurred_at")
                    CorporateReadSection.HISTORY -> listOf("employee_code", "assigned_at", "returned_at")
                }
                fields.filter(row::has).associateWith { name -> row.opt(name).takeUnless { it == JSONObject.NULL } }
            }
        }
        val payload = when (read.section) {
            CorporateReadSection.FLEET, CorporateReadSection.ASSIGNMENTS -> JSONObject(rpc(session, "corporate_inventory_page",
                json("p_company" to shop.id, "p_query" to "", "p_state" to read.filter, "p_after" to (read.after ?: JSONObject.NULL)))).getJSONArray("assets")
            CorporateReadSection.COMPLIANCE -> JSONArray(rpc(session, "corporate_compliance_page",
                json("p_company" to shop.id, "p_after" to (read.after ?: JSONObject.NULL), "p_exceptions" to (read.filter == "exceptions"))))
            CorporateReadSection.SUPPORT -> JSONArray(rpc(session, "corporate_support_cases",
                json("p_company" to shop.id, "p_platform" to false)))
            CorporateReadSection.EMPLOYEES -> JSONArray(rpc(session, "corporate_search_employees",
                json("p_company" to shop.id, "p_query" to "", "p_after" to (read.after ?: JSONObject.NULL), "p_status" to read.filter)))
            CorporateReadSection.ACTIVITY -> JSONArray(rpc(session, "corporate_recent_activity", json("p_company" to shop.id)))
            CorporateReadSection.HISTORY -> JSONArray(rpc(session, "corporate_saas_asset_history",
                json("p_company" to shop.id, "p_asset" to checkNotNull(read.assetId))))
        }
        return projectCorporateReadPage(read, rows(payload))
    }

    fun cash(session: Session, shop: Shop, agreement: Agreement, amount: Long, reference: String): String =
        payment(session, shop, agreement, amount, "cash", reference)

    fun payment(session: Session, shop: Shop, agreement: Agreement, amount: Long, mode: String, reference: String): String {
        val contract = requireNotNull(adminPaymentContract(shop.branch, mode))
        val args = json("p_shop" to shop.id, "p_loan" to agreement.id, "p_amount" to amount, "p_ref" to reference)
        return if (shop.branch == null) {
            require(shop.role in setOf("owner", "cashier"))
            if (contract == "post_cash") JSONArray("[${rpc(session, contract, args)}]").getString(0)
            else JSONArray("[${rpc(session, contract, args.put("p_mode", mode))}]").getString(0)
        } else {
            require(mode == "cash")
            JSONObject(rpc(session, "branch_workspace", json("p_shop" to shop.id, "p_action" to "collect",
                "p_data" to json("loan" to agreement.id, "amount" to amount, "ref" to reference))))
                .getString("receipt")
        }.also { require(runCatching { java.util.UUID.fromString(it) }.isSuccess) }
    }

    fun retailPayment(session: Session, shop: Shop, sale: RetailSale, amount: Long, mode: String,
        reference: String, reversal: RetailReceipt? = null, reason: String? = null): String {
        require(shop.branch == null && shop.role in setOf("owner", "cashier") && sale.openLedger)
        if (reversal == null) require(canPostRetailPayment(shop, sale, amount, mode, reference))
        else require(shop.role == "owner" && reversal.saleId == sale.id && reversal.amount > 0 &&
            amount == -reversal.amount && mode == reversal.method && !reason.isNullOrBlank())
        val args = json("p_shop" to shop.id, "p_sale_id" to sale.id, "p_amount" to amount,
            "p_ref" to reference, "p_mode" to mode, "p_undo_payment_id" to (reversal?.id ?: JSONObject.NULL),
            "p_reason" to (reason ?: JSONObject.NULL))
        return JSONArray("[${rpc(session, "post_sale_payment", args)}]").getString(0).also {
            require(runCatching { java.util.UUID.fromString(it) }.isSuccess)
        }
    }

    // Full identifiers are supplied only for the authorized exact-match RPCs;
    // no suffix matching or fallback device selection can determine the record.
    fun validateSaleIdentity(session: Session, shop: Shop, sale: Sale) {
        require(shop.branch == null && shop.role == "owner")
        val lookup = JSONObject(rpc(session, "lookup_customer_by_phone",
            json("p_shop" to shop.id, "p_phone" to sale.phone)))
        if (!saleCustomerMatches(sale.customer?.id, lookup.getBoolean("found"), lookup.text("id"), lookup.optBoolean("invalid"))) {
            if (sale.customer == null && lookup.optBoolean("found")) throw BackendError(409,"23505")
            throw BackendError(400,"22023")
        }
        if (sale.imei.isNotBlank()) {
            val identified = JSONObject(rpc(session, "check_device_identifiers",
                json("p_shop" to shop.id, "p_serial" to JSONObject.NULL, "p_imei1" to sale.imei, "p_imei2" to JSONObject.NULL)))
            if (!saleStockMatches(sale.device.id, identified.text("match"), identified.text("device_id")))
                throw BackendError(400,"22023")
        }
    }

    fun registerInventory(session: Session, shop: Shop, item: InventoryRegistration): String =
        JSONArray("[${rpc(session, "register_device_inventory", json(
            "p_shop" to shop.id, "p_brand" to item.brand, "p_model" to item.model, "p_serial" to item.serial,
            "p_imei1" to item.imei1, "p_imei2" to (item.imei2 ?: JSONObject.NULL), "p_branch" to item.branch,
            "p_purchase_price" to item.purchasePrice, "p_down_payment" to item.downPayment
        ))}]").getString(0).also { require(runCatching { java.util.UUID.fromString(it) }.isSuccess) }

    fun quote(session: Session, terms: Terms): List<Instalment> =
        JSONArray(rpc(session, "schedule", terms.payload())).objects().map {
            val amount = it.getLong("amount")
            Instalment(java.time.LocalDate.parse(it.getString("due")), amount, amount)
        }

    fun createSale(session: Session, shop: Shop, sale: Sale): String =
        JSONObject(rpc(session, "complete_new_sale", sale.payload(shop))).getString("agreement_id")

    fun issueInvite(session: Session, shop: Shop, agreement: Agreement, kind: AdminInviteKind): AdminInvite {
        require(shop.branch == null && shop.role == "owner")
        return when (kind) {
            AdminInviteKind.DEVICE -> {
                val raw = JSONArray("[${rpc(session, "issue_device_enrollment_token", json(
                    "p_shop" to shop.id, "p_loan" to agreement.id
                ))}]").getString(0)
                AdminInvite(agreement.id, kind, deviceInvitePayload(agreement.id, raw))
            }
            AdminInviteKind.CUSTOMER -> {
                val result = JSONObject(rpc(session, "issue_qr_session", json(
                    "p_shop" to shop.id, "p_loan" to agreement.id, "p_qr_kind" to "customer_link", "p_ttl_minutes" to 15
                )))
                require(result.text("qr_kind") == "customer_link" && result.text("loan_id") == agreement.id)
                val expiry = result.getString("expires_at")
                require(java.time.OffsetDateTime.parse(expiry).toInstant().isAfter(java.time.Instant.now()))
                AdminInvite(agreement.id, kind, customerInvitePayload(result.getString("code")), expiry)
            }
        }
    }

    fun createCustomer(session: Session, shop: Shop, name: String, phone: String) {
        request("/rest/v1/customers", session.access, json("shop" to shop.id, "name" to name, "phone" to phone))
    }

    fun archive(session: Session, shop: Shop, target: Customer, reason: String) {
        rpc(session, "archive_records", json("p_shop" to shop.id, "p_kind" to "customer",
            "p_ids" to JSONArray().put(target.id), "p_archive" to !target.archived, "p_reason" to reason))
    }

    fun release(session: Session, shop: Shop, loan: Agreement, reason: String?): ReleaseState {
        val args = json("p_shop" to shop.id, "p_loan" to loan.id)
        if (reason != null) args.put("p_reason", reason)
        val result = JSONObject(rpc(session, "admin_device_release", args))
        return ReleaseState(result.getString("status"), result.getBoolean("eligible"),
            result.text("reference"), result.text("confirmed_at"))
    }
    fun staff(session: Session, shop: Shop): List<StaffMember> =
        JSONArray(rpc(session, "staff_list", json("p_shop" to shop.id))).objects().map {
            StaffMember(it.text("email"), it.text("staff_role"), it.text("account"))
        }

    fun setStaff(session: Session, shop: Shop, account: String, role: String) {
        require(shop.role == "owner" && shop.branch == null)
        require(runCatching { java.util.UUID.fromString(account) }.isSuccess)
        require(role in setOf("cashier", "clerk", "remove"))
        rpc(session, "set_staff", json("p_shop" to shop.id, "p_account" to account, "p_role" to role))
    }

    fun openDispute(session: Session, shop: Shop, agreement: Agreement, reason: String): String {
        require(shop.role == "owner" && shop.branch == null)
        require(reason.trim().length in 1..2000)
        val result = JSONArray(request("/rest/v1/cases?select=id", session.access,
            json("shop" to shop.id, "loan" to agreement.id, "reason" to reason.trim()),
            method = "POST", prefer = "return=representation"))
        require(result.length() == 1)
        return result.getJSONObject(0).getString("id").also {
            require(runCatching { java.util.UUID.fromString(it) }.isSuccess)
        }
    }

    fun resolveDispute(session: Session, shop: Shop, dispute: AdminDispute, resolution: String) {
        require(shop.role == "owner" && shop.branch == null)
        require(dispute.resolution.isBlank() && resolution.trim().length in 1..2000)
        val shopId = java.util.UUID.fromString(shop.id)
        val disputeId = java.util.UUID.fromString(dispute.id)
        val result = JSONArray(request("/rest/v1/cases?shop=eq.$shopId&id=eq.$disputeId&resolution=is.null&select=id",
            session.access, json("resolution" to resolution.trim()), method = "PATCH", prefer = "return=representation"))
        if (result.length() != 1 || result.getJSONObject(0).getString("id") != dispute.id) {
            throw BackendError(409, "22023")
        }
    }

    fun checkIn(session: Session, shop: Shop, loan: Agreement): CheckIn {
        check(shop.branch == null && shop.role in setOf("owner", "cashier"))
        val rows = JSONArray(request("/rest/v1/device_heartbeats?select=recorded_at,app_version,battery_pct,network_type,applied_state" +
            "&shop=eq.${shop.id}&loan=eq.${loan.id}&order=recorded_at.desc&limit=1", session.access))
        val row = rows.optJSONObject(0) ?: return CheckIn("", "", "", "", "")
        val battery = row.optInt("battery_pct", -1).takeIf { it in 0..100 }?.let { "$it%" } ?: "Battery unknown"
        return CheckIn(row.text("recorded_at"), row.text("app_version"), battery,
            row.text("network_type"), row.text("applied_state"))
    }

    fun deviceEvents(session: Session, shop: Shop, loan: Agreement): List<DeviceEvent> =
        JSONArray(request("/rest/v1/device_commands?select=id,command_type,status,queued_at,acked_at" +
            "&shop=eq.${shop.id}&loan=eq.${loan.id}&order=seq.desc&limit=30", session.access)).objects().map {
            DeviceEvent(it.getString("id"), it.text("command_type"), it.text("status"), it.text("queued_at"), it.text("acked_at"))
        }

    private fun rpc(session: Session, name: String, args: JSONObject) =
        request("/rest/v1/rpc/$name", session.access, args)
}

internal data class Session(val access: String, val refresh: String, val expiresAt: Long, val aal2: Boolean) {
    companion object {
        fun from(response: JSONObject): Session {
            val access = response.getString("access_token")
            // This claim only gates local UI. Supabase validates the signed token and RLS.
            val claims = JSONObject(String(Base64.decode(access.split('.')[1], Base64.URL_SAFE), Charsets.UTF_8))
            return Session(access, response.getString("refresh_token"), claims.getLong("exp"), claims.text("aal") == "aal2")
        }
    }
}

internal class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("admin_session", Context.MODE_PRIVATE)
    private val alias = "emiguard-admin-refresh"

    private fun key(): SecretKey {
        val store = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return store.getKey(alias, null) as? SecretKey ?: KeyGenerator
            .getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
                init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            }.generateKey()
    }

    fun save(refresh: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encoder = java.util.Base64.getEncoder()
        val value = encoder.encodeToString(cipher.iv) + "." +
            encoder.encodeToString(cipher.doFinal(refresh.toByteArray(Charsets.UTF_8)))
        check(prefs.edit().putString("refresh", value).commit())
    }

    fun load(): String? {
        val parts = prefs.getString("refresh", null)?.split('.') ?: return null
        if (parts.size != 2) throw java.security.GeneralSecurityException("Invalid stored session")
        val decoder = java.util.Base64.getDecoder()
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, decoder.decode(parts[0])))
            }
            return String(cipher.doFinal(decoder.decode(parts[1])), Charsets.UTF_8)
        } catch (malformed: IllegalArgumentException) {
            throw java.security.GeneralSecurityException("Invalid stored session", malformed)
        }
    }

    fun clear() { check(prefs.edit().clear().commit()) }
}

internal fun json(vararg values: Pair<String, Any>): JSONObject =
    JSONObject().apply { values.forEach { (key, value) -> put(key, value) } }
internal fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }
internal fun JSONObject.rows(key: String): List<JSONObject> = optJSONArray(key)?.objects().orEmpty()
internal fun JSONObject.text(key: String): String = if (isNull(key)) "" else getString(key)




