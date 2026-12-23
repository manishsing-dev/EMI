package `in`.emiguard.portal

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal data class SessionCredentials(val access: String, val refresh: String)

/**
 * Pure Kotlin session & single-flight refresh coordinator (zero Android / org.json dependencies).
 * - Persists credentials through encrypted PortalSessionStore (AndroidKeyStore AES-256-GCM).
 * - Synchronizes concurrent 401 refresh calls via Mutex so only ONE refresh_token request fires.
 * - Clears stored credentials automatically on revoked refresh token or sign-out.
 */
internal class SessionCoordinator(
    private val store: PortalSessionStore? = null,
    private val refresher: suspend (String) -> SessionCredentials,
) {
    @Volatile
    private var current: SessionCredentials? = null
    private val mutex = Mutex()

    fun set(next: SessionCredentials?) {
        current = next
        if (next == null) store?.clear()
        else store?.save(next.access, next.refresh)
    }

    fun get(): SessionCredentials? = current

    fun restore(): Boolean {
        val saved = store?.read() ?: return false
        current = SessionCredentials(saved.first, saved.second)
        return true
    }

    fun hasSession(): Boolean = current != null

    suspend fun <T> withValidAccess(block: suspend (String) -> T): T {
        val snap = current ?: throw SessionExpired()
        return try {
            block(snap.access)
        } catch (_: SessionExpired) {
            val renewed = mutex.withLock {
                val latest = current
                if (latest != null && latest.access != snap.access) {
                    latest
                } else {
                    val tokenToRefresh = latest?.refresh ?: throw SessionExpired()
                    try {
                        val fresh = refresher(tokenToRefresh)
                        if (current !== latest) throw SessionExpired()
                        set(fresh)
                        fresh
                    } catch (ex: SessionExpired) {
                        if (current === latest) set(null)
                        throw ex
                    }
                }
            }
            block(renewed.access)
        }
    }

    fun clear() = set(null)
}
