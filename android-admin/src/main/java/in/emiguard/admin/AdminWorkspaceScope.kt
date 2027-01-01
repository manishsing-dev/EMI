package `in`.emiguard.admin

/** Company, branch and server-issued role jointly identify a workspace. */
internal data class AdminWorkspaceScope(val company: String, val branch: String?, val role: String)
internal val Shop.scope: AdminWorkspaceScope get() = AdminWorkspaceScope(id, branch, role)

internal fun Shop.scopeLabel(): String =
    if (branch == null) "Company · " + role.replace('_', ' ')
    else "Branch · $branch · " + role.replace('_', ' ')

internal data class AdminWorkspaceChoices(val choices: List<Shop>, val ambiguous: Int)

/** Never choose between conflicting server memberships for the same exact scope. */
internal fun adminWorkspaceChoices(shops: List<Shop>, query: String = ""): AdminWorkspaceChoices {
    val groups = shops.groupBy(Shop::scope)
    val unique = groups.values.mapNotNull { rows ->
        rows.distinct().singleOrNull()?.takeIf {
            it.id.isNotBlank() && it.role.isNotBlank() && it.branch?.isNotBlank() != false
        }
    }
    val words = query.trim().split(Regex("\\s+")).filter(String::isNotBlank)
    val ordered = unique.filter { shop ->
        val searchFields = listOf(shop.name, shop.branch.orEmpty(), shop.role.replace('_', ' '), shop.id)
        words.all { word -> searchFields.any { it.contains(word, ignoreCase = true) } }
    }.sortedWith(compareBy<Shop>({ it.name.lowercase() }, { it.id }, { it.branch != null },
        { it.branch.orEmpty().lowercase() }, { it.role }))
    return AdminWorkspaceChoices(ordered, groups.size - unique.size)
}

internal fun AdminState.withoutWorkspace(selected: Shop? = null, shops: List<Shop> = this.shops): AdminState =
    copy(selected = selected, workspace = null, updated = null, shops = shops, receipt = null,
        quote = null, created = null, staff = null, checkIn = null, events = null, release = null, invite = null,
        notice = null, corporateOverview = null, corporatePage = null, corporateHistory = null)

internal fun AdminState.authorizedWorkspace(): Workspace? =
    selected?.takeIf { verified }?.let { current -> workspace?.takeIf { it.shop.scope == current.scope && it.shop.managementMode == current.managementMode } }

/** An authoritative denial invalidates the snapshot; transport failures are not proof of revocation. */
internal fun isWorkspaceAccessDenied(error: BackendError): Boolean =
    error.status == 401 || error.status == 403 || error.code == "42501" || error.code == "mfa_required"
