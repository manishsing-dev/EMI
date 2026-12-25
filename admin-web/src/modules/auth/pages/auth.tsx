import {
  Suspense,
  lazy,
  useCallback,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { ShieldCheck } from "lucide-react";
import { BranchWorkspace } from "../../branches/pages/branches";
import type { derive, Workspace } from "../../../shared/types/model";
import { SUPER_ADMIN_HASH } from "../../../shell/constants";
import { PlatformSuperAdminPage } from "../../corporate/pages/PlatformSuperAdminPage";
import { GuarantorPortal } from "../../guarantors/pages/guarantor-portal";
import { OrganizationRoute, useAuth } from "../AuthContext";
import { AuthCredentialsForm, type AuthFormMode } from "../components/AuthCredentialsForm";
import {
  AccessDeniedView,
  ErrorView,
  OnboardingView,
  PendingApprovalView,
  SelectOrganizationView,
} from "../components/AuthStatusScreens";
import { parseLogicalRoute, resolveDefaultRoute } from "../routeResolver";
import type { OrganizationSummary } from "../types";
import { useAuthSessionEffects } from "../useAuthSessionEffects";
import "../auth.css";

const CorporateApplicationsLazy = lazy(() =>
  import("../../corporate/pages/corporate-applications").then((m) => ({
    default: m.CorporateApplications,
  })),
);

type DashboardProps = {
  workspace: Workspace;
  initial: ReturnType<typeof derive>;
};

export function Auth({ Dashboard }: { Dashboard: ComponentType<DashboardProps> }) {
  const {
    client,
    loading,
    error: contextError,
    authenticated,
    accessContext,
    currentRoute,
    navigate,
    refreshContext,
    switchOrganization,
    signOut,
  } = useAuth();

  const [formMode, setFormMode] = useState<AuthFormMode>("login");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [factor, setFactor] = useState({ id: "", qr: "", secret: "" });
  const authApi = client?.auth;

  const handleSignOut = useCallback(async () => {
    setFactor({ id: "", qr: "", secret: "" });
    setFormMode("login");
    setError("");
    setNotice("");
    await signOut();
  }, [signOut]);

  const {
    recoveryMode,
    branches,
    selectedBranch,
    setSelectedBranch,
    guarantorShops,
    workspaceView,
    loadingWorkspace,
    clearWorkspace,
  } = useAuthSessionEffects({
    client,
    authenticated,
    accessContext,
    currentRoute,
    refreshContext,
    navigate,
    onSignOut: () => void handleSignOut(),
    setError,
    setNotice,
    onResetFactor: () => setFactor({ id: "", qr: "", secret: "" }),
    onRequireVerify: (factorId) => {
      setFactor({ id: factorId, qr: "", secret: "" });
      setFormMode("verify");
    },
    onRequireEnroll: () => setFormMode("enroll"),
    onRequirePassword: () => setFormMode("password"),
  });

  async function fullSignOut() {
    clearWorkspace();
    await handleSignOut();
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authApi || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    const code = String(form.get("code") || "").trim();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (formMode === "signup") {
        if (password !== form.get("repeat")) {
          setError("Passwords do not match.");
          return;
        }
        const { data, error: signUpErr } = await authApi.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
        });
        if (signUpErr) {
          setError(
            signUpErr.status === 429
              ? "Too many attempts. Please wait before trying again."
              : "Could not register. Check password strength or sign in instead.",
          );
          return;
        }
        if (data.session) await refreshContext();
        else {
          setFormMode("login");
          setNotice("Check your inbox for verification, then sign in to set up two-step verification.");
        }
        return;
      }
      if (formMode === "forgot") {
        const { error: resetErr } = await authApi.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + import.meta.env.BASE_URL + "?recovery=1",
        });
        if (resetErr) throw resetErr;
        setFormMode("login");
        setNotice("If the account exists, open the reset link in this browser.");
        return;
      }
      if (formMode === "login") {
        const { error: signInErr } = await authApi.signInWithPassword({ email, password });
        if (signInErr) throw signInErr;
        await refreshContext();
      } else if (formMode === "enroll") {
        const { data, error: enrollErr } = await authApi.mfa.enroll({
          factorType: "totp",
          issuer: "EMIGuard",
          friendlyName: "Staff " + Date.now(),
        });
        if (enrollErr) throw enrollErr;
        setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
        setFormMode("verify");
      } else if (formMode === "verify") {
        const { error: verifyErr } = await authApi.mfa.challengeAndVerify({ factorId: factor.id, code });
        if (verifyErr) throw verifyErr;
        setFactor({ id: "", qr: "", secret: "" });
        await refreshContext();
      } else if (formMode === "password") {
        if (password !== form.get("repeat")) {
          setError("Passwords do not match.");
          return;
        }
        const { error: updErr } = await authApi.updateUser({ password });
        if (updErr) throw updErr;
        await fullSignOut();
        setNotice("Password updated. Sign in with your new password.");
      }
    } catch (err) {
      const status = err && typeof err === "object" && "status" in err ? (err as { status: number }).status : 0;
      setError(
        formMode === "forgot" && status === 429
          ? "Too many reset requests. Wait before trying again."
          : formMode === "login"
            ? "Sign-in failed. Check your credentials and connection."
            : formMode === "verify"
              ? "Verification failed. Try the latest six-digit code."
              : "Request failed. Check your connection or contact your administrator.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (currentRoute === "/apply" && client) {
    return (
      <Suspense fallback={<div className="loading">Loading application…</div>}>
        <div>
          <CorporateApplicationsLazy review={false} workspace={false} />
          <p style={{ textAlign: "center", paddingBottom: 24 }}>
            <button
              type="button"
              className="link"
              onClick={() => {
                if (!authenticated) navigate("/login");
                else void refreshContext().then((ctx) => navigate(resolveDefaultRoute(ctx ?? accessContext, true)));
              }}
            >
              {authenticated ? "Return to EMIGuard workspace" : "Back to sign in"}
            </button>
          </p>
        </div>
      </Suspense>
    );
  }

  const rawRequested = parseLogicalRoute(window.location.hash).route;
  if (
    authenticated &&
    accessContext?.account_status === "active" &&
    accessContext.mfa_verified &&
    rawRequested === "/super-admin" &&
    !accessContext.is_super_admin
  ) {
    return (
      <main className="app auth">
        <section>
          <div className="brand"><ShieldCheck />EMI<span>Guard</span></div>
          <h1>Access denied</h1>
          <AccessDeniedView
            message="Super Admin privileges are required for this route."
            actionLabel="Go to my workspace"
            onAction={() => navigate(resolveDefaultRoute(accessContext, true))}
            onSignOut={() => void fullSignOut()}
          />
        </section>
      </main>
    );
  }

  if (loading || loadingWorkspace) {
    return (
      <main className="app auth">
        <section><div className="brand"><ShieldCheck />EMI<span>Guard</span></div><h1>Opening workspace…</h1></section>
      </main>
    );
  }

  if (authenticated && accessContext?.mfa_verified && !recoveryMode) {
    if (currentRoute === "/super-admin" && accessContext.is_super_admin) {
      return (
        <PlatformSuperAdminPage
          standalone
          onSignOut={() => void fullSignOut()}
          onOpenCorporateWorkspace={
            accessContext.organizations.length > 0 || branches.length > 0
              ? () => {
                  const org = accessContext.organizations[0];
                  if (org) {
                    void switchOrganization(org.organization_id).then(() =>
                      navigate(org.role === "company_owner" || org.role === "company_admin" ? "/dashboard" : "/workspace"),
                    );
                  } else navigate("/select-organization");
                }
              : undefined
          }
        />
      );
    }
    if (selectedBranch && client) {
      return <BranchWorkspace client={client} choice={selectedBranch} logout={() => void fullSignOut()} />;
    }
    if (workspaceView) {
      return (
        <OrganizationRoute route={currentRoute}>
          <Dashboard {...workspaceView} />
        </OrganizationRoute>
      );
    }
    if (guarantorShops.length > 0) {
      return (
        <GuarantorPortal
          shops={guarantorShops}
          userEmail={accessContext.email}
          onSignOut={() => void fullSignOut()}
        />
      );
    }
  }

  const cardTitle = !client
    ? "Supabase setup required"
    : currentRoute === "/error" && contextError
      ? "Unable to verify session"
      : currentRoute === "/access-denied"
        ? "Account suspended"
        : currentRoute === "/pending-approval"
          ? "Application pending approval"
          : currentRoute === "/onboarding"
            ? "Company onboarding"
            : currentRoute === "/select-organization"
              ? "Choose an organization"
              : ({
                  login: "Staff sign in",
                  signup: "Create staff account",
                  forgot: "Reset password",
                  password: "New password",
                  verify: "Verify your identity",
                  enroll: "Set up two-step verification",
                } as Record<AuthFormMode, string>)[formMode];

  const showAuthForm = !authenticated || currentRoute === "/mfa" || (authenticated && recoveryMode);

  return (
    <main className="app auth">
      <section>
        <div className="brand"><ShieldCheck />EMI<span>Guard</span></div>
        <h1>{cardTitle}</h1>
        {!client ? (
          <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild.</p>
        ) : authenticated && !recoveryMode && currentRoute === "/error" && contextError ? (
          <ErrorView message={contextError} onRetry={() => void refreshContext()} onSignOut={() => void fullSignOut()} />
        ) : authenticated && !recoveryMode && currentRoute === "/access-denied" ? (
          <AccessDeniedView
            message="This account has been suspended and cannot access EMIGuard workspaces."
            reason={accessContext?.suspension_reason}
            onSignOut={() => void fullSignOut()}
          />
        ) : authenticated && !recoveryMode && currentRoute === "/pending-approval" && accessContext ? (
          <PendingApprovalView
            context={accessContext}
            onRefresh={() => void refreshContext()}
            onOpenApply={() => navigate("/apply")}
            onSignOut={() => void fullSignOut()}
          />
        ) : authenticated && !recoveryMode && currentRoute === "/onboarding" && accessContext ? (
          <OnboardingView
            email={accessContext.email}
            userId={accessContext.user_id}
            onRegisterCompany={() => navigate("/apply")}
            onRefresh={() => void refreshContext()}
            onSignOut={() => void fullSignOut()}
          />
        ) : authenticated && !recoveryMode && currentRoute === "/select-organization" && accessContext ? (
          <SelectOrganizationView
            isSuperAdmin={accessContext.is_super_admin}
            organizations={accessContext.organizations}
            branches={branches}
            onOpenSuperAdmin={() => {
              window.history.replaceState(null, "", SUPER_ADMIN_HASH);
              navigate("/super-admin");
            }}
            onSelectOrganization={(org: OrganizationSummary) => {
              void switchOrganization(org.organization_id).then(() =>
                navigate(org.role === "company_owner" || org.role === "company_admin" ? "/dashboard" : "/workspace"),
              );
            }}
            onSelectBranch={(b) => setSelectedBranch(b)}
            onSignOut={() => void fullSignOut()}
          />
        ) : showAuthForm ? (
          <AuthCredentialsForm
            formMode={formMode}
            busy={busy}
            factor={factor}
            error={error}
            notice={notice}
            onSubmit={submitForm}
            onSetMode={(m) => { setError(""); setNotice(""); setFormMode(m); }}
            onOpenApply={() => navigate("/apply")}
            onSignOut={() => void fullSignOut()}
            onCopySuccess={setNotice}
            onCopyError={setError}
          />
        ) : null}
      </section>
    </main>
  );
}
