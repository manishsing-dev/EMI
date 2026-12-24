package `in`.emiguard.admin

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal data class TokenPair(val access: String, val refresh: String, val expiresAt: Long, val aal2: Boolean)

/**
 * Pure Kotlin single-flight session coordinator for EMIGuard Admin Android.
 * - Uses a Mutex so concurrent requests after saving an agreement never reuse the same rotating refresh token.
 * - Retries once after a single-flight refresh on HTTP 401 before clearing the session.
 * - Never clears a valid session for ordinary 403/42501 permission, validation, or network errors.
 */
internal class AdminSessionManager(
    private val nowEpochSec: () -> Long,
    private val saveRefresh: (String) -> Unit,
    private val clearRefresh: () -> Unit,
    private val refreshCall: suspend (String) -> TokenPair,
) {
    @Volatile
    var current: TokenPair? = null
        private set

    private val mutex = Mutex()

    fun establish(next: TokenPair) {
        current = next
        if (next.aal2) saveRefresh(next.refresh) else clearRefresh()
    }

    fun clear() {
        current = null
        clearRefresh()
    }

    suspend fun activeToken(): TokenPair {
        val snap = current ?: throw BackendError(401, "session_expired")
        if (snap.expiresAt > nowEpochSec() + 60) return snap
        return refreshSingleFlight(snap)
    }

    suspend fun <T> withRetryOn401(block: suspend (TokenPair) -> T): T {
        val used = activeToken()
        return try {
            block(used)
        } catch (err: BackendError) {
            // Only HTTP 401 (excluding Postgres 42501 privilege denials) triggers token refresh.
            if (err.status != 401 || err.code == "42501") throw err
            val refreshed = refreshSingleFlight(used)
            block(refreshed)
        }
    }

    private suspend fun refreshSingleFlight(stale: TokenPair): TokenPair = mutex.withLock {
        val latest = current ?: throw BackendError(401, "session_expired")
        if (latest.access != stale.access && latest.expiresAt > nowEpochSec() + 60) {
            return@withLock latest
        }
        try {
            val fresh = refreshCall(latest.refresh)
            if (!fresh.aal2) {
                throw BackendError(403, "mfa_required")
            }
            if (current === latest) {
                current = fresh
                saveRefresh(fresh.refresh)
            }
            fresh
        } catch (err: BackendError) {
            if (isPermanentAuthRevocation(err)) {
                if (current === latest) clear()
            }
            throw err
        }
    }

    companion object {
        internal val PERMANENT_AUTH_CODES = setOf(
            "refresh_token_not_found",
            "refresh_token_already_used",
            "invalid_grant",
            "session_expired",
            "session_not_found",
            "user_not_found",
        )

        fun isPermanentAuthRevocation(err: BackendError): Boolean =
            err.code in PERMANENT_AUTH_CODES
    }
}
