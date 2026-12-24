package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class DeviceSyncErrorTest {
    @Test
    fun errorTagFormatsHttpStatusAndSqlState() {
        assertEquals("HTTP_401_42501", DeviceSyncJobService.errorTag(PortalRequestFailed(401, "42501")))
        assertEquals("HTTP_404_PGRST202", DeviceSyncJobService.errorTag(PortalRequestFailed(404, "PGRST202")))
        assertEquals("HTTP_500_ERR", DeviceSyncJobService.errorTag(PortalRequestFailed(500, "")))
        assertEquals("IOException", DeviceSyncJobService.errorTag(IOException("timeout")))
    }

    @Test
    fun credentialRejectionMatchesAuthErrorsOnly() {
        assertTrue(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(401, "42501")))
        assertTrue(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(403, "42501")))
        assertTrue(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(401, "")))
        assertFalse(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(404, "PGRST202")))
        assertFalse(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(401, "PGRST202")))
        assertFalse(DeviceSyncJobService.isCredentialRejected(PortalRequestFailed(500, "XX000")))
        assertFalse(DeviceSyncJobService.isCredentialRejected(IOException("offline")))
    }

    @Test
    fun classifySyncFailureSeparatesAllExpectedCategories() {
        assertEquals(SyncFailureReason.INVITATION_EXPIRED, classifySyncFailure(401, "42501", "Pairing invitation expired"))
        assertEquals(SyncFailureReason.INVITATION_EXPIRED, classifySyncFailure(401, "42501", "Pairing invitation must be exchanged before sync"))
        assertEquals(SyncFailureReason.CREDENTIAL_EXPIRED, classifySyncFailure(401, "42501", "Device credential expired"))
        assertEquals(SyncFailureReason.CREDENTIAL_REVOKED, classifySyncFailure(401, "42501", "Device credential revoked"))
        assertEquals(SyncFailureReason.DEVICE_RELEASED, classifySyncFailure(401, "42501", "Management already released"))
        assertEquals(SyncFailureReason.AGREEMENT_MISMATCH, classifySyncFailure(403, "42501", "Agreement unavailable"))
        assertEquals(SyncFailureReason.ENV_MISMATCH, classifySyncFailure(400, "", "ENV_MISMATCH"))
        assertEquals(SyncFailureReason.SESSION_EXPIRED, classifySyncFailure(401, "PGRST301", "JWT expired"))
        assertEquals(SyncFailureReason.PERMISSION_DENIED, classifySyncFailure(401, "42501", "Forbidden"))
        assertEquals(SyncFailureReason.ENDPOINT_UNAVAILABLE, classifySyncFailure(404, "PGRST202", "Could not find function"))
        assertEquals(SyncFailureReason.SERVER_ERROR, classifySyncFailure(503, "", "Service unavailable"))
        assertEquals(SyncFailureReason.NETWORK_ERROR, DeviceSyncJobService.classifyThrowable(IOException("offline")))
        assertEquals(SyncFailureReason.ENV_MISMATCH, DeviceSyncJobService.classifyThrowable(IllegalArgumentException("ENV_MISMATCH")))
    }

    @Test
    fun pauseBackgroundRetriesStopsTerminalReasonsOnly() {
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.INVITATION_EXPIRED))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.CREDENTIAL_EXPIRED))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.CREDENTIAL_REVOKED))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.DEVICE_RELEASED))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.AGREEMENT_MISMATCH))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.ENV_MISMATCH))
        assertTrue(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.PERMISSION_DENIED))

        assertFalse(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.NETWORK_ERROR))
        assertFalse(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.SERVER_ERROR))
        assertFalse(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.ENDPOINT_UNAVAILABLE))
        assertFalse(DeviceSyncJobService.shouldPauseBackgroundRetries(SyncFailureReason.UNKNOWN))
    }

    @Test
    fun shouldRenewCredentialOnlyWithinWindowForEnrolledDevice() {
        val nowMs = java.time.OffsetDateTime.parse("2026-12-23T00:00:00Z").toInstant().toEpochMilli()
        assertTrue(DeviceSyncJobService.shouldRenewCredential("enrolled_device", "2027-01-05T00:00:00+00:00", nowMs))
        assertFalse(DeviceSyncJobService.shouldRenewCredential("enrolled_device", "2027-02-20T00:00:00Z", nowMs))
        assertFalse(DeviceSyncJobService.shouldRenewCredential("enrolled_device", "2026-12-22T00:00:00Z", nowMs))
        assertFalse(DeviceSyncJobService.shouldRenewCredential("pairing_qr", "2026-12-28T00:00:00Z", nowMs))
        assertFalse(DeviceSyncJobService.shouldRenewCredential(null, "2026-12-28T00:00:00Z", nowMs))
        assertFalse(DeviceSyncJobService.shouldRenewCredential("enrolled_device", "not-a-date", nowMs))
    }

    @Test
    fun syncStepLabelsMapKnownStages() {
        assertEquals("provisioning setup", DeviceSyncJobService.syncStepLabel("provisioning"))
        assertEquals("account status check", DeviceSyncJobService.syncStepLabel("borrower_status"))
        assertEquals("credential renewal", DeviceSyncJobService.syncStepLabel("renew_credential"))
        assertEquals("device check-in", DeviceSyncJobService.syncStepLabel("heartbeat"))
        assertEquals("command check", DeviceSyncJobService.syncStepLabel("poll_commands"))
        assertEquals("release eligibility check", DeviceSyncJobService.syncStepLabel("void_release_check"))
        assertEquals("command confirmation", DeviceSyncJobService.syncStepLabel("ack_command"))
        assertEquals("device sync", DeviceSyncJobService.syncStepLabel("unknown"))
    }
}
