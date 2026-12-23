package `in`.emiguard.portal

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64

/**
 * Generates and retains a non-exportable ECDSA P-256 key pair in AndroidKeyStore
 * for device-bound enrollment identity. Never uses IMEI, serial number, or Android ID
 * as an authentication credential.
 */
internal object DeviceIdentity {
    private const val ALIAS = "emiguard_device_binding_key_v1"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"

    fun ensureKeyPairFingerprint(): String? = runCatching {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        if (!ks.containsAlias(ALIAS)) {
            val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
            val spec = KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
            )
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setAlgorithmParameterSpec(java.security.spec.ECGenParameterSpec("secp256r1"))
                .build()
            kpg.initialize(spec)
            kpg.generateKeyPair()
        }
        val pub = ks.getCertificate(ALIAS)?.publicKey?.encoded ?: return@runCatching null
        val digest = MessageDigest.getInstance("SHA-256").digest(pub)
        Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
    }.getOrNull()

    fun signChallenge(challenge: ByteArray): String? = runCatching {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val entry = ks.getEntry(ALIAS, null) as? KeyStore.PrivateKeyEntry ?: return@runCatching null
        val sig = Signature.getInstance("SHA256withECDSA")
        sig.initSign(entry.privateKey)
        sig.update(challenge)
        Base64.getUrlEncoder().withoutPadding().encodeToString(sig.sign())
    }.getOrNull()

    fun deleteKeyPair() {
        runCatching {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS)
        }
    }
}
