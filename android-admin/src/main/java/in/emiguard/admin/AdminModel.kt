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
    private var session: Session? = null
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
        val pending = checkNotNull(session)
        establish(withContext(Dispatchers.IO) { api.verify(pending, factor, code) })
    }

    private suspend fun establish(next: Session) {
        session = next
        if (next.aal2) {
            withContext(Dispatchers.IO) { store.save(next.refresh) }
            mutable.update { it.copy(verified = true, factors = emptyList()) }
            loadShops()
        } else {
            val factors = withContext(Dispatchers.IO) {
                store.clear()
                api.factors(next)
            }
            mutable.update { it.copy(factors = factors, error = if (factors.isEmpty())
                "Set up an authenticator in the management website, then sign in again." else null) }
        }
    }

    private suspend fun active(): Session {
        val current = checkNotNull(session)
        if (current.expiresAt > Instant.now().epochSecond + 60) return current
        return withContext(Dispatchers.IO) {
            api.refresh(current.refresh).also {
                if (!it.aal2) throw BackendError(401, "")
                store.save(it.refresh)
                session = it
            }
        }
    }

    fun shops() = run { loadShops() }

    private suspend fun loadShops() {
        mutable.update { it.copy(selected = null, workspace = null, updated = null, shops = emptyList(), receipt = null, quote = null, created = null, staff = null, checkIn = null, events = null, release = null) }
        val current = active()
        val shops = withContext(Dispatchers.IO) { api.shops(current) }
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
        val current = active()
        val workspace = withContext(Dispatchers.IO) { api.workspace(current, shop, page) }
        mutable.update { it.copy(workspace = workspace, updated = Instant.now()) }
    }

    fun cash(agreement: Agreement, amount: Long, reference: String) = run {
        val workspace = checkNotNull(state.value.workspace)
        check(workspace.collect && workspace.agreements.any { it.id == agreement.id })
        val current = active()
        val receipt = try {
            withContext(Dispatchers.IO) { api.cash(current, workspace.shop, agreement, amount, reference) }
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
        val current = active()
        val rows = withContext(Dispatchers.IO) { api.quote(current, terms) }
        mutable.update { it.copy(quote = rows) }
    }

    fun clearQuote() { mutable.update { it.copy(quote = null, created = null) } }

    fun createSale(sale: Sale) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner" && shop.inventoryEnabled && state.value.quote != null)
        val current = active()
        val fresh = withContext(Dispatchers.IO) { api.shops(current) }.singleOrNull { it.id == shop.id }
        if (fresh == null || !fresh.inventoryEnabled || fresh.role != "owner") throw BackendError(403, "42501")
        val created = withContext(Dispatchers.IO) { api.createSale(current, shop, sale) }
        mutable.update { it.copy(created = created, quote = null) }
        refreshWorkspace(shop, 0)
    }

    fun createCustomer(name: String, phone: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        val current = active()
        withContext(Dispatchers.IO) { api.createCustomer(current, shop, name, phone) }
        mutable.update { it.copy(created = "Customer created") }
        refreshWorkspace(shop, 0)
    }

    fun archive(customer: Customer, reason: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        val current = active()
        withContext(Dispatchers.IO) { api.archive(current, shop, customer, reason) }
        mutable.update { it.copy(created = if (customer.archived) "Customer restored" else "Customer archived") }
        refreshWorkspace(shop, 0)
    }

    fun staff() = run {
        val shop = checkNotNull(state.value.selected)
        val current = active()
        val rows = withContext(Dispatchers.IO) { api.staff(current, shop) }
        mutable.update { it.copy(staff = rows) }
    }

    fun events(agreement: Agreement) = run {
        val shop = checkNotNull(state.value.selected)
        val current = active()
        check(shop.branch == null && shop.role in setOf("owner", "cashier"))
        mutable.update { it.copy(checkIn = null, events = null) }
        val rows = withContext(Dispatchers.IO) { api.deviceEvents(current, shop, agreement) }
        mutable.update { if (it.selected == shop) it.copy(events = agreement.id to rows) else it }
        val heartbeat = withContext(Dispatchers.IO) { api.checkIn(current, shop, agreement) }
        mutable.update { if (it.selected == shop) it.copy(checkIn = agreement.id to heartbeat) else it }
    }
    fun release(agreement: Agreement, reason: String? = null) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && (reason == null || shop.role == "owner"))
        mutable.update { it.copy(release = null) }
        val current = active()
        val status = withContext(Dispatchers.IO) { api.release(current, shop, agreement, reason) }
        mutable.update { it.copy(release = agreement.id to status) }
    }

    fun logout() = run {
        val current = session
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
        session = null
        mutable.value = AdminState(api.configured, busy = true)
        withContext(Dispatchers.IO) { store.clear() }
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
                    error is BackendError && (error.status == 401 || (error.code == "refresh_token_not_found") ||
                        error.code == "refresh_token_already_used") -> {
                        clearSession()
                        "Sign in again to continue."
                    }
                    error is BackendError && (error.status == 403 || error.code == "42501") -> {
                        mutable.update { it.copy(workspace = null, selected = null, shops = emptyList(), updated = null) }
                        "Access denied. Reload your workspaces to check your current permissions."
                    }
                    error is BackendError && error.code == "23505" -> "That payment reference is already in use. Check the ledger."
                    error is BackendError && error.code in setOf("PGRST202", "42883") -> "This workflow requires an updated backend."
                    error is BackendError && error.status == 429 -> "Too many requests. Wait before trying again."
                    error is BackendError && !mutable.value.verified -> "Sign-in or verification failed. Check your credentials and code."
                    error is BackendError && error.status < 500 -> "The server rejected this request. Check the current record and permissions."
                    error is java.io.IOException -> "The server could not be reached. Check your connection and retry."
                    else -> "The request could not be completed."
                }
                mutable.update { it.copy(error = message) }
            } finally {
                mutable.update { it.copy(busy = false) }
            }
        }
    }

    private class UnconfirmedPayment(cause: Throwable) : Exception(cause)
}


