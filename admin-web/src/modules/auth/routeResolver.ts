import type {
  AccessContext,
  CanonicalOrgRole,
  LogicalRoute,
  NavItemSpec,
  OrganizationSummary,
} from "./types";

export const ROUTE_TO_HASH: Record<LogicalRoute, string> = {
  "/login": "#/login",
  "/mfa": "#/mfa",
  "/access-denied": "#/access-denied",
  "/error": "#/error",
  "/super-admin": "#/super-admin",
  "/select-organization": "#/select-organization",
  "/pending-approval": "#/pending-approval",
  "/onboarding": "#/onboarding",
  "/apply": "#/apply",
  "/dashboard": "#/dashboard",
  "/workspace": "#/workspace",
  "/workers": "#/workers",
  "/inventory": "#/inventory",
  "/sales": "#/sales",
  "/payments": "#/payments",
  "/disputes": "#/disputes",
  "/reports": "#/reports",
  "/settings": "#/settings",
  "/devices": "#/devices",
  "/compatibility": "#/compatibility",
  "/learning": "#/learning",
  "/cash": "#/cash",
  "/push": "#/push",
  "/payments-upi": "#/payments-upi",
  "/returns": "#/returns",
};

const HASH_ALIASES: Record<string, LogicalRoute> = {
  "/login": "/login",
  "/mfa": "/mfa",
  "/verify": "/mfa",
  "/access-denied": "/access-denied",
  "/error": "/error",
  "/super-admin": "/super-admin",
  "/platform-admin": "/super-admin",
  "/select-organization": "/select-organization",
  "/pending-approval": "/pending-approval",
  "/onboarding": "/onboarding",
  "/apply": "/apply",
  "/dashboard": "/dashboard",
  "/overview": "/dashboard",
  "/workspace": "/workspace",
  "/workers": "/workers",
  "/device-users": "/workers",
  "/inventory": "/inventory",
  "/sales": "/sales",
  "/payments": "/payments",
  "/disputes": "/disputes",
  "/reports": "/reports",
  "/settings": "/settings",
  "/devices": "/devices",
  "/compatibility": "/compatibility",
  "/learning": "/learning",
  "/cash": "/cash",
  "/push": "/push",
  "/payments-upi": "/payments-upi",
  "/returns": "/returns",
};

export const PAGE_INDEX_TO_ROUTE: Record<number, LogicalRoute> = {
  0: "/dashboard",
  1: "/workers",
  2: "/inventory",
  3: "/sales",
  4: "/payments",
  5: "/disputes",
  6: "/reports",
  7: "/settings",
  8: "/devices",
  10: "/compatibility",
  11: "/learning",
  12: "/cash",
  13: "/push",
  14: "/payments-upi",
  15: "/returns",
  17: "/super-admin",
};

export const ROUTE_TO_PAGE_INDEX: Partial<Record<LogicalRoute, number>> = {
  "/dashboard": 0,
  "/workspace": 3,
  "/workers": 1,
  "/inventory": 2,
  "/sales": 3,
  "/payments": 4,
  "/disputes": 5,
  "/reports": 6,
  "/settings": 7,
  "/devices": 8,
  "/compatibility": 10,
  "/learning": 11,
  "/cash": 12,
  "/push": 13,
  "/payments-upi": 14,
  "/returns": 15,
  "/super-admin": 17,
};

/**
 * Single authoritative navigation configuration shared by AppSidebar and OrganizationRoute.
 * UI visibility never replaces backend RLS/RPC authorization.
 */
