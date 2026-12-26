package `in`.emiguard.portal

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal data class SessionCredentials(val access: String, val refresh: String)

/** A result belonging to a replaced or cleared account must never reach the new account. */
internal class SessionChanged : CancellationException("Session changed while the request was in progress")

/**
 * Pure Kotlin session & single-flight refresh coordinator.
 *
 * The generation changes on explicit sign-in, sign-out and restore, but not on
 * a refresh of the same session. A request started under a previous generation
 * must never retry using a different account's credentials or publish its data.
 */
internal class SessionCoordinator(
    private val store: PortalSessionStore? = null,
    private val refresher: suspend (String) -> SessionCredentials,
) {
    private data class Snapshot(val generation: Long, val credentials: SessionCredentials)
    private val stateLock = Any()
    private var generation = 0L

    @Volatile
    private var current: Snapshot? = null
    private val mutex = Mutex()

    fun set(next: SessionCredentials?) = synchronized(stateLock) {
        generation++
        current = null
        if (next == null) {
            store?.clear()
        } else {
            store?.save(next.access, next.refresh)
            current = Snapshot(generation, next)
        }
        Unit
    }

    fun get(): SessionCredentials? = current?.credentials

    fun restore(): Boolean = synchronized(stateLock) {
        val saved = store?.read() ?: return@synchronized false
        generation++
        current = Snapshot(generation, SessionCredentials(saved.first, saved.second))
        true
    }

    fun hasSession(): Boolean = current != null

    private fun sameGeneration(snap: Snapshot): Snapshot {
        val latest = current
        if (latest == null || latest.generation != snap.generation) throw SessionChanged()
        return latest
    }

    suspend fun <T> withValidAccess(block: suspend (String) -> T): T {
        val snap = current ?: throw SessionExpired()
        val result = try {
            block(snap.credentials.access)
        } catch (_: SessionExpired) {
            val renewed = mutex.withLock {
                val latest = sameGeneration(snap)
                if (latest.credentials.access != snap.credentials.access) {
                    latest
                } else {
                    try {
                        val fresh = refresher(latest.credentials.refresh)
                        synchronized(stateLock) {
                            // Do not overwrite a new account established while the refresh was suspended.
                            if (sameGeneration(snap) !== latest) throw SessionChanged()
                            store?.save(fresh.access, fresh.refresh)
                            Snapshot(latest.generation, fresh).also { current = it }
                        }
                    } catch (ex: SessionExpired) {
                        synchronized(stateLock) {
                            if (current === latest) set(null)
                            else throw SessionChanged()
                        }
                        throw ex
                    }
                }
            }
            sameGeneration(renewed)
            block(renewed.credentials.access)
        }
        // Also discard a successful response if the account changed while it was in flight.
        sameGeneration(snap)
        return result
    }

    fun clear() = set(null)
}
