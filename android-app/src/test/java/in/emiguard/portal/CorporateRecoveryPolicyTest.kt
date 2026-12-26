package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CorporateRecoveryPolicyTest {
    @Test fun activationCannotBeEnabledByReleaseBuildAlone() {
        assertTrue(CorporateRecoveryPolicy.activationAllowed(true, true, true, true, true))
        assertFalse(CorporateRecoveryPolicy.activationAllowed(false, true, true, true, true))
        assertFalse(CorporateRecoveryPolicy.activationAllowed(true, false, true, true, true))
        assertFalse(CorporateRecoveryPolicy.activationAllowed(true, true, false, true, true))
        assertFalse(CorporateRecoveryPolicy.activationAllowed(true, true, true, false, true))
        assertFalse(CorporateRecoveryPolicy.activationAllowed(true, true, true, true, false))
    }

    @Test fun corporateBuildAndVerifiedAssignmentAreBothRequired() {
        assertEquals(CorporateRecoveryPolicy.Readiness.NOT_CORPORATE_BUILD,
            CorporateRecoveryPolicy.readiness(false, true, true, true, ProtectionEvidence.ACTIVE))
        assertEquals(CorporateRecoveryPolicy.Readiness.ASSIGNMENT_UNVERIFIED,
            CorporateRecoveryPolicy.readiness(true, false, true, true, ProtectionEvidence.ACTIVE))
        assertEquals(CorporateRecoveryPolicy.Readiness.DEVICE_OWNER_REQUIRED,
            CorporateRecoveryPolicy.readiness(true, true, false, true, ProtectionEvidence.ACTIVE))
    }

    @Test fun olderUnsupportedOrUnverifiedDevicesDoNotClaimRecoveryProtection() {
        assertEquals(CorporateRecoveryPolicy.Readiness.API_UNAVAILABLE,
            CorporateRecoveryPolicy.readiness(true, true, true, false, ProtectionEvidence.ACTIVE))
        assertEquals(CorporateRecoveryPolicy.Readiness.API_UNAVAILABLE,
            CorporateRecoveryPolicy.readiness(true, true, true, true, ProtectionEvidence.UNAVAILABLE))
        assertEquals(CorporateRecoveryPolicy.Readiness.OS_STATUS_UNVERIFIED,
            CorporateRecoveryPolicy.readiness(true, true, true, true, ProtectionEvidence.UNVERIFIED))
    }

    @Test fun absentPolicyRequiresAdministrationAndPresentPolicyIsOnlyReportedEvidence() {
        assertEquals(CorporateRecoveryPolicy.Readiness.ADMIN_CONFIGURATION_REQUIRED,
            CorporateRecoveryPolicy.readiness(true, true, true, true, ProtectionEvidence.INACTIVE))
        assertEquals(CorporateRecoveryPolicy.Readiness.EXISTING_POLICY_REPORTED,
            CorporateRecoveryPolicy.readiness(true, true, true, true, ProtectionEvidence.ACTIVE))
    }
}