export const NAV_ITEMS: readonly NavItemSpec[] = [
  { pageIndex: 0, route: "/dashboard", label: "Overview", group: "workspace" },
  {
    pageIndex: 3,
    route: "/sales",
    label: "Sales",
    group: "workspace",
    requiredOrgRoles: ["company_owner", "company_admin", "sales_employee", "asset_manager", "accountant", "viewer"],
  },
  {
    pageIndex: 1,
    route: "/workers",
    label: "Device Users",
    group: "workspace",
    requiredOrgRoles: ["company_owner", "company_admin", "sales_employee", "asset_manager", "accountant", "viewer"],
  },
  {
    pageIndex: 2,
    route: "/inventory",
    label: "Inventory",
    group: "workspace",
    requiredOrgRoles: ["company_owner", "company_admin", "asset_manager", "sales_employee", "viewer"],
  },
  {
    pageIndex: 8,
    route: "/devices",
    label: "All Devices",
    group: "workspace",
    requiredOrgRoles: ["company_owner", "company_admin", "asset_manager", "sales_employee", "viewer"],
  },
  {
    pageIndex: 4,
    route: "/payments",
    label: "Payments",
    group: "finance",
    requiredOrgRoles: ["company_owner", "company_admin", "accountant", "sales_employee", "viewer"],
  },
  {
    pageIndex: 12,
    route: "/cash",
    label: "Cash management",
    group: "finance",
    requiredOrgRoles: ["company_owner", "company_admin", "accountant"],
  },
  {
    pageIndex: 6,
    route: "/reports",
    label: "Reports",
    group: "finance",
    requiredOrgRoles: ["company_owner", "company_admin", "accountant", "viewer"],
  },
  {
    pageIndex: 7,
    route: "/settings",
    label: "Settings",
    group: "administration",
    requiredOrgRoles: ["company_owner", "company_admin", "asset_manager", "sales_employee", "accountant", "viewer"],
  },
  {
    pageIndex: 17,
    route: "/super-admin",
    label: "Super Admin",
    group: "administration",
    requiredPlatformRole: ["platform_owner", "platform_admin"],
  },
  {
    pageIndex: 5,
    route: "/disputes",
    label: "Disputes",
    group: "secondary",
    requiredOrgRoles: ["company_owner", "company_admin", "accountant", "viewer"],
  },
  { pageIndex: 10, route: "/compatibility", label: "Compatibility", group: "secondary" },
  { pageIndex: 11, route: "/learning", label: "Learning Center", group: "secondary" },
  {
    pageIndex: 13,
    route: "/push",
    label: "Push diagnostics",
    group: "secondary",
    requiredOrgRoles: ["company_owner", "company_admin", "asset_manager"],
  },
  {
    pageIndex: 14,
    route: "/payments-upi",
    label: "Payments & UPI",
    group: "secondary",
    requiredOrgRoles: ["company_owner", "company_admin"],
    requiredProductEntitlement: "safety_guard_enabled",
  },
  {
    pageIndex: 15,
    route: "/returns",
    label: "Returns & refunds",
    group: "secondary",
    requiredOrgRoles: ["company_owner", "company_admin", "sales_employee", "accountant"],
  },
  { pageIndex: 16, route: "/settings", label: "Design system", group: "secondary", devOnly: true },
];

export function parseLogicalRoute(hash: string): {
  route: LogicalRoute | null;
  agreementId: string | null;
} {
  const cleanHash = (hash || "").trim();
  if (!cleanHash || cleanHash === "#" || cleanHash === "#/") {
    return { route: null, agreementId: null };
  }
  const normalized = cleanHash.startsWith("#") ? cleanHash.slice(1) : cleanHash;
  const withLeadingSlash = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const pathOnly = withLeadingSlash.split("?")[0].replace(/\/+$/, "") || "/";

  if (pathOnly.startsWith("/agreement/")) {
    const id = decodeURIComponent(pathOnly.slice("/agreement/".length));
    return { route: "/sales", agreementId: id || null };
  }

  return {
    route: HASH_ALIASES[pathOnly.toLowerCase()] ?? null,
    agreementId: null,
  };
}

export function hashForLogicalRoute(route: LogicalRoute): string {
  return ROUTE_TO_HASH[route] ?? "#/dashboard";
}

export function getActiveOrganization(ctx: AccessContext | null): OrganizationSummary | null {
  if (!ctx || !ctx.organization_id) return null;
  return ctx.organizations.find((o) => o.organization_id === ctx.organization_id) ?? null;
}

