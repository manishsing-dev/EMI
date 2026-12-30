package `in`.emiguard.portal

import `in`.emiguard.portal.ui.SetupStatus
import `in`.emiguard.portal.ui.notificationReadiness
import `in`.emiguard.portal.ui.permissionReadiness
import `in`.emiguard.portal.ui.priorSyncReadiness
import org.junit.Assert.assertEquals
import org.junit.Test

class PermissionReadinessTest {
    @Test fun observedPermissionStatesAreDistinct() {
        assertEquals(SetupStatus.NOT_REQUESTED, permissionReadiness(false, true, false))
        assertEquals(SetupStatus.UNSUPPORTED, permissionReadiness(true, false, false))
        assertEquals(SetupStatus.NOT_GRANTED, permissionReadiness(true, true, false))
        assertEquals(SetupStatus.GRANTED, permissionReadiness(true, true, true))
        assertEquals(SetupStatus.UNVERIFIED, permissionReadiness(null, true, true))
        assertEquals(SetupStatus.UNVERIFIED, permissionReadiness(true, null, true))
        assertEquals(SetupStatus.UNVERIFIED, permissionReadiness(true, true, null))
    }

    @Test fun notificationPermissionAndOsSettingAreBothRequired() {
        assertEquals(SetupStatus.GRANTED, notificationReadiness(true, true))
        assertEquals(SetupStatus.NOT_GRANTED, notificationReadiness(true, false))
        assertEquals(SetupStatus.NOT_GRANTED, notificationReadiness(false, true))
        assertEquals(SetupStatus.UNVERIFIED, notificationReadiness(true, null))
    }

    @Test fun priorSuccessfulCheckDoesNotRemainCurrentForever() {
        val now = 3_000_000L
        assertEquals(SetupStatus.NOT_CONFIGURED, priorSyncReadiness(false, now, now, false, now))
        assertEquals(SetupStatus.NOT_CONFIGURED, priorSyncReadiness(true, now, 0, false, now))
        assertEquals(SetupStatus.UNVERIFIED, priorSyncReadiness(true, now, now + 1, false, now))
        assertEquals(SetupStatus.OBSERVED, priorSyncReadiness(true, now, now - 30*60*1000, false, now))
        assertEquals(SetupStatus.STALE, priorSyncReadiness(true, now, now - 30*60*1000 - 1, false, now))
        assertEquals(SetupStatus.FAILED, priorSyncReadiness(true, now, now - 1000, true, now))
    }
}
