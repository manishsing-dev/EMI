import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connect, memberships } from "../../shared/lib/hosted";
import {
  canAccessLogicalRoute,
  getActiveOrganization,
  hashForLogicalRoute,
  parseLogicalRoute,
  resolveDefaultRoute,
} from "./routeResolver";
import type {
  AccessContext,
  CanonicalOrgRole,
  LogicalRoute,
  OrganizationSummary,
  PlatformRole,
} from "./types";

type AuthContextValue = {
  client: SupabaseClient | null;
  loading: boolean;
  error: string | null;
  authenticated: boolean;
  accessContext: AccessContext | null;
  currentRoute: LogicalRoute;
  agreementDeepLinkId: string | null;
  activeOrganization: OrganizationSummary | null;
  platformRole: PlatformRole | null;
  organizationRole: CanonicalOrgRole | null;
  permissions: string[];
  switchOrganization: (organizationId: string) => Promise<void>;
  navigate: (route: LogicalRoute) => void;
  refreshContext: (organizationId?: string | null) => Promise<AccessContext | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const LAST_ACTIVITY_KEY = "emiguard-staff-last-activity";
const RECOVERY_KEY = "emiguard-staff-recovery";

function normalizePlatformRole(raw: unknown, isAdmin: boolean): PlatformRole | null {
  if (raw === "platform_owner" || raw === "platform_admin") return raw;
  return isAdmin ? "platform_admin" : null;
}

function mapLegacyRoleToCanonical(role: string): CanonicalOrgRole {
  if (role === "owner") return "company_owner";
  if (role === "cashier") return "accountant";
  if (role === "clerk") return "asset_manager";
  return "viewer";
}

/**
 * Fallback context builder used only when an older Supabase backend returns PGRST202
 * (missing get_my_access_context RPC before migration deployment). Never escalates privileges.
 */
async function buildLegacyCompatContext(
  sb: SupabaseClient,
  selectedOrgId: string | null,
): Promise<AccessContext> {
  const { data: userRes, error: userErr } = await sb.auth.getUser();
  if (userErr || !userRes.user) {
    throw userErr || new Error("Session unavailable");
  }
  const user = userRes.user;
  const statusRes = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (statusRes.error) throw statusRes.error;
  const mfaVerified =
    statusRes.data.currentLevel === "aal2" && statusRes.data.nextLevel === "aal2";
  const factorsRes = mfaVerified ? null : await sb.auth.mfa.listFactors();
  const hasFactor = Boolean(factorsRes?.data?.totp?.length);

  if (!mfaVerified) {
    return {
      user_id: user.id,
      email: (user.email || "").toLowerCase(),
      email_verified: Boolean(user.email_confirmed_at),
      full_name: (user.email || "User").split("@")[0],
      account_status: "active",
      platform_role: null,
      is_platform_owner: false,
      is_super_admin: false,
      organization_id: null,
      organization_role: null,
      organizations: [],
      permissions: [],
      pending_application: null,
      requires_mfa: true,
      mfa_verified: false,
      has_mfa_factor: hasFactor,
      default_route: "/mfa",
    };
  }

  await sb.rpc("claim_owner");
  const [adminRes, memberList] = await Promise.all([
    sb.rpc("is_platform_admin"),
    memberships(sb),
  ]);
  const isSuper = !adminRes.error && adminRes.data === true;
  const organizations: OrganizationSummary[] = memberList.map((m) => ({
    organization_id: m.shop,
    organization_name: m.name,
    branches: m.branches,
    role: mapLegacyRoleToCanonical(m.role),
    legacy_role: m.role,
    status: "active",
  }));

  const selected =
    (selectedOrgId ? organizations.find((o) => o.organization_id === selectedOrgId) : null) ??
    (organizations.length === 1 ? organizations[0] : null);

  const partial: AccessContext = {
    user_id: user.id,
    email: (user.email || "").toLowerCase(),
    email_verified: Boolean(user.email_confirmed_at),
    full_name: (user.email || "User").split("@")[0],
    account_status: "active",
    platform_role: normalizePlatformRole(null, isSuper),
    is_platform_owner: false,
    is_super_admin: isSuper,
    organization_id: selected?.organization_id ?? null,
    organization_role: selected?.role ?? null,
    legacy_role: selected?.legacy_role ?? null,
    organizations,
    permissions: [],
    pending_application: null,
    requires_mfa: true,
    mfa_verified: true,
    has_mfa_factor: true,
    default_route: "/onboarding",
  };
  partial.default_route = resolveDefaultRoute(partial, true);
  return partial;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => connect());
  const [loading, setLoading] = useState(Boolean(client));
  const [error, setError] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [accessContext, setAccessContext] = useState<AccessContext | null>(null);
  const selectedOrgRef = useRef<string | null>(null);
  const requestSeq = useRef(0);

  const initialParsed = useMemo(
    () => parseLogicalRoute(typeof window !== "undefined" ? window.location.hash : ""),
    [],
  );
  const [requestedRoute, setRequestedRoute] = useState<LogicalRoute | null>(initialParsed.route);
  const [agreementDeepLinkId, setAgreementDeepLinkId] = useState<string | null>(
    initialParsed.agreementId,
  );

  const refreshContext = useCallback(
    async (organizationId?: string | null): Promise<AccessContext | null> => {
      if (!client) {
        setLoading(false);
        setAuthenticated(false);
        setAccessContext(null);
        return null;
      }
      const seq = ++requestSeq.current;
      if (organizationId !== undefined) {
        selectedOrgRef.current = organizationId;
      }
      setError(null);

      try {
        const { data: userRes, error: userErr } = await client.auth.getUser();
        if (seq !== requestSeq.current) return null;
        if (userErr || !userRes.user) {
          setAuthenticated(false);
          setAccessContext(null);
          selectedOrgRef.current = null;
          setLoading(false);
          return null;
        }

        const params = selectedOrgRef.current
          ? { p_organization_id: selectedOrgRef.current }
          : {};
        const ctxRes = await client.rpc("get_my_access_context", params);
        if (seq !== requestSeq.current) return null;

        let resolved: AccessContext;
        if (ctxRes.error) {
          if (ctxRes.error.code === "PGRST202") {
            resolved = await buildLegacyCompatContext(client, selectedOrgRef.current);
          } else {
            throw ctxRes.error;
          }
        } else if (!ctxRes.data || typeof ctxRes.data !== "object") {
          throw new Error("Missing access context response");
        } else {
          resolved = ctxRes.data as AccessContext;
        }

        if (seq !== requestSeq.current) return null;
        if (resolved.organization_id) {
          selectedOrgRef.current = resolved.organization_id;
        }
        setAuthenticated(true);
        setAccessContext(resolved);
        setLoading(false);
        return resolved;
      } catch (err) {
        if (seq !== requestSeq.current) return null;
        setAuthenticated(true);
        setAccessContext(null);
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Unable to verify account access context.",
        );
        setLoading(false);
        return null;
      }
    },
    [client],
  );

  useEffect(() => {
    const syncHash = () => {
      const parsed = parseLogicalRoute(window.location.hash);
      setRequestedRoute(parsed.route);
      setAgreementDeepLinkId(parsed.agreementId);
    };
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => {
    if (!client) {
      setLoading(false);
      return;
    }
    void refreshContext();
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        selectedOrgRef.current = null;
        setAuthenticated(false);
        setAccessContext(null);
        setError(null);
        setLoading(false);
        return;
      }
      if (
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "MFA_CHALLENGE_VERIFIED" ||
        event === "USER_UPDATED"
      ) {
        void refreshContext();
      }
    });
    const onFocus = () => {
      void refreshContext();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, [client, refreshContext]);

  const navigate = useCallback((route: LogicalRoute) => {
    const targetHash = hashForLogicalRoute(route);
    setRequestedRoute(route);
    if (typeof window !== "undefined" && window.location.hash !== targetHash) {
      window.history.replaceState(null, "", targetHash);
    }
  }, []);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      await refreshContext(organizationId);
    },
    [refreshContext],
  );

  const signOut = useCallback(async () => {
    selectedOrgRef.current = null;
    setAuthenticated(false);
    setAccessContext(null);
    setError(null);
    setRequestedRoute("/login");
    try {
      await client?.auth.signOut({ scope: "local" });
    } finally {
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("emiguard-staff");
        sessionStorage.removeItem(RECOVERY_KEY);
        localStorage.removeItem("emiguard-staff");
        localStorage.removeItem(LAST_ACTIVITY_KEY);
      }
    }
  }, [client]);

  const currentRoute = useMemo<LogicalRoute>(() => {
    if (requestedRoute === "/apply") return "/apply";
    const fallback = resolveDefaultRoute(accessContext, authenticated);
    if (!authenticated) return requestedRoute === "/login" ? "/login" : fallback;
    if (error && !accessContext) return "/error";
    if (!requestedRoute) return fallback;
    return canAccessLogicalRoute(requestedRoute, accessContext, authenticated)
      ? requestedRoute
      : fallback;
  }, [accessContext, authenticated, error, requestedRoute]);

  const activeOrganization = useMemo(
    () => getActiveOrganization(accessContext),
    [accessContext],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      client,
      loading,
      error,
      authenticated,
      accessContext,
      currentRoute,
      agreementDeepLinkId,
      activeOrganization,
      platformRole: accessContext?.platform_role ?? null,
      organizationRole: accessContext?.organization_role ?? null,
      permissions: accessContext?.permissions ?? [],
      switchOrganization,
      navigate,
      refreshContext,
      signOut,
    }),
    [
      client,
      loading,
      error,
      authenticated,
      accessContext,
      currentRoute,
      agreementDeepLinkId,
      activeOrganization,
      switchOrganization,
      navigate,
      refreshContext,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

export function usePermissions() {
  const { permissions, accessContext } = useAuth();
  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );
  return {
    permissions,
    hasPermission,
    isPlatformOwner: Boolean(accessContext?.is_platform_owner),
    isSuperAdmin: Boolean(accessContext?.is_super_admin),
  };
}

