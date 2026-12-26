package `in`.emiguard.admin

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal data class TokenPair(val access: String, val refresh: String, val expiresAt: Long, val aal2: Boolean)
internal class AdminSessionChanged : CancellationException("Admin session changed")

/** Refresh once under the same account generation; no cross-account retry or late result. */
internal class AdminSessionManager(
    private val nowEpochSec: () -> Long,
    private val saveRefresh: (String) -> Unit,
    private val clearRefresh: () -> Unit,
    private val refreshCall: suspend (String) -> TokenPair,
) {
    private data class Snapshot(val generation: Long, val tokens: TokenPair)
    private val lock = Any()
    private val mutex = Mutex()
    private var generation = 0L
    @Volatile private var snapshot: Snapshot? = null
    val current: TokenPair? get() = snapshot?.tokens

    fun establish(next: TokenPair) = synchronized(lock) {
        generation++
        snapshot = null
        if (next.aal2) saveRefresh(next.refresh) else clearRefresh()
        snapshot = Snapshot(generation, next)
        Unit
    }

    fun clear() = synchronized(lock) {
        generation++
        snapshot = null
        clearRefresh()
    }

    private fun matching(start: Snapshot): Snapshot {
        val current = snapshot
        if (current == null || current.generation != start.generation) throw AdminSessionChanged()
        return current
    }

    private suspend fun active(start: Snapshot): Snapshot {
        val current = matching(start)
        if (current.tokens.expiresAt > nowEpochSec() + 60) return current
        return refreshSingleFlight(current)
    }

    suspend fun activeToken(): TokenPair {
        val start = snapshot ?: throw BackendError(401,"session_expired")
        val ready = active(start)
        matching(ready)
        return ready.tokens
    }

    suspend fun <T> withRetryOn401(block: suspend (TokenPair) -> T): T {
        val start = snapshot ?: throw BackendError(401,"session_expired")
        val used = active(start)
        val result = try {
            block(used.tokens)
        } catch (err: BackendError) {
            if (err.status != 401 || err.code == "42501") throw err
            val refreshed = refreshSingleFlight(used)
            matching(refreshed)
            block(refreshed.tokens)
        }
        matching(start)
        return result
    }

    private suspend fun refreshSingleFlight(stale: Snapshot): Snapshot = mutex.withLock {
        val latest = matching(stale)
        if (latest.tokens.access != stale.tokens.access && latest.tokens.expiresAt > nowEpochSec() + 60) return@withLock latest
        try {
            val fresh = refreshCall(latest.tokens.refresh)
            if (!fresh.aal2) throw BackendError(403,"mfa_required")
            synchronized(lock) {
                if (matching(stale) !== latest) throw AdminSessionChanged()
                saveRefresh(fresh.refresh)
                Snapshot(latest.generation,fresh).also { snapshot = it }
            }
        } catch (err: BackendError) {
            synchronized(lock) {
                if (snapshot !== latest) throw AdminSessionChanged()
                if (isPermanentAuthRevocation(err)) clear()
            }
            throw err
        }
    }

    companion object {
        internal val PERMANENT_AUTH_CODES = setOf("refresh_token_not_found","refresh_token_already_used","invalid_grant","session_expired","session_not_found","user_not_found")
        fun isPermanentAuthRevocation(err: BackendError): Boolean = err.code in PERMANENT_AUTH_CODES
    }
}
