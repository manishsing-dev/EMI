package `in`.emiguard.admin

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class AdminStaffAccessTest {
    private val owner = "00000000-0000-4000-8000-000000000001"
    private val clerk = "00000000-0000-4000-8000-000000000002"
    private val newAccount = "00000000-0000-4000-8000-000000000003"
    private val staff = listOf(
        StaffMember(email = "owner@example.test", role = "owner", account = owner),
        StaffMember(email = "clerk@example.test", role = "clerk", account = clerk),
    )

    @Test fun explicitConfirmedStaffChangesOnly() {
        assertNull(staffAccessValidation(clerk, "cashier", staff, true))
        assertNull(staffAccessValidation(clerk, "remove", staff, true))
        assertNull(staffAccessValidation(newAccount, "clerk", staff, true))
        assertNotNull(staffAccessValidation(clerk, "cashier", staff, false))
        assertNotNull(staffAccessValidation(clerk, "clerk", staff, true))
        assertNotNull(staffAccessValidation(newAccount, "remove", staff, true))
    }

    @Test fun noOwnerOrUnsupportedRoleOrMalformedAccountChanges() {
        assertNotNull(staffAccessValidation(owner, "cashier", staff, true))
        assertNotNull(staffAccessValidation(owner, "remove", staff, true))
        assertNotNull(staffAccessValidation(clerk, "owner", staff, true))
        assertNotNull(staffAccessValidation("clerk@example.test", "cashier", staff, true))
        assertNotNull(staffAccessValidation(clerk, "cashier", null, true))
    }
}