export function useOrganization() {
  const { accessContext, activeOrganization, organizationRole, switchOrganization } = useAuth();
  return {
    organization: activeOrganization,
    organizations: accessContext?.organizations ?? [],
    organizationRole,
    switchOrganization,
  };
}

export function ProtectedRoute({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { loading, authenticated, accessContext, error } = useAuth();
  if (loading) return <div className="loading">Verifying session…</div>;
  if (!authenticated || error || !accessContext || accessContext.account_status === "suspended" || !accessContext.mfa_verified) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

export function PlatformRoute({
  children,
  denied = (
    <section className="panel" role="alert">
      <h2>Access denied</h2>
      <p>Platform administration privileges are required to view this route.</p>
    </section>
  ),
}: {
  children: ReactNode;
  denied?: ReactNode;
}) {
  const { loading, accessContext } = useAuth();
  if (loading) return <div className="loading">Checking platform permissions…</div>;
  if (!accessContext || accessContext.account_status !== "active" || !accessContext.mfa_verified || !accessContext.is_super_admin) {
    return <>{denied}</>;
  }
  return <>{children}</>;
}

export function OrganizationRoute({
  route,
  children,
  denied = (
    <section className="panel" role="alert">
      <h2>Access denied</h2>
      <p>Your organization role does not permit this section.</p>
    </section>
  ),
}: {
  route: LogicalRoute;
  children: ReactNode;
  denied?: ReactNode;
}) {
  const { loading, authenticated, accessContext } = useAuth();
  if (loading) return <div className="loading">Checking organization access…</div>;
  if (!canAccessLogicalRoute(route, accessContext, authenticated)) {
    return <>{denied}</>;
  }
  return <>{children}</>;
}
