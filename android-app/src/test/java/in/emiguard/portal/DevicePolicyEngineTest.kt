package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DevicePolicyEngineTest {
    @Test
    fun blocksPartialBefore30DpdAndFullBefore60Dpd() {
        val day29 = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.PARTIAL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 29,
            realRestrictionsEnabled = true,
        )
        assertEquals(PolicyTier.UNRESTRICTED, day29.effectiveTier)
        assertFalse(day29.disallowFactoryReset)

        val day45FullReq = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 45,
            realRestrictionsEnabled = true,
        )
        // Downgrades safely to PARTIAL when DPD < 60
        assertEquals(PolicyTier.PARTIAL, day45FullReq.effectiveTier)
        assertFalse(day45FullReq.lockTaskEnabled)
        assertTrue(day45FullReq.keepIncomingCallsAndSms)
        assertEquals(listOf("112", "100", "108"), day45FullReq.emergencyNumbers)

        val day60Full = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 60,
            realRestrictionsEnabled = true,
        )
        assertEquals(PolicyTier.FULL, day60Full.effectiveTier)
        assertTrue(day60Full.lockTaskEnabled)
        assertTrue(day60Full.keepIncomingCallsAndSms)
    }

    @Test
    fun disputeHoldAnd72HourDeadManSwitchUnlockDevice() {
        val holdPlan = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = true,
            balancePaise = 500_000L,
            dpd = 90,
            realRestrictionsEnabled = true,
        )
        assertEquals(PolicyTier.UNRESTRICTED, holdPlan.effectiveTier)
        assertFalse(holdPlan.lockTaskEnabled)
        assertFalse(holdPlan.disallowFactoryReset)

        val now = 1_800_000_000_000L
        assertFalse(DevicePolicyEngine.isLockLeaseExpired(now - 71L * 3_600_000L, now))
        assertTrue(DevicePolicyEngine.isLockLeaseExpired(now - 73L * 3_600_000L, now))

        val expiredPlan = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 90,
            lockLeaseExpired = true,
            realRestrictionsEnabled = true,
        )
        assertEquals(PolicyTier.UNRESTRICTED, expiredPlan.effectiveTier)
        assertFalse(expiredPlan.lockTaskEnabled)
    }

    @Test
    fun zeroBalanceOrReleasedTriggersPermanentOwnerClear() {
        val paid = DevicePolicyEngine.buildEnforcementPlan(
            requestedTier = PolicyTier.FULL,
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 0L,
            dpd = 0,
            realRestrictionsEnabled = false,
        )
        assertEquals(PolicyTier.RELEASED, paid.effectiveTier)
        assertTrue(paid.clearDeviceOwner)
        assertFalse(paid.disallowFactoryReset)
    }

    @Test
    fun simulatedModeNeverActivatesDeviceLockEvenAt90Dpd() {
        val plan = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "FULL_RESTRICT",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 90,
            realRestrictionsEnabled = false,
        )!!
        assertEquals(PolicyTier.UNRESTRICTED, plan.effectiveTier)
        assertTrue(plan.simulatedOnly)
        assertFalse(plan.lockTaskEnabled)
        assertFalse(plan.disallowFactoryReset)
    }

    @Test
    fun backgroundCommandEvaluatorEnforcesSafetyAndRejectsUnknownCommands() {
        assertNull(
            DevicePolicyEngine.evaluateCommandPlan(
                commandType = "UNKNOWN_CMD",
                isDeviceOwner = true,
                onHold = false,
                balancePaise = 500_000L,
                dpd = 90,
            ),
        )
        // Premature FULL_RESTRICT at 15 DPD must be downgraded to UNRESTRICTED
        val premature = DevicePolicyEngine.evaluateCommandPlan(
            commandType = "FULL_RESTRICT",
            isDeviceOwner = true,
            onHold = false,
            balancePaise = 500_000L,
            dpd = 15,
            realRestrictionsEnabled = true,
        )!!
        assertEquals(PolicyTier.UNRESTRICTED, premature.effectiveTier)
        assertFalse(premature.lockTaskEnabled)

        // Release ACK helper forbids premature ACK while Device Owner is still active
        assertFalse(DevicePolicyEngine.shouldAckReleaseCompleted(clearAttempted = true, isStillDeviceOwner = true))
        assertFalse(DevicePolicyEngine.shouldAckReleaseCompleted(clearAttempted = false, isStillDeviceOwner = false))
        assertTrue(DevicePolicyEngine.shouldAckReleaseCompleted(clearAttempted = true, isStillDeviceOwner = false))
    }

    @Test
    fun emergencyUnlockCodeUsesPerLoanHmacAndRejectsWrongValues() {
        val token = "abcdef1234567890abcdef1234567890"
        val loanId = "00000000-0000-4000-8000-000000000042"
        val date = "2026-12-22"

        val code = DevicePolicyEngine.computeEmergencyUnlockCode(token, loanId, date)
        assertEquals(8, code.length)
        assertTrue(DevicePolicyEngine.verifyEmergencyUnlockCode(token, loanId, code.lowercase(), date))
        assertFalse(DevicePolicyEngine.verifyEmergencyUnlockCode(token, loanId, "00000000", date))
        assertFalse(DevicePolicyEngine.verifyEmergencyUnlockCode(token, loanId, code, "2026-12-23"))
        assertFalse(DevicePolicyEngine.verifyEmergencyUnlockCode(null, loanId, code, date))
    }

    @Test
    fun secureDpcStoreEncryptsMigratesLegacyTokenAndHandlesTamperSafely() {
        val map = mutableMapOf<String, String>()
        val kv = object : DpcKv {
            override fun get(key: String): String? = map[key]
            override fun put(key: String, value: String) { map[key] = value }
            override fun remove(key: String) { map.remove(key) }
            override fun clear() { map.clear() }
        }
        val keyBytes = ByteArray(32) { (it + 7).toByte() }
        val secretKey = javax.crypto.spec.SecretKeySpec(keyBytes, "AES")
        val cipher = object : TokenCipher {
            override fun encrypt(plaintext: String): String {
                val c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
                c.init(javax.crypto.Cipher.ENCRYPT_MODE, secretKey)
                val iv = c.iv
                val enc = c.doFinal(plaintext.toByteArray(Charsets.UTF_8))
                val out = ByteArray(1 + iv.size + enc.size)
                out[0] = iv.size.toByte()
                System.arraycopy(iv, 0, out, 1, iv.size)
                System.arraycopy(enc, 0, out, 1 + iv.size, enc.size)
                return "v1:" + java.util.Base64.getEncoder().encodeToString(out)
            }
            override fun decrypt(ciphertext: String): String? = runCatching {
                if (!ciphertext.startsWith("v1:")) return@runCatching null
                val raw = java.util.Base64.getDecoder().decode(ciphertext.removePrefix("v1:"))
                val ivLen = raw[0].toInt() and 0xff
                val c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
                c.init(
                    javax.crypto.Cipher.DECRYPT_MODE,
                    secretKey,
                    javax.crypto.spec.GCMParameterSpec(128, raw.copyOfRange(1, 1 + ivLen)),
                )
                String(c.doFinal(raw.copyOfRange(1 + ivLen, raw.size)), Charsets.UTF_8)
            }.getOrNull()
        }

        val store = SecureDpcStore(kv, cipher)
        // Legacy plaintext token auto-migrates and plaintext key is wiped immediately
        map[SecureDpcStore.KEY_LEGACY_TOKEN] = "legacy_tok_abc123"
        assertEquals("legacy_tok_abc123", store.readEnrollmentToken())
        assertNull(map[SecureDpcStore.KEY_LEGACY_TOKEN])
        assertTrue(map[SecureDpcStore.KEY_ENCRYPTED_TOKEN]!!.startsWith("v1:"))

        // Tampered ciphertext fails closed to null without crashing
        map[SecureDpcStore.KEY_ENCRYPTED_TOKEN] = "v1:corrupted!!!"
        assertNull(store.readEnrollmentToken())

        // Save fresh token and clear completely on release/logout
        store.saveEnrollmentToken("fresh_tok_xyz789")
        assertEquals("fresh_tok_xyz789", store.readEnrollmentToken())
        store.clearAll()
        assertTrue(map.isEmpty())
        assertNull(store.readEnrollmentToken())
    }
}
