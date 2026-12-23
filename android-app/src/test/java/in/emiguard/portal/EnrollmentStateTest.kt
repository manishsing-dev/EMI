package `in`.emiguard.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class EnrollmentStateTest {
    private val sampleId = "123e4567-e89b-12d3-a456-426614174000"
    private val sampleToken = "tok_secure_1234567890abcdef"

    @Test
    fun parsesDelimitedActivationPayload() {
        val parsed = EnrollmentParser.parseActivationInput("$sampleId:$sampleToken")
        assertNotNull(parsed)
        assertEquals(sampleId, parsed?.agreementId)
        assertEquals(sampleToken, parsed?.enrollmentToken)
    }

    @Test
    fun parsesJsonActivationPayloadWithAdminExtras() {
        val json = """
            {
              "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": {
                "loan_id": "$sampleId",
                "enrollment_token": "$sampleToken"
              }
            }
        """.trimIndent()
        val parsed = EnrollmentParser.parseActivationInput(json)
        assertNotNull(parsed)
        assertEquals(sampleId, parsed?.agreementId)
        assertEquals(sampleToken, parsed?.enrollmentToken)
    }

    @Test
    fun rejectsMalformedOrShortToken() {
        assertNull(EnrollmentParser.parseActivationInput("not-a-uuid:$sampleToken"))
        assertNull(EnrollmentParser.parseActivationInput("$sampleId:short"))
        assertNull(EnrollmentParser.parseActivationInput(""))
    }

    @Test
    fun resolvesAllFiveStartupStates() {
        assertEquals(
            AppStartupState.FIRST_INSTALL,
            EnrollmentParser.resolveStartupState(hasEnrollment = false, revoked = false, offline = false, balancePaise = null),
        )
        assertEquals(
            AppStartupState.ENROLLED,
            EnrollmentParser.resolveStartupState(hasEnrollment = true, revoked = false, offline = false, balancePaise = 150000L),
        )
        assertEquals(
            AppStartupState.OFFLINE,
            EnrollmentParser.resolveStartupState(hasEnrollment = true, revoked = false, offline = true, balancePaise = 150000L),
        )
        assertEquals(
            AppStartupState.REVOKED_OR_EXPIRED,
            EnrollmentParser.resolveStartupState(hasEnrollment = true, revoked = true, offline = false, balancePaise = null),
        )
        assertEquals(
            AppStartupState.COMPLETED,
            EnrollmentParser.resolveStartupState(hasEnrollment = true, revoked = false, offline = false, balancePaise = 0L),
        )
    }
}
