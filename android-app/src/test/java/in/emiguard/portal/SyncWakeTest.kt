package `in`.emiguard.portal
import org.junit.Assert.*
import org.junit.Test

class SyncWakeTest {
    @Test fun acceptsOnlyOpaqueSyncHints() {
        val id = "00000000-0000-4000-8000-000000000111"
        val valid = mapOf("wake" to "sync", "delivery" to id)
        assertEquals(id, SyncWake.validId(valid))
        assertNull(SyncWake.validId(valid + ("command" to "unlock")))
        assertNull(SyncWake.validId(valid + ("wake" to "release")))
        assertNull(SyncWake.validId(valid + ("delivery" to "malformed")))
    }
}
