package `in`.emiguard.portal

import org.junit.Assert.*
import org.junit.Test

class EnterprisePolicyManagerTest {
    @Test fun noCorporatePolicyInDebugConsumerOrUnverifiedMode() {
        assertTrue(EnterprisePolicyManager.permitted(true,true,true,true,false))
        assertFalse(EnterprisePolicyManager.permitted(false,true,true,true,false))
        assertFalse(EnterprisePolicyManager.permitted(true,false,true,true,false))
        assertFalse(EnterprisePolicyManager.permitted(true,true,false,true,false))
        assertFalse(EnterprisePolicyManager.permitted(true,true,true,false,false))
        assertFalse(EnterprisePolicyManager.permitted(true,true,true,true,true))
    }
    @Test fun individualFalseValuesClearAndAlienKeysAreIgnored() {
        assertEquals(mapOf("camera_disabled" to false),
            EnterprisePolicyManager.plannedValues(true,mapOf("camera_disabled" to false,"unsafe_remote_wipe" to true),emptySet()))
        assertEquals(mapOf("camera_disabled" to false, "debugging_features_disabled" to false),
            EnterprisePolicyManager.plannedValues(false,emptyMap(),setOf("camera_disabled","debugging_features_disabled","unknown_action")))
    }
}
