package `in`.emiguard.portal

import org.junit.Assert.*
import org.junit.Test

class DeviceProtectionChecksTest {
    @Test fun observesActualStateOnly() {
        assertTrue(DeviceProtectionChecks.observe(true) { true }.active)
        assertEquals(ProtectionEvidence.INACTIVE, DeviceProtectionChecks.observe(true) { false })
        assertEquals(ProtectionEvidence.UNAVAILABLE, DeviceProtectionChecks.observe(false) { error("must not read") })
        assertEquals(ProtectionEvidence.UNAVAILABLE, DeviceProtectionChecks.observe(true, false) { error("must not read") })
        assertEquals(ProtectionEvidence.UNAVAILABLE, DeviceProtectionChecks.observe(true) { throw UnsupportedOperationException() })
        assertEquals(ProtectionEvidence.UNVERIFIED, DeviceProtectionChecks.observe(true) { throw SecurityException() })
        assertFalse(ProtectionEvidence.UNVERIFIED.active)
    }

    @Test fun releaseClearsAndVerifiesConfiguredEnterprisePolicy() {
        var configured = true
        val calls = mutableListOf<String>()
        DeviceProtectionChecks.clearExistingEnterpriseFrp(true,
            hasPolicy = { calls += "read"; configured },
            clear = { calls += "clear"; configured = false })
        assertEquals(listOf("read", "clear", "read"), calls)
        assertFalse(configured)
    }

    @Test fun oldAndUnsupportedDevicesRemainReleasable() {
        DeviceProtectionChecks.clearExistingEnterpriseFrp(false,
            hasPolicy = { error("must not read") }, clear = { error("must not clear") })
        DeviceProtectionChecks.clearExistingEnterpriseFrp(true,
            hasPolicy = { throw UnsupportedOperationException() }, clear = { error("must not clear") })
        DeviceProtectionChecks.clearExistingEnterpriseFrp(true,
            hasPolicy = { false }, clear = { error("must not clear") })
    }

    @Test fun failedOrUnverifiedCleanupCannotReportSuccess() {
        assertTrue(runCatching {
            DeviceProtectionChecks.clearExistingEnterpriseFrp(true, { true }, {})
        }.isFailure)
        assertTrue(runCatching {
            DeviceProtectionChecks.clearExistingEnterpriseFrp(true, { true }, { throw SecurityException() })
        }.isFailure)
        assertTrue(runCatching {
            DeviceProtectionChecks.clearExistingEnterpriseFrp(true, { throw SecurityException() }, {})
        }.isFailure)
    }
}