export function hasOrganizationEntitlement(
  org: OrganizationSummary | null,
  entitlement?: keyof NonNullable<OrganizationSummary["product_entitlements"]>,
): boolean {
  if (!entitlement) return true;
  if (!org) return false;
  if (!org.product_entitlements) return entitlement !== "safety_guard_enabled" || org.management_mode === "corporate_mdm";
  return Boolean(org.product_entitlements[entitlement]);
}

export function resolveDefaultRoute(
  ctx: AccessContext | null,
  authenticated: boolean,
): LogicalRoute {
  if (!authenticated) return "/login";
  if (!ctx) return "/error";
  if (ctx.account_status === "suspended") return "/access-denied";
  if (!ctx.mfa_verified) return "/mfa";
  if (ctx.is_platform_owner || ctx.is_super_admin) return "/super-admin";
  if (ctx.organizations.length > 1 && !ctx.organization_id) return "/select-organization";
  if (ctx.organization_role === "company_owner" || ctx.organization_role === "company_admin") {
    return "/dashboard";
  }
  if (ctx.organization_id || ctx.organizations.length >= 1) return "/workspace";
  if (
    ctx.pending_application &&
    ["submitted", "under_review", "additional_information_required"].includes(
      ctx.pending_application.state,
    )
  ) {
    return "/pending-approval";
  }
  return "/onboarding";
}

export function isNavItemAllowed(
  item: NavItemSpec,
  ctx: AccessContext | null,
  opts?: {
    inventoryIntegrationEnabled?: boolean;
    hasCompliance?: boolean;
    hasPush?: boolean;
    hasShift?: boolean;
    isDev?: boolean;
  },
): boolean {
  if (item.devOnly && !opts?.isDev) return false;
  if (item.pageIndex === 2 && opts?.inventoryIntegrationEnabled === false) return false;
  if (item.pageIndex === 14 && opts?.hasCompliance === false) return false;
  if (item.pageIndex === 13 && opts?.hasPush === false) return false;
  if (item.pageIndex === 12 && opts?.hasShift === false) return false;

  if (!ctx || ctx.account_status !== "active" || !ctx.mfa_verified) return false;

  if (item.requiredPlatformRole?.length) {
    return Boolean(ctx.platform_role && item.requiredPlatformRole.includes(ctx.platform_role));
  }

  const org = getActiveOrganization(ctx);
  if (!org || org.status !== "active") return false;

  if (item.requiredOrgRoles?.length) {
    const role: CanonicalOrgRole | null = ctx.organization_role ?? org.role;
    if (!role || !item.requiredOrgRoles.includes(role)) return false;
  }

  if (item.requiredPermission && !ctx.permissions.includes(item.requiredPermission)) {
    return false;
  }

  if (!hasOrganizationEntitlement(org, item.requiredProductEntitlement)) {
    return false;
  }

  return true;
}

export function canAccessLogicalRoute(
  route: LogicalRoute,
  ctx: AccessContext | null,
  authenticated: boolean,
): boolean {
  if (route === "/login") return true;
  if (route === "/apply") return true;
  if (!authenticated) return false;
  if (route === "/error") return true;
  if (!ctx) return false;
  if (route === "/access-denied") return ctx.account_status === "suspended" || true;
  if (ctx.account_status === "suspended") return false;
  if (route === "/mfa") return !ctx.mfa_verified;
  if (!ctx.mfa_verified) return false;

  if (route === "/super-admin") {
    return Boolean(ctx.is_platform_owner || ctx.is_super_admin);
  }
  if (route === "/select-organization") {
    return ctx.organizations.length > 1;
  }
  if (route === "/pending-approval") {
    return Boolean(ctx.pending_application);
  }
  if (route === "/onboarding") {
    return true;
  }

  const org = getActiveOrganization(ctx);
  if (!org || org.status !== "active") return false;

  if (route === "/dashboard") {
    return ctx.organization_role === "company_owner" || ctx.organization_role === "company_admin";
  }

  const matchingNav = NAV_ITEMS.find((n) => n.route === route);
  if (matchingNav) {
    return isNavItemAllowed(matchingNav, ctx);
  }

  return true;
}
