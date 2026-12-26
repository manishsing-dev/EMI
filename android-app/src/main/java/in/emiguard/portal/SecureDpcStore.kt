package `in`.emiguard.portal

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Pure encryption interface so JVM unit tests can verify migration, tamper rejection,
 * and wipe semantics without requiring Robolectric or an Android emulator.
 */
internal interface TokenCipher {
    fun encrypt(plaintext: String): String
    fun decrypt(ciphertext: String): String?
}

/**
 * Hardware/OS-backed AES-256-GCM cipher stored in AndroidKeyStore.
 * Never logs raw tokens or key material.
 */
internal class AndroidKeystoreCipher(
    private val alias: String = "emiguard_dpc_token_key_v1",
) : TokenCipher {
    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        gen.init(spec)
        return gen.generateKey()
    }

    override fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val enc = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val packed = ByteArray(1 + iv.size + enc.size)
        packed[0] = iv.size.toByte()
        System.arraycopy(iv, 0, packed, 1, iv.size)
        System.arraycopy(enc, 0, packed, 1 + iv.size, enc.size)
        return "v1:" + Base64.getEncoder().encodeToString(packed)
    }

    override fun decrypt(ciphertext: String): String? = runCatching {
        if (!ciphertext.startsWith("v1:")) return@runCatching null
        val packed = Base64.getDecoder().decode(ciphertext.removePrefix("v1:"))
        if (packed.size < 14) return@runCatching null
        val ivLen = packed[0].toInt() and 0xff
        if (ivLen < 12 || packed.size <= 1 + ivLen) return@runCatching null
        val iv = packed.copyOfRange(1, 1 + ivLen)
        val enc = packed.copyOfRange(1 + ivLen, packed.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        String(cipher.doFinal(enc), Charsets.UTF_8)
    }.getOrNull()
}

/**
 * Pure key/value adapter so SecureDpcStore logic is directly unit-testable on the JVM.
 */
internal interface DpcKv {
    fun get(key: String): String?
    fun put(key: String, value: String)
    fun remove(key: String)
    fun clear()
    // Production SharedPreferences overrides this with one durable atomic edit.
    fun update(values: Map<String, String>, removals: Set<String> = emptySet()) {
        removals.forEach(::remove)
        values.forEach { (key, value) -> put(key, value) }
    }
}

internal class SharedPrefsKv(private val prefs: SharedPreferences) : DpcKv {
    override fun get(key: String): String? = prefs.getString(key, null)
    override fun put(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }
    override fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }
    override fun clear() {
        check(prefs.edit().clear().commit()) { "Could not clear secure storage" }
    }
    override fun update(values: Map<String, String>, removals: Set<String>) {
        val editor = prefs.edit()
        removals.forEach { editor.remove(it) }
        values.forEach { (key, value) -> editor.putString(key, value) }
        check(editor.commit()) { "Could not persist secure storage" }
    }
}

/**
 * Manages sensitive enrollment token storage using AndroidKeyStore AES-256-GCM:
 * - Encrypts new tokens under `enc_enrollment_token_v1`.
 * - Automatically migrates any legacy plaintext `enrollment_token` once and deletes it.
 * - Fails safely (`null`) on corrupted/tampered ciphertext without crashing.
 */
