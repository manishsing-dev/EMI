export type PlatformRole = "platform_owner" | "platform_admin";

export type CanonicalOrgRole =
  | "company_owner"
  | "company_admin"
  | "asset_manager"
  | "sales_employee"
  | "accountant"
  | "viewer";

export type AccountStatus = "active" | "suspended";

export type ProductEntitlements = {
  salesteam_enabled: boolean;
  safety_guard_enabled: boolean;
  family_guard_deferred: boolean;
};

export type OrganizationSummary = {
  organization_id: string;
  organization_name: string;
  branches: string[];
  management_mode?: string;
  role: CanonicalOrgRole;
  corp_role?: string | null;
  legacy_role: "owner" | "cashier" | "clerk";
  status: "active" | "suspended" | "pending";
  product_entitlements?: ProductEntitlements;
};

export type PendingApplicationSummary = {
  id: string;
  display_name: string;
  legal_name: string;
  state: "submitted" | "under_review" | "additional_information_required" | "approved" | "rejected";
  submitted_at: string;
  company_id: string | null;
};

export type AccessContext = {
  user_id: string;
  email: string;
  email_verified?: boolean;
  full_name: string;
  phone?: string | null;
  avatar_url?: string | null;
  account_status: AccountStatus;
  suspension_reason?: string | null;
  platform_role: PlatformRole | null;
  is_platform_owner: boolean;
  is_super_admin: boolean;
  organization_id: string | null;
  organization_role: CanonicalOrgRole | null;
  legacy_role?: "owner" | "cashier" | "clerk" | null;
  organizations: OrganizationSummary[];
  permissions: string[];
  pending_application: PendingApplicationSummary | null;
  is_guarantor?: boolean;
  requires_mfa: boolean;
  mfa_verified: boolean;
  has_mfa_factor?: boolean;
  default_route: LogicalRoute;
};

export type LogicalRoute =
  | "/login"
  | "/mfa"
  | "/access-denied"
  | "/error"
  | "/super-admin"
  | "/select-organization"
  | "/pending-approval"
  | "/onboarding"
  | "/apply"
  | "/dashboard"
  | "/workspace"
  | "/workers"
  | "/inventory"
  | "/sales"
  | "/payments"
  | "/disputes"
  | "/reports"
  | "/settings"
  | "/devices"
  | "/compatibility"
  | "/learning"
  | "/cash"
  | "/push"
  | "/payments-upi"
  | "/returns";

export type NavItemSpec = {
  pageIndex: number;
  route: LogicalRoute;
  label: string;
  group: "workspace" | "finance" | "administration" | "secondary";
  requiredPermission?: string;
  requiredPlatformRole?: PlatformRole[];
  requiredOrgRoles?: CanonicalOrgRole[];
  requiredProductEntitlement?: keyof ProductEntitlements;
  devOnly?: boolean;
};
