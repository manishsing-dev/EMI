package `in`.emiguard.portal

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SafetyGuardCompanionRepositoryTest {
    @Test
    fun requiresCurrentVersionAndDatedProviderEvidence() {
        val data = org.json.JSONObject().put("version", 3).put("outcome", "applied")
        val unknown = guardEvidence(3, null)
        assertEquals(unknown, guardEvidence(3, data))
        data.put("observed_at", "2026-12-24T13:30:00+00:00")
        assertEquals(unknown, guardEvidence(4, data))
        for (outcome in listOf("applied", "noncompliant", "unsupported")) {
            org.junit.Assert.assertTrue(guardEvidence(3, data.put("outcome", outcome)).contains("reported $outcome at"))
        }
        assertEquals(unknown, guardEvidence(3, data.put("outcome", "requested")))
    }

    @Test
    fun snapshotAndAcknowledgementUseOnlyDeviceCredentialsAtTheConfiguredOrigin() = runBlocking {
        val paths = mutableListOf<String>()
        val repository = PortalRepository(transport = PortalHttpTransport { base, path, body, token, method ->
            assertEquals(BuildConfig.BACKEND_URL, base)
            assertEquals("POST", method)
            assertNull(token)
            assertEquals("fixture-identity", body?.getString("p_identity"))
            assertEquals("fixture-device-credential", body?.getString("p_credential"))
            paths += path
            if (path.endsWith("corporate_acknowledge_disclosure")) {
                assertEquals("fixture-assignment", body?.getString("p_assignment"))
                assertEquals("fixture-disclosure", body?.getString("p_disclosure"))
                "\"2026-01-01T00:00:00Z\""
            } else {
                """{"profile":{"asset_tag":"SG-01"},"disclosure":null,"policy":null,"support":null}"""
            }
        })
        assertEquals("SG-01", repository.corporateDeviceSnapshot("fixture-identity", "fixture-device-credential")
            .getJSONObject("profile").getString("asset_tag"))
        repository.corporateAcknowledgeDisclosure("fixture-identity", "fixture-device-credential",
            "fixture-assignment", "fixture-disclosure")
        assertEquals(listOf("/rest/v1/rpc/corporate_device_snapshot", "/rest/v1/rpc/corporate_acknowledge_disclosure"), paths)
    }
}
