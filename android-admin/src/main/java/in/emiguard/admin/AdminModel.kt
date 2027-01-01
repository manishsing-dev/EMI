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
    val notice: String? = null,
    val receipt: String? = null,
    val quote: List<Instalment>? = null,
    val created: String? = null,
    val staff: List<StaffMember>? = null,
    val checkIn: Pair<String, CheckIn>? = null,
    val events: Pair<String, List<DeviceEvent>>? = null,
    val release: Pair<String, ReleaseState>? = null,
    val invite: AdminInvite? = null,
    val corporateOverview: AdminCorporateEvidence? = null,
    val corporatePage: CorporateReadEvidence? = null,
    val corporateHistory: CorporateReadEvidence? = null,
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
    private var quotedSale: Sale? = null
    private var inviteEpoch = 0L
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
        quotedSale = null
        clearInvite()
        mutable.update { it.withoutWorkspace(shops = emptyList()) }
        val shops = withActive { current -> withContext(Dispatchers.IO) { api.shops(current) } }
        mutable.update { it.copy(shops = shops) }
    }

    fun select(shop: Shop) = run {
        check(adminWorkspaceChoices(state.value.shops).choices.any { it == shop })
        quotedSale = null
        clearInvite()
        mutable.update { it.withoutWorkspace(selected = shop) }
        refreshWorkspace(shop, 0)
    }

    fun refresh(page: Int? = null) = run {
        val current = state.value
        refreshWorkspace(checkNotNull(current.selected), page ?: current.authorizedWorkspace()?.page ?: 0)
    }

    private suspend fun refreshWorkspace(shop: Shop, page: Int) {
        mutable.update { it.copy(corporateOverview = null, corporatePage = null, corporateHistory = null) }
        val workspace = try {
            withActive { current -> withContext(Dispatchers.IO) { api.workspace(current, shop, page) } }
        } catch (error: BackendError) {
            // A denied workspace refresh must not leave the prior company snapshot on screen.
            if (isWorkspaceAccessDenied(error) && state.value.selected?.scope == shop.scope) {
                quotedSale = null
                clearInvite()
                mutable.update { current ->
                    if (current.selected?.scope == shop.scope) current.withoutWorkspace(shops = emptyList()) else current
                }
            }
            throw error
        }
        check(workspace.shop.scope == shop.scope)
        mutable.update { current ->
            if (current.selected?.scope == shop.scope) current.copy(workspace = workspace, updated = Instant.now()) else current
        }
    }

    fun loadCorporateOverview() = run {
        val shop = checkNotNull(state.value.authorizedWorkspace()?.shop)
        check(shop.canReviewCorporateOverview())
        mutable.update { it.copy(corporateOverview = null, corporatePage = null, corporateHistory = null) }
        val overview = withActive { session -> withContext(Dispatchers.IO) { api.corporateOverview(session, shop) } }
        mutable.update { current ->
            if (current.selected == shop && current.authorizedWorkspace() != null && overview.scope == shop.scope)
                current.copy(corporateOverview = AdminCorporateEvidence(overview, Instant.now())) else current
        }
    }

    fun refreshCorporateWorkspace() = refresh()

    fun loadCorporatePage(request: CorporateReadRequest) = run {
        val shop = checkNotNull(state.value.authorizedWorkspace()?.shop)
        check(shop.canReviewCorporateOverview() && request.scope == shop.scope)
        if (request.section == CorporateReadSection.HISTORY) {
            check(state.value.canReadCorporateHistory(request))
            mutable.update { it.copy(corporateHistory = null) }
            val result = withActive { session -> withContext(Dispatchers.IO) { api.corporateRead(session, shop, request) } }
            mutable.update { current ->
                if (current.selected == shop && current.canReadCorporateHistory(request))
                    current.copy(corporateHistory = CorporateReadEvidence(request, result, Instant.now())) else current
            }
            return@run
        }
        mutable.update { it.copy(corporatePage = null, corporateHistory = null) }
        val result = try {
            withActive { session -> withContext(Dispatchers.IO) { api.corporateRead(session, shop, request) } }
        } catch (error: BackendError) {
            if (isWorkspaceAccessDenied(error)) mutable.update { current ->
                if (current.selected?.scope == shop.scope) current.copy(corporatePage = null, corporateOverview = null, corporateHistory = null) else current
            }
            throw error
        }
        mutable.update { current ->
            if (current.selected == shop && current.authorizedWorkspace()?.shop == shop)
                current.copy(corporatePage = CorporateReadEvidence(request, result, Instant.now())) else current
        }
    }

    fun cash(agreement: Agreement, amount: Long, reference: String) = payment(agreement, amount, "cash", reference)

    fun payment(agreement: Agreement, amount: Long, mode: String, reference: String) = run {
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        val target = workspace.agreements.singleOrNull { it.id == agreement.id }
        check(workspace.collect && target != null && !target.onHold && !target.closed &&
            amount > 0 && amount <= target.balance && reference.trim().length >= 3)
        check(mode in setOf("cash", "upi", "bank_transfer") && (workspace.shop.branch == null || mode == "cash"))
        mutable.update { it.copy(receipt = null) }
        val receipt = try {
            withActive { current -> withContext(Dispatchers.IO) { api.payment(current, workspace.shop, checkNotNull(target), amount, mode, reference) } }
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

    fun retailPayment(sale: RetailSale, amount: Long, mode: String, reference: String) = run {
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        val target = checkNotNull(workspace.retailSales.singleOrNull { it.id == sale.id })
        check(canPostRetailPayment(workspace.shop, target, amount, mode, reference))
        recordRetailPayment(workspace, target, amount, mode, reference)
    }

    fun reverseRetailPayment(sale: RetailSale, receipt: RetailReceipt, reference: String, reason: String) = run {
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        val target = checkNotNull(workspace.retailSales.singleOrNull { it.id == sale.id })
        check(canReverseRetailPayment(workspace.shop, target, receipt, workspace.retailReceipts))
        check(reference.trim().length in 3..100 && reason.trim().length in 3..500)
        recordRetailPayment(workspace, target, -receipt.amount, receipt.method, reference, receipt, reason.trim())
    }

    private suspend fun recordRetailPayment(workspace: Workspace, sale: RetailSale, amount: Long, mode: String,
        reference: String, reversal: RetailReceipt? = null, reason: String? = null) {
        mutable.update { it.copy(receipt = null) }
        val id = try {
            withActive { current -> withContext(Dispatchers.IO) {
                api.retailPayment(current, workspace.shop, sale, amount, mode, reference, reversal, reason)
            } }
        } catch (error: java.io.IOException) {
            if (error is BackendError && error.status < 500) throw error
            throw UnconfirmedPayment(error)
        } catch (error: org.json.JSONException) {
            throw UnconfirmedPayment(error)
        } catch (error: IllegalArgumentException) {
            throw UnconfirmedPayment(error)
        }
        mutable.update { it.copy(receipt = id) }
        refreshWorkspace(workspace.shop, workspace.page)
    }

    fun clearReceipt() { mutable.update { it.copy(receipt = null) } }

    fun quote(sale: Sale) = run {
        quotedSale = null
        mutable.update { it.copy(quote = null) }
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner" && shop.inventoryEnabled)
        val rows = withActive { current ->
            withContext(Dispatchers.IO) {
                api.validateSaleIdentity(current, shop, sale)
                api.quote(current, sale.terms)
            }
        }
        check(rows.isNotEmpty())
        quotedSale = sale
        mutable.update { it.copy(quote = rows) }
    }

    fun clearQuote() {
        quotedSale = null
        mutable.update { it.copy(quote = null, created = null) }
    }

    fun createSale(sale: Sale) = run {
        val shop = checkNotNull(state.value.selected)
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        check(shop.branch == null && shop.role == "owner" && shop.inventoryEnabled && state.value.quote?.isNotEmpty() == true)
        check(quotedSale == sale)
        check(workspace.devices.any { it.id == sale.device.id && !it.sold && !it.archived })
        check(sale.customer == null || workspace.customers.any { it.id == sale.customer.id && !it.archived })
        val created = try {
            withActive { current ->
                val fresh = withContext(Dispatchers.IO) { api.shops(current) }.singleOrNull { it.id == shop.id && it.branch == null }
                if (fresh == null || !fresh.inventoryEnabled || fresh.role != "owner") throw BackendError(403, "42501")
                withContext(Dispatchers.IO) {
                    api.validateSaleIdentity(current, shop, sale)
                    api.createSale(current, shop, sale)
                }
            }
        } catch (error: java.io.IOException) {
            if (error is BackendError && error.status < 500) throw error
            throw UnconfirmedSale(error)
        } catch (error: org.json.JSONException) {
            throw UnconfirmedSale(error)
        }
        quotedSale = null
        mutable.update { it.copy(created = created, quote = null) }
        refreshWorkspace(shop, 0)
    }

    fun registerInventory(item: InventoryRegistration) = run {
        val shop = checkNotNull(state.value.selected)
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        check(shop.branch == null && shop.role in setOf("owner", "clerk") && shop.inventoryEnabled && workspace.canSeeInventory)
        check(item.branch in shop.branches)
        withActive { current -> withContext(Dispatchers.IO) { api.registerInventory(current, shop, item) } }
        mutable.update { it.copy(notice = "Inventory device registered.") }
        refreshWorkspace(shop, 0)
    }

    fun createCustomer(name: String, phone: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        val normalized = customerPhone(phone) ?: throw BackendError(400, "22023")
        check(name.trim().length >= 2)
        withActive { current -> withContext(Dispatchers.IO) { api.createCustomer(current, shop, name.trim(), normalized) } }
        mutable.update { it.copy(notice = "Customer created.") }
        refreshWorkspace(shop, 0)
    }

    fun archive(customer: Customer, reason: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        check(reason.trim().length >= 3 && state.value.authorizedWorkspace()?.customers?.any { it.id == customer.id && it.archived == customer.archived } == true)
        withActive { current -> withContext(Dispatchers.IO) { api.archive(current, shop, customer, reason.trim()) } }
        mutable.update { it.copy(notice = if (customer.archived) "Customer restored." else "Customer archived.") }
        refreshWorkspace(shop, 0)
    }

    fun staff() = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        val rows = withActive { current -> withContext(Dispatchers.IO) { api.staff(current, shop) } }
        mutable.update { it.copy(staff = rows) }
    }

    fun updateStaff(account: String, role: String) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role == "owner")
        check(role in setOf("cashier", "clerk", "remove") && runCatching { java.util.UUID.fromString(account) }.isSuccess)
        check(state.value.staff?.none { it.account == account && it.role == "owner" } != false)
        withActive { current -> withContext(Dispatchers.IO) { api.setStaff(current, shop, account, role) } }
        mutable.update { it.copy(notice = "Staff access updated.") }
        val staff = withActive { current -> withContext(Dispatchers.IO) { api.staff(current, shop) } }
        mutable.update { it.copy(staff = staff) }
    }

    fun openDispute(agreement: Agreement, reason: String) = run {
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        val shop = workspace.shop
        val target = workspace.agreements.singleOrNull { it.id == agreement.id }
        check(shop.branch == null && shop.role == "owner" && target != null && reason.trim().length in 1..2000)
        withActive { current -> withContext(Dispatchers.IO) { api.openDispute(current, shop, checkNotNull(target), reason) } }
        mutable.update { it.copy(notice = "Dispute opened.") }
        refreshWorkspace(shop, workspace.page)
    }

    fun resolveDispute(dispute: AdminDispute, resolution: String) = run {
        val workspace = checkNotNull(state.value.authorizedWorkspace())
        val shop = workspace.shop
        val target = workspace.disputes.singleOrNull { it.id == dispute.id && it.resolution.isBlank() }
        check(shop.branch == null && shop.role == "owner" && target != null && resolution.trim().length in 1..2000)
        withActive { current -> withContext(Dispatchers.IO) { api.resolveDispute(current, shop, checkNotNull(target), resolution) } }
        mutable.update { it.copy(notice = "Dispute resolved.") }
        refreshWorkspace(shop, workspace.page)
    }

    fun events(agreement: Agreement) = run {
        val shop = checkNotNull(state.value.selected)
        check(shop.branch == null && shop.role in setOf("owner", "cashier"))
        check(state.value.authorizedWorkspace()?.agreements?.any { it.id == agreement.id } == true)
        mutable.update { it.copy(checkIn = null, events = null, release = null) }
        val rows = withActive { current -> withContext(Dispatchers.IO) { api.deviceEvents(current, shop, agreement) } }
        mutable.update { if (it.selected == shop) it.copy(events = agreement.id to rows) else it }
        val heartbeat = withActive { current -> withContext(Dispatchers.IO) { api.checkIn(current, shop, agreement) } }
        mutable.update { if (it.selected == shop) it.copy(checkIn = agreement.id to heartbeat) else it }
        // Read-only eligibility/status query; null reason is explicitly the backend's status path.
        val release = withActive { current -> withContext(Dispatchers.IO) { api.release(current, shop, agreement, null) } }
        mutable.update { if (it.selected == shop) it.copy(release = agreement.id to release) else it }
    }
    fun release(agreement: Agreement, reason: String? = null) = run {
        val shop = checkNotNull(state.value.selected)
        val eligibility = state.value.release
        check(shop.branch == null && shop.role == "owner" && !reason.isNullOrBlank() &&
            agreement.balance == 0L && !agreement.onHold && !agreement.closed &&
            eligibility?.first == agreement.id && eligibility?.second?.eligible == true)
        mutable.update { it.copy(release = null) }
        val status = withActive { current -> withContext(Dispatchers.IO) { api.release(current, shop, agreement, reason) } }
        mutable.update { it.copy(release = agreement.id to status) }
    }

    fun clearInvite() {
        inviteEpoch++
        mutable.update { it.copy(invite = null) }
    }

    fun issueInvite(agreement: Agreement, kind: AdminInviteKind) = run {
        val shop = checkNotNull(state.value.selected)
        val current = state.value.authorizedWorkspace()?.agreements?.singleOrNull { it.id == agreement.id }
        check(shop.branch == null && shop.role == "owner" && current != null && !current.closed)
        check(kind != AdminInviteKind.DEVICE || current.release != "confirmed")
        clearInvite()
        val epoch = inviteEpoch
        val issued = try {
            withActive { token -> withContext(Dispatchers.IO) { api.issueInvite(token, shop, checkNotNull(current), kind) } }
        } catch (error: java.io.IOException) {
            if (error is BackendError && error.status < 500) throw error
            throw UnconfirmedInvite(error)
        } catch (error: org.json.JSONException) {
            throw UnconfirmedInvite(error)
        }
        if (inviteEpoch == epoch && state.value.selected == shop) {
            mutable.update { it.copy(invite = issued) }
        }
        refreshWorkspace(shop, state.value.authorizedWorkspace()?.page ?: 0)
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
        quotedSale = null
        inviteEpoch++
        mutable.value = AdminState(api.configured, busy = true)
        withContext(Dispatchers.IO) { sessionManager.clear() }
    }

    private fun run(action: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.update { it.copy(busy = true, error = null, notice = null) }
        viewModelScope.launch {
            try {
                action()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                val message = when {
                    error is UnconfirmedPayment -> "Payment outcome is unknown. Check the ledger and retry only with the same amount and reference."
                    error is UnconfirmedSale -> "Sale outcome is unknown. Return to the workspace and refresh before attempting another sale."
                    error is UnconfirmedInvite -> "Invitation response could not be confirmed. No QR is displayed; check status before requesting a new invitation."
                    error is IllegalStateException || error is IllegalArgumentException -> "Review the selected records, permissions and entered values before continuing."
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
                    error is java.net.UnknownHostException -> "Cannot resolve the configured server. Check your internet connection or server configuration."
                    error is java.net.SocketTimeoutException -> "The server did not respond in time. Retry after checking connectivity."
                    error is javax.net.ssl.SSLException -> "The secure connection could not be verified. Check your device date and time; contact support if it persists."
                    error is java.io.IOException -> "Synchronization failed — the server could not be reached. Check your connection and retry."
                    else -> "Synchronization failed. The request could not be completed."
                }
                mutable.update { it.copy(error = message) }
            } finally {
                mutable.update { it.copy(busy = false) }
            }
        }
    }

    private class UnconfirmedPayment(cause: Throwable) : Exception(cause)
    private class UnconfirmedSale(cause: Throwable) : Exception(cause)
    private class UnconfirmedInvite(cause: Throwable) : Exception(cause)
}


