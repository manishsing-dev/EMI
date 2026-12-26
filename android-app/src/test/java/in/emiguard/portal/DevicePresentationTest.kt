package `in`.emiguard.portal

import `in`.emiguard.portal.ui.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DevicePresentationTest {
    @Test fun networkIsNotInternetUntilValidated() {
        assertEquals(InternetReadiness.OFFLINE, internetReadiness(false, false, false))
        assertEquals(InternetReadiness.UNVALIDATED, internetReadiness(true, true, false))
        assertEquals(InternetReadiness.VALIDATED, internetReadiness(true, true, true))
    }

    @Test fun failedAttemptDoesNotRepresentSuccess() {
        val net = InternetReadiness.VALIDATED
        assertEquals(SyncDisplay.WAITING, syncDisplay(net, false, false, false, null, null))
        assertEquals(SyncDisplay.REFRESHING, syncDisplay(net, true, false, false, 200, 100))
        assertEquals(SyncDisplay.RETRY, syncDisplay(net, false, false, false, 200, 100))
        assertEquals(SyncDisplay.RETRY, syncDisplay(net, false, false, true, 200, 100))
        assertEquals(SyncDisplay.SYNCED, syncDisplay(net, false, false, false, 300, 301))
        assertEquals(SyncDisplay.ACCESS_REQUIRED, syncDisplay(net, false, true, false, 300, 301))
        assertEquals(SyncDisplay.NO_INTERNET, syncDisplay(InternetReadiness.UNVALIDATED, false, false, false, 300, 301))
    }

    @Test fun missingAssignmentDoesNotBecomeFictionalIdentity() {
        assertNull(visibleWorkValue(null))
        assertNull(visibleWorkValue("  "))
        assertNull(visibleWorkValue("null"))
        assertNull(visibleWorkValue("Customer"))
        assertEquals("Example Employee B", visibleWorkValue(" Example Employee B "))
    }
}
