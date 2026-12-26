package `in`.emiguard.portal

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

class PortalSessionLifecycleTest {
    @Test fun releaseRetiresManagementWithoutSigningCustomerOut() {
        val kv = MemoryKv()
        val store = SecureDpcStore(kv, ReversibleTestCipher())
        store.saveSession("account", "refresh")
        store.saveEnrolledAgreement("loan", "credential")
        kv.map["pending_release_ack_cmd_id"] = "ack"
        kv.map["push_enabled"] = "false"
        kv.map.keys.removeAll { SecureDpcStore.isManagementKey(it) }
        assertNull(store.readEnrolledAgreement())
        assertFalse(kv.map.containsKey("pending_release_ack_cmd_id"))
        assertEquals("false", kv.map["push_enabled"])
        assertEquals("account" to "refresh", store.readSession())
        store.clearEnrolledState()
        assertEquals("account" to "refresh", store.readSession())
    }

    private class MemoryKv : DpcKv {
        val map = mutableMapOf<String, String>()
        override fun get(key: String): String? = map[key]
        override fun put(key: String, value: String) { map[key] = value }
        override fun remove(key: String) { map.remove(key) }
        override fun clear() { map.clear() }
    }

    private class ReversibleTestCipher : TokenCipher {
        override fun encrypt(plaintext: String): String = "enc:$plaintext"
        override fun decrypt(ciphertext: String): String? =
            if (ciphertext.startsWith("enc:")) ciphertext.removePrefix("enc:") else null
    }

    @Test
    fun loginPersistsEncryptedSessionRestoresOnRestartAndWipesOnSignOut() = runBlocking {
        val kv = MemoryKv()
        val store = SecureDpcStore(kv, ReversibleTestCipher())
        val sessionStore = EncryptedPortalSessionStore(store)

        val coord1 = SessionCoordinator(sessionStore) { _ ->
            SessionCredentials("acc-2", "ref-2")
        }
        coord1.set(SessionCredentials("acc-1", "ref-1"))
        assertTrue(kv.map[SecureDpcStore.KEY_ENCRYPTED_ACCESS]?.startsWith("enc:") == true)
        assertTrue(kv.map[SecureDpcStore.KEY_ENCRYPTED_REFRESH]?.startsWith("enc:") == true)
        assertFalse(kv.map.values.contains("acc-1"))
        assertFalse(kv.map.values.contains("ref-1"))

        // Simulate app restart with brand new coordinator instance
        val coord2 = SessionCoordinator(sessionStore) { _ ->
            SessionCredentials("acc-2", "ref-2")
        }
        assertTrue(coord2.restore())
        assertEquals("acc-1", coord2.get()?.access)

        coord2.clear()
        assertNull(store.readSession())
        assertFalse(coord2.hasSession())
    }

    @Test
    fun concurrentExpiredRequestsPerformSingleFlightRefresh() = runBlocking {
        val kv = MemoryKv()
        val store = SecureDpcStore(kv, ReversibleTestCipher())
        val sessionStore = EncryptedPortalSessionStore(store)
        val refreshCount = AtomicInteger(0)

        val coord = SessionCoordinator(sessionStore) { _ ->
            Thread.sleep(60)
            val n = refreshCount.incrementAndGet()
            SessionCredentials("fresh-$n", "ref-2")
        }
        coord.set(SessionCredentials("expired", "ref-1"))

        val results = listOf(
            async { coord.withValidAccess { t -> if (t == "expired") throw SessionExpired() else "ok-$t" } },
            async { coord.withValidAccess { t -> if (t == "expired") throw SessionExpired() else "ok-$t" } },
            async { coord.withValidAccess { t -> if (t == "expired") throw SessionExpired() else "ok-$t" } },
        ).awaitAll()

        assertEquals(listOf("ok-fresh-1", "ok-fresh-1", "ok-fresh-1"), results)
        assertEquals(1, refreshCount.get())
        assertEquals("fresh-1", store.readSession()?.first)
    }

