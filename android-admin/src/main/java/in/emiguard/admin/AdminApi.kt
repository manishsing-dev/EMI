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

internal class AdminApi {
    val configured = BuildConfig.BACKEND_URL.isNotEmpty()

    private fun request(path: String, token: String? = null, body: JSONObject? = null,
                        method: String = if (body == null) "GET" else "POST"): String {
        check(configured)
        val connection = URL(BuildConfig.BACKEND_URL + path).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 12_000
            connection.readTimeout = 20_000
            connection.requestMethod = method
            connection.setRequestProperty("apikey", BuildConfig.PUBLISHABLE_KEY)
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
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
        val members = JSONArray(request("/rest/v1/members?select=shop,role,shops(name,inventory_integration_enabled,branches)&order=shop", session.access))
            .objects().map {
                val details = it.getJSONObject("shops")
                val branches = details.getJSONArray("branches")
                Shop(it.getString("shop"), details.getString("name"), it.getString("role"),
                    inventoryEnabled = details.getBoolean("inventory_integration_enabled"),
                    branches = (0 until branches.length()).map { index -> branches.getString(index) })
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

    fun cash(session: Session, shop: Shop, agreement: Agreement, amount: Long, reference: String): String {
        val args = json("p_shop" to shop.id, "p_loan" to agreement.id, "p_amount" to amount, "p_ref" to reference)
        return if (shop.branch == null) {
            JSONArray("[${rpc(session, "post_cash", args)}]").getString(0)
        } else {
            JSONObject(rpc(session, "branch_workspace", json("p_shop" to shop.id, "p_action" to "collect",
                "p_data" to json("loan" to agreement.id, "amount" to amount, "ref" to reference))))
                .getString("receipt")
        }.also { require(runCatching { java.util.UUID.fromString(it) }.isSuccess) }
    }

    fun quote(session: Session, terms: Terms): List<Instalment> =
        JSONArray(rpc(session, "schedule", terms.payload())).objects().map {
            val amount = it.getLong("amount")
            Instalment(java.time.LocalDate.parse(it.getString("due")), amount, amount)
        }

    fun createSale(session: Session, shop: Shop, sale: Sale): String =
        JSONObject(rpc(session, "complete_new_sale", sale.payload(shop))).getString("agreement_id")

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
            StaffMember(it.text("email"), it.text("staff_role"))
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
        val decoder = java.util.Base64.getDecoder()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, decoder.decode(parts[0])))
        }
        return String(cipher.doFinal(decoder.decode(parts[1])), Charsets.UTF_8)
    }

    fun clear() { check(prefs.edit().clear().commit()) }
}

internal fun json(vararg values: Pair<String, Any>): JSONObject =
    JSONObject().apply { values.forEach { (key, value) -> put(key, value) } }
internal fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }
internal fun JSONObject.rows(key: String): List<JSONObject> = optJSONArray(key)?.objects().orEmpty()
internal fun JSONObject.text(key: String): String = if (isNull(key)) "" else getString(key)




