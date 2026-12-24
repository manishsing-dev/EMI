package `in`.emiguard.admin

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger

class AdminSessionTest {
    @Test
    fun successfulAndFailedAgreementOperationsKeepValidSessionAlive() = runBlocking {
        var savedRefresh: String? = null
        var cleared = 0
        val mgr = AdminSessionManager(
            nowEpochSec = { 1000L },
            saveRefresh = { savedRefresh = it },
            clearRefresh = { cleared++; savedRefresh = null },
            refreshCall = { error("Should not refresh valid token") },
        )
        mgr.establish(TokenPair("acc-1", "ref-1", 5000L, aal2 = true))
        assertEquals("ref-1", savedRefresh)

        // Successful agreement save keeps session
        val created = mgr.withRetryOn401 { "agreement-123" }
        assertEquals("agreement-123", created)
        assertNotNull(mgr.current)

        // Ordinary 403 / 42501 / 400 / network error must NOT clear session
        for (ex in listOf(
            BackendError(403, "42501"),
            BackendError(401, "42501"),
            BackendError(400, "22023"),
            IOException("timeout"),
        )) {
            val caught = runCatching { mgr.withRetryOn401 { throw ex } }.exceptionOrNull()
            assertNotNull(caught)
            assertNotNull("Session must remain intact after $ex", mgr.current)
            assertEquals("ref-1", savedRefresh)
            assertEquals(0, cleared)
        }
    }

    @Test
    fun concurrentExpiredRequestsExecuteSingleFlightRefreshOnce() = runBlocking {
        val refreshCount = AtomicInteger(0)
        var saved: String? = null
        val mgr = AdminSessionManager(
            nowEpochSec = { 1000L },
            saveRefresh = { saved = it },
            clearRefresh = { saved = null },
            refreshCall = { oldRef ->
                assertEquals("ref-old", oldRef)
                refreshCount.incrementAndGet()
                delay(50)
                TokenPair("acc-new", "ref-new", 9000L, aal2 = true)
            },
        )
        mgr.establish(TokenPair("acc-old", "ref-old", 1010L, aal2 = true))

        val results = (1..5).map { idx ->
            async { mgr.withRetryOn401 { tok -> "$idx:${tok.access}" } }
        }.awaitAll()

        assertEquals(1, refreshCount.get())
        assertEquals("ref-new", saved)
        assertTrue(results.all { it.endsWith(":acc-new") })
    }

    @Test
    fun permanentlyRevokedRefreshTokenClearsSession() = runBlocking {
        var cleared = false
        val mgr = AdminSessionManager(
            nowEpochSec = { 1000L },
            saveRefresh = {},
            clearRefresh = { cleared = true },
            refreshCall = { throw BackendError(400, "refresh_token_already_used") },
        )
        mgr.establish(TokenPair("acc-expired", "ref-revoked", 900L, aal2 = true))

        val err = runCatching { mgr.withRetryOn401 { it.access } }.exceptionOrNull()
        assertTrue(err is BackendError)
        assertTrue(cleared)
        assertNull(mgr.current)
    }

    @Test
    fun appRestartRestoresPersistedSessionAndRefreshesCleanly() = runBlocking {
        var persisted: String? = "ref-persisted"
        val mgr = AdminSessionManager(
            nowEpochSec = { 1000L },
            saveRefresh = { persisted = it },
            clearRefresh = { persisted = null },
            refreshCall = { r ->
                assertEquals("ref-persisted", r)
                TokenPair("acc-restored", "ref-rotated", 8000L, aal2 = true)
            },
        )
        mgr.establish(TokenPair("stale", persisted!!, 0L, aal2 = true))
        val token = mgr.activeToken()
        assertEquals("acc-restored", token.access)
        assertEquals("ref-rotated", persisted)
    }
}
