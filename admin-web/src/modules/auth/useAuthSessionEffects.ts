import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BranchChoice } from "../branches/pages/branches";
import { hosted, type Membership } from "../../shared/lib/hosted";
import type { derive, GuarantorDashboardShop, Workspace } from "../../shared/types/model";
import type { AccessContext, LogicalRoute } from "./types";

type DashboardProps = {
  workspace: Workspace;
  initial: ReturnType<typeof derive>;
};

const RECOVERY_KEY = "emiguard-staff-recovery";
const LAST_ACTIVITY_KEY = "emiguard-staff-last-activity";
const SESSION_IDLE_MS = 60 * 60 * 60 * 1000;

export function useAuthSessionEffects({
  client,
  authenticated,
  accessContext,
  currentRoute,
  refreshContext,
  navigate,
  onSignOut,
  setError,
  setNotice,
  onResetFactor,
  onRequireVerify,
  onRequireEnroll,
  onRequirePassword,
}: {
  client: SupabaseClient | null;
  authenticated: boolean;
  accessContext: AccessContext | null;
  currentRoute: LogicalRoute;
  refreshContext: () => Promise<AccessContext | null>;
  navigate: (route: LogicalRoute) => void;
  onSignOut: () => void;
  setError: (msg: string) => void;
  setNotice: (msg: string) => void;
  onResetFactor: () => void;
  onRequireVerify: (factorId: string) => void;
  onRequireEnroll: () => void;
  onRequirePassword: () => void;
}) {
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [branches, setBranches] = useState<BranchChoice[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<BranchChoice>();
  const [guarantorShops, setGuarantorShops] = useState<GuarantorDashboardShop[]>([]);
  const [workspaceView, setWorkspaceView] = useState<DashboardProps>();
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const pkceDone = useRef(false);
  const loadSeq = useRef(0);
  const authApi = client?.auth;

  useEffect(() => {
    if (!authApi || pkceDone.current) return;
    pkceDone.current = true;

    async function handleInitialUrl() {
      const url = new URL(window.location.href);
      const code = url.searchParams.get("code");
      if (url.searchParams.has("recovery") || code || url.searchParams.has("error")) {
        window.history.replaceState(null, "", url.pathname + window.location.hash);
        if (!code) {
          setError("This email link is invalid or expired. Request a new link.");
          return;
        }
        const res = await authApi!.exchangeCodeForSession(code);
        if (res.error) {
          setError(
            "If your email is verified, sign in below. For password recovery, request a new link in this browser.",
          );
          return;
        }
        if (url.searchParams.has("recovery") && res.data.session) {
          sessionStorage.setItem(RECOVERY_KEY, res.data.session.user.id);
          setRecoveryMode(true);
        }
        await refreshContext();
      } else {
        const res = await authApi!.getSession();
        if (res.data.session && sessionStorage.getItem(RECOVERY_KEY) === res.data.session.user.id) {
          setRecoveryMode(true);
        }
      }
    }

    const storedLast = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
    let last = storedLast > 0 ? storedLast : Date.now();
    if (storedLast > 0 && Date.now() - storedLast >= SESSION_IDLE_MS) {
      localStorage.removeItem("emiguard-staff");
      localStorage.removeItem(LAST_ACTIVITY_KEY);
      last = Date.now();
    } else if (!storedLast) {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(last));
    }

    void handleInitialUrl();

    const touch = () => {
      last = Date.now();
      localStorage.setItem(LAST_ACTIVITY_KEY, String(last));
    };
    const expire = () => {
      const currentLast = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || last);
      if (authenticated && Date.now() - currentLast >= SESSION_IDLE_MS) {
        onSignOut();
        setNotice("Session expired after 60 hours of inactivity. Sign in again.");
      }
    };
    const timer = setInterval(expire, 15000);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    document.addEventListener("visibilitychange", expire);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [authApi, authenticated, onSignOut, refreshContext, setError, setNotice]);

  useEffect(() => {
    if (!authApi || !authenticated || !accessContext || accessContext.account_status !== "active") {
      return;
    }
    if (!accessContext.mfa_verified) {
      let active = true;
      void authApi.mfa.listFactors().then(({ data, error: mfaErr }) => {
        if (!active || mfaErr) return;
        const existing = data.totp[0];
        if (existing) onRequireVerify(existing.id);
        else {
          onResetFactor();
          onRequireEnroll();
        }
      });
      return () => {
        active = false;
      };
    }
    if (recoveryMode) onRequirePassword();
  }, [
    accessContext,
    authenticated,
    authApi,
    onRequireEnroll,
    onRequirePassword,
    onRequireVerify,
    onResetFactor,
    recoveryMode,
  ]);

  useEffect(() => {
    if (!client || !authenticated || !accessContext?.mfa_verified || accessContext.account_status !== "active") {
      setWorkspaceView(undefined);
      setBranches([]);
      setSelectedBranch(undefined);
      setGuarantorShops([]);
      return;
    }
    const seq = ++loadSeq.current;
    let active = true;

    async function syncWorkspaceState() {
      const ctx = accessContext!;
      if (currentRoute === "/super-admin") {
        setWorkspaceView(undefined);
        return;
      }
      const branchRes = await client!.rpc("my_branches");
      if (!active || seq !== loadSeq.current) return;
      const assigned: BranchChoice[] =
        !branchRes.error && Array.isArray(branchRes.data) ? branchRes.data : [];
      setBranches(assigned);
      if (assigned.length === 1 && ctx.organizations.length === 0) {
        setSelectedBranch(assigned[0]);
        setWorkspaceView(undefined);
        return;
      }
      const activeOrg =
        ctx.organizations.find((o) => o.organization_id === ctx.organization_id) ??
        (ctx.organizations.length === 1 ? ctx.organizations[0] : null);
      if (activeOrg && currentRoute !== "/select-organization" && currentRoute !== "/pending-approval") {
        if (workspaceView?.workspace.shop === activeOrg.organization_id) return;
        setLoadingWorkspace(true);
        const m: Membership = {
          shop: activeOrg.organization_id,
          role: activeOrg.legacy_role,
          name: activeOrg.organization_name,
          branches: activeOrg.branches,
        };
        const ws = hosted(
          client!,
          m,
          ctx.email,
          onSignOut,
          ctx.organizations.length > 1
            ? () => {
                setWorkspaceView(undefined);
                navigate("/select-organization");
              }
            : undefined,
        );
        const initial = await ws.snapshot();
        if (!active || seq !== loadSeq.current) return;
        setWorkspaceView({ workspace: ws, initial });
        setLoadingWorkspace(false);
        return;
      }
      if (ctx.organizations.length === 0 && currentRoute === "/onboarding") {
        try {
          await client!.rpc("claim_guarantor_access");
          const { data: gData } = await client!.rpc("guarantor_dashboard");
          if (active && seq === loadSeq.current && Array.isArray(gData) && gData.length > 0) {
            setGuarantorShops(gData as GuarantorDashboardShop[]);
            return;
          }
        } catch {
          // Safe fallback for older schemas.
        }
      }
      if (active && seq === loadSeq.current) {
        setGuarantorShops([]);
        setWorkspaceView(undefined);
      }
    }

    void syncWorkspaceState().catch(() => {
      if (active) setLoadingWorkspace(false);
    });
    return () => {
      active = false;
    };
  }, [accessContext, authenticated, client, currentRoute, navigate, onSignOut, workspaceView?.workspace.shop]);

  function clearWorkspace() {
    loadSeq.current++;
    setWorkspaceView(undefined);
    setBranches([]);
    setSelectedBranch(undefined);
    setGuarantorShops([]);
    setRecoveryMode(false);
  }

  return {
    recoveryMode,
    branches,
    selectedBranch,
    setSelectedBranch,
    guarantorShops,
    workspaceView,
    loadingWorkspace,
    clearWorkspace,
  };
}
