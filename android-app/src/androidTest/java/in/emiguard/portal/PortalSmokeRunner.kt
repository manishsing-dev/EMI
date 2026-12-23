package `in`.emiguard.portal

import android.app.Activity
import android.app.Instrumentation
import android.app.NotificationManager
import android.os.Bundle
import `in`.emiguard.portal.ui.EmiFormat
import kotlinx.coroutines.runBlocking

/** Run via am instrument on a test emulator. No network, auth storage or production credentials. */
class PortalSmokeRunner : Instrumentation() {
    override fun onCreate(arguments: Bundle?) {
        super.onCreate(arguments)
        start()
    }

    override fun onStart() {
        val results = Bundle()
        val test = runCatching {
            runBlocking {
                val code = "ab".repeat(32)
                var consumed = false
                var saved: Pair<String, String>? = null
                val store = object : PortalSessionStore {
                    override fun save(access: String, refresh: String) { saved = access to refresh }
                    override fun clear() { saved = null }
                    override fun read() = saved
                }
                val transport = PortalHttpTransport { _, path, body, bearer, method ->
                    check(method == "POST")
                    when (path) {
                        "/auth/v1/token?grant_type=password" ->
                            """{"access_token":"fixture","refresh_token":"fixture-refresh"}"""
                        "/rest/v1/rpc/redeem_customer_qr_link" -> {
                            check(bearer == "fixture" && body?.getString("p_code") == code && !consumed)
                            consumed = true
                            """{"linked":true,"agreement_id":"B","management_verified":false}"""
                        }
                        "/rest/v1/rpc/customer_statement" -> {
                            check(consumed && bearer == "fixture")
                            """[{"id":"A"},{"id":"B","schedule":[{"day":"2027-01-01","amount":20000},{"day":"2027-02-01","amount":20000}],"entries":[{"amount":5000}]}]"""
                        }
                        "/auth/v1/logout?scope=local" -> ""
                        else -> error("Unexpected network route")
                    }
                }
                val repo = PortalRepository(sessionStore = store, transport = transport)
                repo.signIn("fixture@example.invalid", "test-only")
                check(runCatching { repo.redeemCustomerQrLink("00000000-0000-0000-0000-000000000000") }
                    .exceptionOrNull() is InvalidCustomerInvitation)
                val receipt = repo.redeemCustomerQrLink("EMIGUARD:CUSTOMER:1:$code")
                val restored = PortalRepository(sessionStore = store, transport = transport)
                check(restored.restoreSession())
                val rows = restored.statements()
                val ids = List(rows.length()) { rows.getJSONObject(it).getString("id") }
                val index = checkNotNull(CustomerInvitation.statementIndex(ids, receipt.getString("agreement_id")))
                val statement = rows.getJSONObject(index)
                val schedule = statement.getJSONArray("schedule")
                val summary = EmiFormat.summarize(List(schedule.length()) {
                    val item = schedule.getJSONObject(it)
                    item.getString("day") to item.getLong("amount")
                }, statement.getJSONArray("entries").getJSONObject(0).getLong("amount")).first
                check(summary.balancePaise == 35000L && summary.nextDue?.remainingPaise == 15000L)
                restored.signOut()
                check(saved == null)
                results.putString("account", "PASS fixture sign-in, UUID rejection, invitation, restart, EMI, sign-out")
                if (!DeviceLocationHelper.hasPermission(targetContext)) {
                    check(DeviceLocationHelper.getCurrentFix(targetContext) == null)
                    results.putString("location_denied", "PASS")
                }
                if (!targetContext.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) {
                    runOnMainSync { DeviceRingManager.start(targetContext) }
                    check(!DeviceRingManager.isRinging.value)
                    results.putString("notifications_denied", "PASS")
                }
            }
        }
        test.exceptionOrNull()?.let { results.putString("failure", it.javaClass.simpleName + " at " + it.stackTrace.firstOrNull()?.lineNumber) }
        finish(if (test.isSuccess) Activity.RESULT_OK else Activity.RESULT_CANCELED, results)
    }
}