    @Test
    fun revokedRefreshTokenClearsStoredSessionAndThrowsExpired() = runBlocking {
        val kv = MemoryKv()
        val store = SecureDpcStore(kv, ReversibleTestCipher())
        val sessionStore = EncryptedPortalSessionStore(store)

        val coord = SessionCoordinator(sessionStore) { _ -> throw SessionExpired() }
        coord.set(SessionCredentials("old", "revoked"))

        var caught = false
        try {
            coord.withValidAccess<Unit> { throw SessionExpired() }
        } catch (_: SessionExpired) {
            caught = true
        }
        assertTrue(caught)
        assertNull(store.readSession())
        assertFalse(coord.hasSession())
    }

    @Test
    fun emptySessionRejectsProtectedCallImmediately() = runBlocking {
        val coord = SessionCoordinator(null) { _ -> SessionCredentials("a", "r") }
        assertFalse(coord.hasSession())
        var caught = false
        try {
            coord.withValidAccess<Unit> { }
        } catch (_: SessionExpired) {
            caught = true
        }
        assertTrue(caught)
    }
    @Test
    fun oldUnauthorizedRequestNeverRetriesAsNewAccount() = runBlocking {
        val started = CompletableDeferred<Unit>()
        val continueOld = CompletableDeferred<Unit>()
        var refreshCalls = 0
        val coord = SessionCoordinator(null) { refreshCalls++; SessionCredentials("renewed", "r") }
        coord.set(SessionCredentials("account-a", "a-refresh"))
        val old = async {
            runCatching {
                coord.withValidAccess { access ->
                    assertEquals("account-a", access)
                    started.complete(Unit)
                    continueOld.await()
                    throw SessionExpired()
                }
            }.exceptionOrNull()
        }
        started.await()
        coord.set(SessionCredentials("account-b", "b-refresh"))
        continueOld.complete(Unit)
        assertTrue(old.await() is SessionChanged)
        assertEquals(0, refreshCalls)
        assertEquals("account-b", coord.get()?.access)
    }

    @Test
    fun lateSuccessfulResultIsDiscardedOnSignOut() = runBlocking {
        val started = CompletableDeferred<Unit>()
        val finish = CompletableDeferred<Unit>()
        val coord = SessionCoordinator(null) { SessionCredentials("fresh", "r") }
        coord.set(SessionCredentials("old", "r"))
        val old = async {
            runCatching {
                coord.withValidAccess {
                    started.complete(Unit)
                    finish.await()
                    "private old account result"
                }
            }.exceptionOrNull()
        }
        started.await()
        coord.clear()
        finish.complete(Unit)
        assertTrue(old.await() is SessionChanged)
        assertFalse(coord.hasSession())
    }
    @Test
    fun replacingAgreementClearsOldSnapshotButSameAgreementRotationPreservesIt() {
        val kv = MemoryKv()
        val store = SecureDpcStore(kv, ReversibleTestCipher())
        store.saveSession("account", "refresh")
        store.saveEnrolledAgreement("loan-a", "token-a", "key-a")
        kv.map[SecureDpcStore.KEY_ENCRYPTED_SNAPSHOT] = "enc:previous snapshot"
        store.saveEnrolledAgreement("loan-a", "token-a-renewed", "key-a")
        assertEquals("enc:previous snapshot", kv.map[SecureDpcStore.KEY_ENCRYPTED_SNAPSHOT])
        assertEquals("loan-a" to "token-a-renewed", store.readEnrolledAgreement())
        store.saveEnrolledAgreement("loan-b", "token-b")
        assertNull(kv.map[SecureDpcStore.KEY_ENCRYPTED_SNAPSHOT])
        assertNull(store.readKeyFingerprint())
        assertEquals("loan-b" to "token-b", store.readEnrolledAgreement())
        assertEquals("account" to "refresh", store.readSession())
    }

    @Test
    fun displayCacheWipeKeysDoNotIncludeManagementOrAccountState() {
        assertTrue("cached_upi_vpa" in assignmentDisplayKeys)
        assertTrue("cached_profile_loan_id" in assignmentDisplayKeys)
        assertFalse("applied_state" in assignmentDisplayKeys)
        assertFalse(SecureDpcStore.KEY_ENCRYPTED_ACCESS in assignmentDisplayKeys)
        assertFalse(SecureDpcStore.KEY_ENCRYPTED_TOKEN in assignmentDisplayKeys)
    }
}
