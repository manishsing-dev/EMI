package `in`.emiguard.admin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.util.Locale

private val staffAccountPattern = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
private val allowedStaffChanges = setOf("cashier", "clerk", "remove")

internal fun staffAccessValidation(
    account: String,
    role: String,
    staff: List<StaffMember>?,
    confirmed: Boolean,
): String? {
    val id = account.trim()
    if (staff == null) return "Load the current staff list before changing access."
    if (!id.matches(staffAccountPattern)) return "Enter the full verified account UUID."
    if (role !in allowedStaffChanges) return "Select a supported staff role."
    val matching = staff.filter { it.account.equals(id, ignoreCase = true) }
    if (matching.size > 1) return "This account is ambiguous. Refresh the staff list."
    val member = matching.singleOrNull()
    if (member?.role?.equals("owner", ignoreCase = true) == true) return "Owner access cannot be changed here."
    if (member != null && member.role !in setOf("cashier", "clerk")) return "This member's role cannot be edited here."
    if (role == "remove" && member == null) return "Select an assigned staff member to remove access."
    if (member?.role == role) return "Select a different role to change access."
    if (!confirmed) return "Confirm the verified account and intended access change."
    return null
}

private data class StaffRoleOption(val wire: String, val label: String, val description: String)
private val staffRoleOptions = listOf(
    StaffRoleOption("cashier", "Cashier", "Handles collections and permitted agreement operations."),
    StaffRoleOption("clerk", "Inventory clerk", "Handles permitted stock and inventory operations."),
    StaffRoleOption("remove", "Remove access", "Revokes this member's shop access. Does not delete their account."),
)

@Composable
internal fun AdminStaffAccessPanel(
    staff: List<StaffMember>?,
    busy: Boolean,
    error: String?,
    onLoad: () -> Unit,
    onUpdate: (String, String) -> Unit,
) {
    val tokens = adminTokens()
    // Account identifiers and confirmations remain in memory only.
    var account by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("cashier") }
    var confirmed by remember { mutableStateOf(false) }
    val member = staff?.singleOrNull { it.account.equals(account.trim(), ignoreCase = true) }
    val validation = staffAccessValidation(account, role, staff, confirmed)
    LaunchedEffect(Unit) { if (staff == null && !busy) onLoad() }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(AdminRadius.lg),
            color = tokens.subtleSurface,
            border = BorderStroke(1.dp, tokens.border),
        ) {
            Column(Modifier.padding(AdminSpacing.lg), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                Text("Staff access", style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                Text(
                    "Manage existing verified staff accounts. Owner access and account creation are not available here.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (staff != null) Text(
                    "${staff.size} assigned member${if (staff.size == 1) "" else "s"}",
                    style = MaterialTheme.typography.labelLarge,
                )
                OutlinedButton(
                    onClick = { confirmed = false; onLoad() },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    AdminIcon(AdminIconKind.REFRESH, MaterialTheme.colorScheme.primary, 16.dp)
                    Spacer(Modifier.width(AdminSpacing.sm))
                    Text("Refresh staff")
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        }

        if (!error.isNullOrBlank()) {
            Surface(
                Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AdminRadius.md),
                color = tokens.dangerSoft,
            ) {
                Text(error, modifier = Modifier.padding(AdminSpacing.md), color = tokens.danger, style = MaterialTheme.typography.bodyMedium)
            }
        }

        when {
            staff == null -> Text(
                if (busy) "Loading staff…" else "Staff list unavailable. Refresh before updating access.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            staff.isEmpty() -> Text(
                "No assigned members returned.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            else -> Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AdminRadius.lg),
                border = BorderStroke(1.dp, tokens.border),
                color = MaterialTheme.colorScheme.surface,
            ) {
                Column(Modifier.padding(AdminSpacing.md), verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm)) {
                    Text("Assigned accounts", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                    staff.forEachIndexed { index, item ->
                        if (index > 0) HorizontalDivider(color = tokens.border)
                        val editable = item.role in setOf("cashier", "clerk") && item.account.matches(staffAccountPattern)
                        val isSelected = account.equals(item.account, ignoreCase = true)
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = AdminSpacing.xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                                Text(item.email.ifBlank { "Email unavailable" }, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    when (item.role) {
                                        "owner" -> "Owner · protected"
                                        "cashier" -> "Cashier"
                                        "clerk" -> "Inventory clerk"
                                        else -> item.role
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (editable) {
                                OutlinedButton(
                                    enabled = !busy,
                                    onClick = { account = item.account; role = item.role; confirmed = false },
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) { Text(if (isSelected) "Selected" else "Manage") }
                            }
                        }
                    }
                }
            }
        }

        if (staff != null) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AdminRadius.lg),
                border = BorderStroke(1.dp, tokens.border),
                color = MaterialTheme.colorScheme.surface,
            ) {
                Column(Modifier.padding(AdminSpacing.lg), verticalArrangement = Arrangement.spacedBy(AdminSpacing.md)) {
                    Text("Update access", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                    Text(
                        "Use Manage above or enter the exact account UUID of a staff member whose account has already been verified. Confirm the email or account ID with that person before making a change.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = account,
                        onValueChange = { account = it; confirmed = false },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Verified account UUID") },
                        supportingText = {
                            if (member != null) Text("Selected: ${member.email.ifBlank { "Email unavailable" }}")
                            else Text("The server checks the account before updating access.")
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                        isError = account.isNotBlank() && (!account.trim().matches(staffAccountPattern) || member?.role == "owner"),
                    )
                    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                        staffRoleOptions.forEach { option ->
                            val enabled = !busy && (option.wire != "remove" || member?.role in setOf("cashier", "clerk"))
                            Row(
                                modifier = Modifier.fillMaxWidth()
                                    .selectable(
                                        selected = role == option.wire, enabled = enabled,
                                        role = Role.RadioButton,
                                        onClick = { role = option.wire; confirmed = false },
                                    )
                                    .heightIn(min = 48.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                            ) {
                                RadioButton(selected = role == option.wire, onClick = null, enabled = enabled)
                                Column(Modifier.weight(1f).padding(vertical = AdminSpacing.xs)) {
                                    Text(option.label, style = MaterialTheme.typography.bodyMedium)
                                    Text(option.description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(AdminSpacing.xs)) {
                        Checkbox(checked = confirmed, onCheckedChange = { confirmed = it }, enabled = !busy)
                        Text(
                            if (role == "remove") "I verified this account and explicitly authorize revoking its shop access."
                            else "I verified this account and explicitly authorize granting the selected access role.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f).padding(top = AdminSpacing.md),
                        )
                    }
                    if (account.isNotBlank() && validation != null) {
                        Text(validation, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                    Button(
                        onClick = {
                            if (staffAccessValidation(account, role, staff, confirmed) == null) {
                                confirmed = false
                                onUpdate(account.trim().lowercase(Locale.ROOT), role)
                            }
                        },
                        enabled = !busy && validation == null,
                        colors = if (role == "remove") ButtonDefaults.buttonColors(containerColor = tokens.danger, contentColor = tokens.onDanger)
                        else ButtonDefaults.buttonColors(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Text(if (busy) "Working…" else if (role == "remove") "Revoke staff access" else "Update staff access")
                    }
                }
            }
        }
    }
}