internal class SecureDpcStore(
    private val kv: DpcKv,
    private val cipher: TokenCipher,
) {
    fun saveEnrollmentToken(rawToken: String) {
        val clean = rawToken.trim()
        if (clean.isEmpty()) {
            clearEnrollmentToken()
            return
        }
        kv.update(mapOf(KEY_ENCRYPTED_TOKEN to cipher.encrypt(clean)), setOf(KEY_LEGACY_TOKEN))
    }

    fun readEnrollmentToken(): String? {
        val encrypted = kv.get(KEY_ENCRYPTED_TOKEN)
        if (!encrypted.isNullOrBlank()) {
            return cipher.decrypt(encrypted)?.takeIf { it.isNotBlank() }
        }
        // Safe one-time migration from legacy plaintext storage
        val legacy = kv.get(KEY_LEGACY_TOKEN)?.trim()
        if (!legacy.isNullOrBlank()) {
            val sealed = runCatching { cipher.encrypt(legacy) }.getOrNull()
            if (sealed != null) {
                kv.update(mapOf(KEY_ENCRYPTED_TOKEN to sealed), setOf(KEY_LEGACY_TOKEN))
            }
            return legacy
        }
        return null
    }

    fun clearEnrollmentToken() {
        kv.update(emptyMap(), setOf(KEY_ENCRYPTED_TOKEN, KEY_LEGACY_TOKEN))
    }

    fun saveSession(accessToken: String, refreshToken: String) {
        val a = accessToken.trim()
        val r = refreshToken.trim()
        if (a.isEmpty() || r.isEmpty()) {
            clearSession()
            return
        }
        kv.update(mapOf(KEY_ENCRYPTED_ACCESS to cipher.encrypt(a), KEY_ENCRYPTED_REFRESH to cipher.encrypt(r)))
    }

    fun readSession(): Pair<String, String>? {
        val encA = kv.get(KEY_ENCRYPTED_ACCESS) ?: return null
        val encR = kv.get(KEY_ENCRYPTED_REFRESH) ?: return null
        val a = cipher.decrypt(encA)?.takeIf { it.isNotBlank() } ?: return null
        val r = cipher.decrypt(encR)?.takeIf { it.isNotBlank() } ?: return null
        return a to r
    }

    fun clearSession() {
        kv.update(emptyMap(), setOf(KEY_ENCRYPTED_ACCESS, KEY_ENCRYPTED_REFRESH))
    }

    /** Stores encrypted agreement ID bound to this device's enrollment token. */
    fun saveEnrolledAgreement(agreementId: String, enrollmentToken: String, keyFingerprint: String? = null) {
        val id = agreementId.trim()
        val tok = enrollmentToken.trim()
        if (id.isEmpty() || tok.isEmpty()) return
        val previous = readEnrolledAgreement()?.first
        val sameAgreement = previous?.equals(id, ignoreCase = true) == true
        val values = mutableMapOf(KEY_ENCRYPTED_AGREEMENT to cipher.encrypt(id), KEY_ENCRYPTED_TOKEN to cipher.encrypt(tok))
        if (!keyFingerprint.isNullOrBlank()) values[KEY_KEY_FINGERPRINT] = keyFingerprint
        val removals = mutableSetOf(KEY_LEGACY_TOKEN)
        if (!sameAgreement) {
            removals.add(KEY_ENCRYPTED_SNAPSHOT)
            if (keyFingerprint.isNullOrBlank()) removals.add(KEY_KEY_FINGERPRINT)
        }
        kv.update(values, removals)
    }

    fun readEnrolledAgreement(): Pair<String, String>? {
        val encId = kv.get(KEY_ENCRYPTED_AGREEMENT) ?: return null
        val id = cipher.decrypt(encId)?.takeIf { it.isNotBlank() } ?: return null
        val tok = readEnrollmentToken()?.takeIf { it.isNotBlank() } ?: return null
        return id to tok
    }

    fun readKeyFingerprint(): String? = kv.get(KEY_KEY_FINGERPRINT)

    /** Stores an encrypted JSON snapshot for safe offline display (State C). */
    fun saveCachedSnapshot(rawJson: String, syncedAtMillis: Long) {
        val wrapped = org.json.JSONObject()
            .put("synced_at", syncedAtMillis)
            .put("payload", rawJson)
            .toString()
        kv.put(KEY_ENCRYPTED_SNAPSHOT, cipher.encrypt(wrapped))
    }

    fun readCachedSnapshot(): Pair<String, Long>? = runCatching {
        val enc = kv.get(KEY_ENCRYPTED_SNAPSHOT) ?: return@runCatching null
        val dec = cipher.decrypt(enc) ?: return@runCatching null
        val obj = org.json.JSONObject(dec)
        val payload = obj.getString("payload")
        val synced = obj.getLong("synced_at")
        payload to synced
    }.getOrNull()

    fun clearEnrolledState() {
        kv.update(emptyMap(), setOf(KEY_ENCRYPTED_AGREEMENT, KEY_ENCRYPTED_SNAPSHOT,
            KEY_KEY_FINGERPRINT, KEY_ENCRYPTED_TOKEN, KEY_LEGACY_TOKEN))
    }

    fun clearAll() {
        kv.clear()
    }

    companion object {
        internal fun isManagementKey(key: String): Boolean =
            key != KEY_ENCRYPTED_ACCESS && key != KEY_ENCRYPTED_REFRESH && key != "push_enabled"

        internal const val KEY_ENCRYPTED_TOKEN = "enc_enrollment_token_v1"
        internal const val KEY_LEGACY_TOKEN = "enrollment_token"
        internal const val KEY_ENCRYPTED_ACCESS = "enc_session_access_v1"
        internal const val KEY_ENCRYPTED_REFRESH = "enc_session_refresh_v1"
        internal const val KEY_ENCRYPTED_AGREEMENT = "enc_agreement_id_v1"
        internal const val KEY_ENCRYPTED_SNAPSHOT = "enc_cached_snapshot_v1"
        internal const val KEY_KEY_FINGERPRINT = "device_key_fp_v1"

        fun from(context: Context): SecureDpcStore = SecureDpcStore(
            SharedPrefsKv(context.getSharedPreferences(EmiguardDeviceAdminReceiver.PREFS_NAME, Context.MODE_PRIVATE)),
            AndroidKeystoreCipher(),
        )
    }
}
