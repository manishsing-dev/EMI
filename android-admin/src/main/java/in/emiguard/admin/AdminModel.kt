package `in`.emiguard.admin

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant

internal data class AdminState(
    val configured: Boolean,
    val busy: Boolean = false,
    val verified: Boolean = false,
    val factors: List<String> = emptyList(),
    val shops: List<Shop> = emptyList(),
    val selected: Shop? = null,
    val workspace: Workspace? = null,
    val updated: Instant? = null,
    val error: String? = null,
    val receipt: String? = null,
    val quote: List<Instalment>? = null,
    val created: String? = null,
    val staff: List<StaffMember>? = null,
    val checkIn: Pair<String, CheckIn>? = null,
    val events: Pair<String, List<DeviceEvent>>? = null,
    val release: Pair<String, ReleaseState>? = null,
)

internal class AdminModel(application: Application) : AndroidViewModel(application) {
    private val api = AdminApi()
    private val store = SessionStore(application)
    private val sessionManager = AdminSessionManager(
        nowEpochSec = { Instant.now().epochSecond },
        saveRefresh = { refresh -> store.save(refresh) },
        clearRefresh = { store.clear() },
        refreshCall = { refresh ->
            val s = api.refresh(refresh)
            TokenPair(s.access, s.refresh, s.expiresAt, s.aal2)
        },
    )
    private fun Session.toPair() = TokenPair(access, refresh, expiresAt, aal2)
    private fun TokenPair.toSession() = Session(access, refresh, expiresAt, aal2)
    private var pendingSession: Session? = null
    private val mutable = MutableStateFlow(AdminState(api.configured))
    val state = mutable.asStateFlow()

    init { if (api.configured) restore() }

    fun restore() = run {
        val refresh = try {
            withContext(Dispatchers.IO) { store.load() }
        } catch (error: java.security.GeneralSecurityException) {
            withContext(Dispatchers.IO) { store.clear() }
            null
        }
        if (refresh != null) establish(withContext(Dispatchers.IO) { api.refresh(refresh) })
    }

    fun signIn(email: String, password: String) = run {
        establish(withContext(Dispatchers.IO) { api.password(email.trim(), password) })
    }

    fun verify(factor: String, code: String) = run {
        val pending = checkNotNull(pendingSession ?: sessionManager.current?.toSession())
        establish(withContext(Dispatchers.IO) { api.verify(pending, factor, code) })
    }

    private suspend fun establish(next: Session) {
        if (next.aal2) {
            pendingSession = null
            withContext(Dispatchers.IO) { sessionManager.establish(next.toPair()) }
            mutable.update { it.copy(verified = true, factors = emptyList()) }
            loadShops()
        } else {
            pendingSession = next
            val factors = withContext(Dispatchers.IO) {
                sessionManager.clear()
                api.factors(next)
            }
            mutable.update { it.copy(factors = factors, error = if (factors.isEmpty())
                "Set up an authenticator in the management website, then sign in again." else null) }
        }
    }

    private suspend fun <T> withActive(block: suspend (Session) -> T): T =
        sessionManager.withRetryOn401 { pair -> block(pair.toSession()) }

    fun shops() = run { loadShops() }

    private suspend fun loadShops() {
        mutable.update { it.copy(selected = null, workspace = null, updated = null, shops = emptyList(), receipt = null, quote = null, created = null, staff = null, checkIn = null, events = null, release = null) }
        val shops = withActive { current -> withContext(Dispatchers.IO) { api.shops(current) } }
        mutable.update { it.copy(shops = shops) }
    }

    fun select(shop: Shop) = run {
        mutable.update { it.copy(selected = shop, workspace = null, updated = null, receipt = null, quote = null, created = null, staff = null, checkIn = null, events = null, release = null) }
        refreshWorkspace(shop, 0)
    }

    fun refresh(page: Int? = null) = run {
        val current = state.value
        refreshWorkspace(checkNotNull(current.selected), page ?: current.workspace?.page ?: 0)
    }

    private suspend fun refreshWorkspace(shop: Shop, page: Int) {
        val workspace = withActive { current -> withContext(Dispatchers.IO) { api.workspace(current, shop, page) } }
        mutable.update { it.copy(workspace = workspace, updated = Instant.now()) }
    }

    fun cash(agreement: Agreement, amount: Long, reference: String) = run {
        val workspace = checkNotNull(state.value.workspace)
        check(workspace.collect && workspace.agreements.any { it.id == agreement.id })
        val receipt = try {
            withActive { current -> withContext(Dispatchers.IO) { api.cash(current, workspace.shop, agreement, amount, reference) } }
        } catch (error: java.io.IOException) {
            if (error is BackendError && error.status < 500) throw error
            throw UnconfirmedPayment(error)
        } catch (error: org.json.JSONException) {
            throw UnconfirmedPayment(error)
        } catch (error: IllegalArgumentException) {
            throw UnconfirmedPayment(error)
        }
        mutable.update { it.copy(receipt = receipt) }
        refreshWorkspace(workspace.shop, workspace.page)
    }

