package `in`.emiguard.portal

import `in`.emiguard.portal.familyguard.FamilyGuardEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FamilyGuardEngineTest {
    @Test
    fun adultAccountsNeverReceiveChildPolicies() {
        val adult = FamilyGuardEngine.canApplyChildPolicy(FamilyGuardEngine.MemberRole.ADULT, false)
        assertFalse(adult.allowed)
        assertEquals(FamilyGuardEngine.CommandState.UNSUPPORTED, adult.state)

        val guardian = FamilyGuardEngine.canApplyChildPolicy(FamilyGuardEngine.MemberRole.GUARDIAN, false)
        assertFalse(guardian.allowed)
        assertEquals(FamilyGuardEngine.CommandState.UNSUPPORTED, guardian.state)

        val child = FamilyGuardEngine.canApplyChildPolicy(FamilyGuardEngine.MemberRole.CHILD, false)
        assertTrue(child.allowed)
        assertEquals(FamilyGuardEngine.CommandState.APPLIED, child.state)
    }

    @Test
    fun releasedDevicesRejectPoliciesAndLocation() {
        val decision = FamilyGuardEngine.canApplyChildPolicy(FamilyGuardEngine.MemberRole.CHILD, true)
        assertFalse(decision.allowed)
        assertEquals(FamilyGuardEngine.CommandState.CANCELLED, decision.state)

        assertFalse(FamilyGuardEngine.canUploadLocation(true, true, true, isSosEmergency = true))
    }

    @Test
    fun locationUploadRequiresPermissionAndConsent() {
        assertFalse(FamilyGuardEngine.canUploadLocation(locationConsentGranted = false, runtimePermissionGranted = true, isReleased = false))
        assertFalse(FamilyGuardEngine.canUploadLocation(locationConsentGranted = true, runtimePermissionGranted = false, isReleased = false))
        assertTrue(FamilyGuardEngine.canUploadLocation(locationConsentGranted = true, runtimePermissionGranted = true, isReleased = false))
        assertTrue(FamilyGuardEngine.canUploadLocation(locationConsentGranted = false, runtimePermissionGranted = true, isReleased = false, isSosEmergency = true))
    }

    @Test
    fun locationFreshnessSeparatesLiveStalePausedAndUnavailable() {
        val now = 1_700_000_000_000L
        assertEquals(FamilyGuardEngine.LocationFreshness.PAUSED, FamilyGuardEngine.classifyLocationFreshness(false, now, now))
        assertEquals(FamilyGuardEngine.LocationFreshness.UNAVAILABLE, FamilyGuardEngine.classifyLocationFreshness(true, null, now))
        assertEquals(FamilyGuardEngine.LocationFreshness.LIVE, FamilyGuardEngine.classifyLocationFreshness(true, now - 60_000L, now))
        assertEquals(FamilyGuardEngine.LocationFreshness.STALE, FamilyGuardEngine.classifyLocationFreshness(true, now - 30L * 60_000L, now))
    }

    @Test
    fun releaseClearsCredentialsOnlyAfterPoliciesClearedAndAckDelivered() {
        assertFalse(FamilyGuardEngine.shouldClearCredentialsAfterRelease("release_device", false, true))
        assertFalse(FamilyGuardEngine.shouldClearCredentialsAfterRelease("release_device", true, false))
        assertTrue(FamilyGuardEngine.shouldClearCredentialsAfterRelease("release_device", true, true))
        assertFalse(FamilyGuardEngine.shouldClearCredentialsAfterRelease("ring", true, true))
    }

    @Test
    fun sha256MatchesExpectedHexLength() {
        val digest = FamilyGuardEngine.sha256Hex("FG-PAIR-TEST-TOKEN")
        assertEquals(64, digest.length)
        assertTrue(digest.matches(Regex("^[a-f0-9]{64}$")))
    }

    @Test
    fun emergencyNumbersArePreserved() {
        assertTrue(FamilyGuardEngine.EMERGENCY_NUMBERS.containsAll(listOf("112", "100", "108")))
    }
}