    fun clearReceipt() { mutable.update { it.copy(receipt = null) } }

    fun quote(terms: Terms) = run {
        val rows = withActive { current -> withContext(Dispatchers.IO) { api.quote(current, terms) } }
        mutable.update { it.copy(quote = rows) }
    }

    fun clearQuote() { mutable.update { it.copy(quote = null, created = null) } }

    fun createSale(sale: Sale) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner" && shop.inventoryEnabled && state.value.quote != null)
        val created = withActive { current ->
            val fresh = withContext(Dispatchers.IO) { api.shops(current) }.singleOrNull { it.id == shop.id }
            if (fresh == null || !fresh.inventoryEnabled || fresh.role != "owner") throw BackendError(403, "42501")
            withContext(Dispatchers.IO) { api.createSale(current, shop, sale) }
        }
        mutable.update { it.copy(created = created, quote = null) }
        refreshWorkspace(shop, 0)
    }

    fun createCustomer(name: String, phone: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        withActive { current -> withContext(Dispatchers.IO) { api.createCustomer(current, shop, name, phone) } }
        mutable.update { it.copy(created = "Customer created") }
        refreshWorkspace(shop, 0)
    }

    fun archive(customer: Customer, reason: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        withActive { current -> withContext(Dispatchers.IO) { api.archive(current, shop, customer, reason) } }
        mutable.update { it.copy(created = if (customer.archived) "Customer restored" else "Customer archived") }
        refreshWorkspace(shop, 0)
    }

    fun staff() = run {
        val shop = checkNotNull(state.value.selected)
        val rows = withActive { current -> withContext(Dispatchers.IO) { api.staff(current, shop) } }
        mutable.update { it.copy(staff = rows) }
    }

    fun events(agreement: Agreement) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role in setOf("owner", "cashier"))
        mutable.update { it.copy(checkIn = null, events = null) }
        val rows = withActive { current -> withContext(Dispatchers.IO) { api.deviceEvents(current, shop, agreement) } }
        mutable.update { if (it.selected == shop) it.copy(events = agreement.id to rows) else it }
        val heartbeat = withActive { current -> withContext(Dispatchers.IO) { api.checkIn(current, shop, agreement) } }
        mutable.update { if (it.selected == shop) it.copy(checkIn = agreement.id to heartbeat) else it }
    }
    fun release(agreement: Agreement, reason: String? = null) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && (reason == null || shop.role == "owner"))
        mutable.update { it.copy(release = null) }
        val status = withActive { current -> withContext(Dispatchers.IO) { api.release(current, shop, agreement, reason) } }
        mutable.update { it.copy(release = agreement.id to status) }
    }

    fun logout() = run {
        val current = sessionManager.current?.toSession() ?: pendingSession
        clearSession()
        if (current != null) {
            try {
                withContext(Dispatchers.IO) { api.logout(current) }
            } catch (error: java.io.IOException) {
                mutable.update { it.copy(error = "Signed out on this device. Server sign-out could not be confirmed.") }
            }
        }
    }

    private suspend fun clearSession() {
        pendingSession = null
        mutable.value = AdminState(api.configured, busy = true)
        withContext(Dispatchers.IO) { sessionManager.clear() }
    }

    private fun run(action: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                action()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                val message = when {
                    error is UnconfirmedPayment -> "Payment outcome is unknown. Check the ledger and retry only with the same amount and reference."
                    error is BackendError && AdminSessionManager.isPermanentAuthRevocation(error) -> {
                        clearSession()
                        "Your session has expired. Sign in again to continue."
                    }
                    error is BackendError && error.code == "mfa_required" -> {
                        "Multi-factor authentication (authenticator code) is required for this action."
                    }
                    error is BackendError && (error.status == 403 || error.code == "42501") -> {
                        "Permission denied for this action. Your session is still active."
                    }
                    error is BackendError && error.code == "23505" -> "Duplicate record or payment reference detected. Check the ledger before retrying."
                    error is BackendError && error.code == "22023" -> "Agreement or request validation failed. Review the fields and eligibility rules."
                    error is BackendError && error.code == "0A000" -> "This capability is currently unavailable on the server."
                    error is BackendError && error.code in setOf("PGRST202", "42883") -> "This capability requires an updated backend migration."
                    error is BackendError && error.status == 429 -> "Too many requests. Wait before trying again."
                    error is BackendError && !mutable.value.verified -> "Sign-in or verification failed. Check your credentials and authenticator code."
                    error is BackendError && error.status < 500 -> "Command rejected by server validation. Check the agreement status and permissions."
                    error is java.io.IOException -> "Synchronization failed — server unreachable. Check your connection and retry."
                    else -> "Synchronization failed. The request could not be completed."
                }
                mutable.update { it.copy(error = message) }
            } finally {
                mutable.update { it.copy(busy = false) }
            }
        }
    }

    private class UnconfirmedPayment(cause: Throwable) : Exception(cause)
}


