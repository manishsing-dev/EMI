import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Store,
  UserPlus,
} from "lucide-react";
import {
  AlertBanner,
  Button,
  LoadingIndicator,
} from "../../../design-system";
import {
  connect,
  hosted,
  memberships,
  type Membership,
} from "../../../shared/lib/hosted";
import type {
  Workspace,
  derive,
  GuarantorDashboardShop,
} from "../../../shared/types/model";
import {
  isPlatformAdminRouteHash,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_HASH,
} from "../../../shell/constants";
import {
  BranchWorkspace,
  type BranchChoice,
} from "../../branches/pages/branches";
import { PlatformSuperAdminPage } from "../../corporate/pages/PlatformSuperAdminPage";
import { GuarantorPortal } from "../../guarantors/pages/guarantor-portal";
import { AccessLayout } from "../components/AccessLayout";

type DashboardProps = {
  workspace: Workspace;
  initial: ReturnType<typeof derive>;
};

type Step =
  | "loading"
  | "login"
  | "signup"
  | "forgot"
  | "enroll"
  | "verify"
  | "password"
  | "shops"
  | "blocked"
  | "error"
  | "ready";

const client = connect();
const recoveryKey = "emiguard-staff-recovery";
const lastActivityKey = "emiguard-staff-last-activity";
const SESSION_IDLE_MS = 60 * 60 * 60 * 1000; // 60 hours

function fallbackCopy(text: string): boolean {
  if (typeof document === "undefined") return false;
  const el = document.createElement("textarea");
  el.value = text;
  el.setAttribute("readonly", "");
  el.style.position = "fixed";
  el.style.opacity = "0";
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    el.remove();
  }
  return ok;
}

export function Auth({
  Dashboard,
}: {
  Dashboard: ComponentType<DashboardProps>;
}) {
  const [step, set] = useState<Step>("loading");
  const [notice, notify] = useState("");
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [branches, scopes] = useState<BranchChoice[]>([]);
  const [scope, selectScope] = useState<BranchChoice>();
  const [items, list] = useState<Membership[]>([]);
  const [guarantorShops, setGuarantorShops] = useState<
    GuarantorDashboardShop[]
  >([]);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [superAdminView, setSuperAdminView] = useState(false);
  const [view, display] = useState<DashboardProps>();
  const [factor, challenge] = useState({ id: "", qr: "", secret: "" });

  const recovery = useRef(false);
  const version = useRef(0);
  const identity = useRef("");
  const account = useRef("");
  const auth = client?.auth;

  useEffect(() => {
    setShowPassword(false);
    setCopiedSecret(false);
  }, [step]);

  useEffect(() => {
    if (!view || step !== "ready") return;
    let active = true;
    const validate = async () => {
      try {
        const allowed = await memberships(client!);
        if (
          active &&
          !allowed.some(
            (m) =>
              m.shop === view.workspace.shop && m.role === view.workspace.role,
          )
        ) {
          clear();
        }
      } catch {
        if (active) problem(null);
      }
    };
    const timer = setInterval(validate, 60000);
    window.addEventListener("focus", validate);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", validate);
    };
  }, [step, view]);

  function clear() {
    version.current++;
    display(undefined);
    list([]);
    setGuarantorShops([]);
    setSuperAdmin(false);
    setSuperAdminView(false);
    scopes([]);
    selectScope(undefined);
    challenge({ id: "", qr: "", secret: "" });
    identity.current = "";
    recovery.current = false;
    sessionStorage.removeItem(recoveryKey);
    set("login");
    fail("");
    notify("");
  }

  async function logout() {
    clear();
    try {
      await auth?.signOut({ scope: "local" });
    } finally {
      if (auth) {
        sessionStorage.removeItem("emiguard-staff");
        localStorage.removeItem("emiguard-staff");
        localStorage.removeItem(lastActivityKey);
      }
    }
  }

  async function load(m: Membership, all: Membership[], v: number) {
    set("loading");
    const workspace = hosted(
      client!,
      m,
      identity.current,
      logout,
      all.length > 1
        ? () => {
          display(undefined);
          set("shops");
        }
        : undefined,
    );
    const initial = await workspace.snapshot();
    if (v === version.current) {
      display({ workspace, initial });
      set("ready");
    }
  }

  async function check(v: number) {
    const { data, error: userError } = await auth!.getUser();
    if (v !== version.current) return;
    if (userError || !data.user?.email) {
      clear();
      return;
    }
    identity.current = data.user.email;
    account.current = data.user.id;

    const status = await auth!.mfa.getAuthenticatorAssuranceLevel();
    if (status.error) throw status.error;
    if (v !== version.current) return;

    if (
      status.data.currentLevel !== "aal2" ||
      status.data.nextLevel !== "aal2"
    ) {
      const factors = await auth!.mfa.listFactors();
      if (factors.error) throw factors.error;
      if (v !== version.current) return;
      const existing = factors.data.totp[0];
      if (existing) {
        challenge({ id: existing.id, qr: "", secret: "" });
        set("verify");
      } else {
        set("enroll");
      }
      return;
    }

    challenge({ id: "", qr: "", secret: "" });
    if (recovery.current) {
      set("password");
      return;
    }

    const isStrictSuperEmail =
      identity.current.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
    let isVerifiedSuperAdmin = false;
    if (isStrictSuperEmail) {
      const adminRes = await client!.rpc("is_platform_admin");
      if (!adminRes.error && adminRes.data === true) {
        isVerifiedSuperAdmin = true;
      }
    } else if (isPlatformAdminRouteHash(window.location.hash)) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
    setSuperAdmin(isVerifiedSuperAdmin);

    if (isVerifiedSuperAdmin) {
      if (!isPlatformAdminRouteHash(window.location.hash)) {
        window.history.replaceState(null, "", SUPER_ADMIN_HASH);
      }
      setSuperAdminView(true);
      set("ready");
      void (async () => {
        try {
          const all = await memberships(client!);
          if (v !== version.current) return;
          list(all);
          const branchResult = await client!.rpc("my_branches");
          if (v !== version.current) return;
          if (!branchResult.error && Array.isArray(branchResult.data)) {
            scopes(branchResult.data as BranchChoice[]);
          }
        } catch {
          // Optional workspace switcher only; never block Super Admin entry.
        }
      })();
      return;
    }

    const claim = await client!.rpc("claim_owner");
    if (claim.error) throw claim.error;

    const all = await memberships(client!);
    if (v !== version.current) return;

    const branchResult = await client!.rpc("my_branches");
    if (v !== version.current) return;
    if (branchResult.error && branchResult.error.code !== "PGRST202") {
      throw branchResult.error;
    }
    const assigned: BranchChoice[] = branchResult.data || [];
    scopes(assigned);
    list(all);

    if (assigned.length && all.length === 0 && assigned.length === 1) {
      selectScope(assigned[0]);
      set("ready");
    } else if (assigned.length) {
      set("shops");
    } else if (all.length === 1) {
      await load(all[0], all, v);
    } else if (all.length) {
      set("shops");
    } else {
      try {
        await client!.rpc("claim_guarantor_access");
        const { data: gData } = await client!.rpc("guarantor_dashboard");
        if (Array.isArray(gData) && gData.length > 0) {
          setGuarantorShops(gData as GuarantorDashboardShop[]);
          set("ready");
          return;
        }
      } catch {
        // Older backend without guarantor migration — fall through to blocked.
      }
      setGuarantorShops([]);
      set("blocked");
    }
  }

  function problem(e: unknown) {
    display(undefined);
    set("error");
    const code =
      e && typeof e === "object" && "code" in e
        ? (e as { code?: string }).code
        : undefined;
    fail(
      code === "54000"
        ? "This workspace exceeds the current reporting limit. No partial balances were loaded."
        : "Unable to load this workspace. Check the connection and your staff access.",
    );
  }

  useEffect(() => {
    if (!auth) return;
    const v = version.current;
    const subscription = auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (session && identity.current && session.user.email !== identity.current)
      ) {
        clear();
      }
    }).data.subscription;

    async function init() {
      const url = new URL(location.href);
      const code = url.searchParams.get("code");
      if (
        url.searchParams.has("recovery") ||
        code ||
        url.searchParams.has("error")
      ) {
        history.replaceState(null, "", url.pathname);
        if (!code) {
          clear();
          fail("This email link is invalid or expired. Request a new link.");
          return;
        }
        const result = await auth!.exchangeCodeForSession(code);
        if (result.error) {
          clear();
          fail(
            "If your email is verified, sign in below. For password recovery, request a new link in this browser.",
          );
          return;
        }
        recovery.current = url.searchParams.has("recovery");
        if (recovery.current && result.data.session) {
          sessionStorage.setItem(recoveryKey, result.data.session.user.id);
        }
      } else {
        const result = await auth!.getSession();
        if (!result.data.session) {
          clear();
          return;
        }
        recovery.current =
          sessionStorage.getItem(recoveryKey) === result.data.session.user.id;
      }
      await check(v);
    }

    const storedLast = Number(localStorage.getItem(lastActivityKey) || 0);
    let last = storedLast > 0 ? storedLast : Date.now();
    if (storedLast > 0 && Date.now() - storedLast >= SESSION_IDLE_MS) {
      localStorage.removeItem("emiguard-staff");
      localStorage.removeItem(lastActivityKey);
      last = Date.now();
    } else if (!storedLast) {
      localStorage.setItem(lastActivityKey, String(last));
    }

    init().catch(problem);

    const touch = () => {
      last = Date.now();
      localStorage.setItem(lastActivityKey, String(last));
    };
    const expire = () => {
      const currentLast = Number(localStorage.getItem(lastActivityKey) || last);
      if (identity.current && Date.now() - currentLast >= SESSION_IDLE_MS) {
        void logout();
        notify("Session expired after 60 hours of inactivity. Sign in again.");
      }
    };

    const timer = setInterval(expire, 15000);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    document.addEventListener("visibilitychange", expire);

    return () => {
      subscription.unsubscribe();
      clearInterval(timer);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      document.removeEventListener("visibilitychange", expire);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const code = String(form.get("code") ?? "").replace(/\s+/g, "");
    const v = version.current;

    lock(true);
    fail("");
    notify("");

    try {
      if (step === "signup") {
        if (password !== form.get("repeat")) {
          fail("Passwords do not match.");
          return;
        }
        const { data, error: signUpErr } = await auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: location.origin + import.meta.env.BASE_URL,
          },
        });
        if (signUpErr) {
          fail(
            signUpErr.status === 429
              ? "Too many attempts. Please wait before trying again."
              : signUpErr.code === "weak_password"
                ? "Choose a stronger password."
                : "Could not register. If you already have an account, sign in or reset your password.",
          );
          return;
        }
        if (data.session) await check(v).catch(problem);
        else {
          set("login");
          notify(
            "Check your inbox for the verification link. Open it in this browser, then sign in to set up your authenticator.",
          );
        }
        return;
      }

      if (step === "forgot") {
        const { error: resetErr } = await auth.resetPasswordForEmail(email, {
          redirectTo:
            location.origin + import.meta.env.BASE_URL + "?recovery=1",
        });
        if (resetErr) throw resetErr;
        set("login");
        notify("If the account exists, open the reset link in this browser.");
        return;
      }

      if (step === "login") {
        const { error: loginErr } = await auth.signInWithPassword({
          email,
          password,
        });
        if (loginErr) throw loginErr;
      } else if (step === "enroll") {
        const { data, error: enrollErr } = await auth.mfa.enroll({
          factorType: "totp",
          issuer: "EMIGuard",
          friendlyName: "Staff " + Date.now(),
        });
        if (enrollErr) throw enrollErr;
        if (v === version.current) {
          challenge({
            id: data.id,
            qr: data.totp.qr_code,
            secret: data.totp.secret,
          });
          set("verify");
        }
        return;
      } else if (step === "verify") {
        const { error: verifyErr } = await auth.mfa.challengeAndVerify({
          factorId: factor.id,
          code,
        });
        if (verifyErr) throw verifyErr;
        await auth.refreshSession().catch(() => {});
      } else if (step === "password") {
        if (password !== form.get("repeat")) {
          fail("Passwords do not match.");
          return;
        }
        const { error: pwErr } = await auth.updateUser({ password });
        if (pwErr) throw pwErr;
        await logout();
        notify("Password updated. Sign in with your new password.");
        return;
      }

      if (v === version.current) await check(v).catch(problem);
    } catch (err) {
      fail(
        step === "forgot" &&
          err &&
          typeof err === "object" &&
          "status" in err &&
          err.status === 429
          ? "Too many reset requests. Wait before trying again."
          : step === "login"
            ? "Sign-in failed. Check your credentials and connection."
            : step === "verify"
              ? "Verification failed. Try the latest six-digit code."
              : "Request failed. Check your connection or contact the shop administrator.",
      );
    } finally {
      lock(false);
    }
  }

  async function handleCopySecret() {
    if (!factor.secret) return;
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(factor.secret);
        copied = true;
      } catch {
        copied = fallbackCopy(factor.secret);
      }
    } else {
      copied = fallbackCopy(factor.secret);
    }

    if (copied) {
      setCopiedSecret(true);
      notify("Setup key copied to clipboard.");
      window.setTimeout(() => setCopiedSecret(false), 1800);
    } else {
      fail("Could not copy the setup key. Select and copy it manually.");
    }
  }

  if (step === "ready" && superAdmin && superAdminView) {
    return (
      <PlatformSuperAdminPage
        standalone
        userEmail={identity.current}
        onSignOut={() => void logout()}
        onOpenCorporateWorkspace={
          items.length > 0 || branches.length > 0
            ? () => {
              setSuperAdminView(false);
              if (items.length === 1 && branches.length === 0) {
                void load(items[0], items, version.current).catch(problem);
              } else {
                set("shops");
              }
            }
            : undefined
        }
      />
    );
  }

  if (step === "ready" && scope && client) {
    return <BranchWorkspace client={client} choice={scope} logout={logout} />;
  }

  if (step === "ready" && view) {
    return <Dashboard {...view} />;
  }

  if (step === "ready" && guarantorShops.length > 0) {
    return (
      <GuarantorPortal
        shops={guarantorShops}
        userEmail={identity.current}
        onSignOut={() => void logout()}
      />
    );
  }

  const titles: Record<Step, string> = {
    login: "Staff sign in",
    signup: "Create staff account",
    forgot: "Reset password",
    password: "Set new password",
    verify: "Verify your identity",
    enroll: "Set up two-step verification",
    loading: "Opening workspace…",
    shops: "Choose a workspace",
    blocked: "Workspace access required",
    error: "Connection unavailable",
    ready: "Opening workspace…",
  };

  const descriptions: Partial<Record<Step, string>> = {
    login: "Use your assigned work email to open your company workspace.",
    signup:
      "Register with your invited email, verify your address, and link an authenticator.",
    forgot:
      "We’ll email a reset link. Open it in this browser with your authenticator ready.",
    enroll:
      "Two-step verification protects customer financial records before workspace data loads.",
    verify: factor.qr
      ? "Scan the QR code below in Google Authenticator or Authy, then enter the 6-digit code."
      : "Enter the current 6-digit code from your authenticator app.",
    shops: "Select the shop, branch, or console you want to open.",
  };

  const submitLabels: Partial<Record<Step, string>> = {
    login: "Sign in",
    signup: "Send verification email",
    forgot: "Send reset link",
    verify: "Verify code",
    enroll: "Generate QR code",
    password: "Save new password",
  };

  const isFormStep = [
    "login",
    "signup",
    "forgot",
    "password",
    "verify",
    "enroll",
  ].includes(step);

  const authTabs: Array<{ id: "login" | "signup" | "company"; label: string }> = [
    { id: "login", label: "Sign in" },
    { id: "signup", label: "Sign up" },
    { id: "company", label: "Company" },
  ];

  const handleAuthTab = (id: "login" | "signup" | "company") => {
    if (busy) return;
    fail("");
    notify("");
    if (id === "company") {
      window.location.hash = "#/apply";
      window.location.reload();
      return;
    }
    set(id);
  };

  const showAuthTabs = step === "login" || step === "signup" || step === "forgot";

  return (
    <AccessLayout
      title={client ? titles[step] : "Backend setup required"}
      description={client ? descriptions[step] : undefined}
    >
      {!client ? (
        <AlertBanner tone="warning" title="Environment configuration missing">
          Set <code>VITE_EMIGUARD_API_URL</code> and{" "}
          <code>VITE_EMIGUARD_API_PUBLIC_KEY</code> in <code>.env.local</code>{" "}
          (local runs) or GitHub Actions Variables/Secrets (GitHub Pages), then
          rebuild. No demo data is loaded.
        </AlertBanner>
      ) : (
        <>
          {showAuthTabs && (
            <div
              className="auth-tablist"
              role="tablist"
              aria-label="Account access options"
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                const currentIdx = authTabs.findIndex((t) => t.id === step);
                const start = currentIdx === -1 ? 0 : currentIdx;
                const next =
                  e.key === "ArrowRight"
                    ? (start + 1) % authTabs.length
                    : (start - 1 + authTabs.length) % authTabs.length;
                const tabBtn = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next];
                tabBtn?.focus();
              }}
            >
              {authTabs.map((tab) => {
                const selected = step === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={busy}
                    className={`auth-tab${selected ? " is-active" : ""}`}
                    onClick={() => handleAuthTab(tab.id)}
                  >
                    {tab.id === "company" ? <Building2 size={14} aria-hidden="true" /> : tab.id === "signup" ? <UserPlus size={14} aria-hidden="true" /> : <KeyRound size={14} aria-hidden="true" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {(step === "loading" || step === "ready") && (
            <div className="auth-loading-box">
              <LoadingIndicator label="Verifying credentials and loading workspace…" />
            </div>
          )}

          {step === "blocked" && (
            <>
              <AlertBanner tone="warning" title="No active company linked">
                No active company workspace is linked to{" "}
                <strong>{identity.current}</strong> yet. Submit a company
                registration application or ask an administrator to invite your
                account ID:{" "}
                <code className="ds-mono u-wrap">{account.current}</code>.
              </AlertBanner>
              <Button
                variant="brand"
                fullWidth
                leftIcon={<Building2 size={16} />}
                onClick={() => {
                  window.location.hash = "#/apply";
                  window.location.reload();
                }}
              >
                Register your company
              </Button>
            </>
          )}

          {step === "shops" && (
            <div className="auth-workspace-list">
              {superAdmin && (
                <button
                  type="button"
                  className="auth-workspace-option is-featured"
                  onClick={() => {
                    window.history.replaceState(null, "", SUPER_ADMIN_HASH);
                    setSuperAdminView(true);
                    set("ready");
                  }}
                >
                  <span className="auth-workspace-icon" aria-hidden="true">
                    <ShieldCheck size={18} />
                  </span>
                  <span className="auth-workspace-copy">
                    <strong>Super Admin Dashboard</strong>
                    <span>Platform governance, approvals &amp; license seats</span>
                  </span>
                  <ArrowRight
                    size={16}
                    className="auth-workspace-arrow"
                    aria-hidden="true"
                  />
                </button>
              )}

              {branches.map((b) => (
                <button
                  key={`${b.shop}-${b.branch}`}
                  type="button"
                  className="auth-workspace-option"
                  onClick={() => {
                    selectScope(b);
                    set("ready");
                  }}
                >
                  <span className="auth-workspace-icon" aria-hidden="true">
                    <Building2 size={18} />
                  </span>
                  <span className="auth-workspace-copy">
                    <strong>{b.name}</strong>
                    <span>
                      {b.branch} · {b.job}
                    </span>
                  </span>
                  <ArrowRight
                    size={16}
                    className="auth-workspace-arrow"
                    aria-hidden="true"
                  />
                </button>
              ))}

              {items.map((m) => (
                <button
                  key={m.shop}
                  type="button"
                  className="auth-workspace-option"
                  onClick={() => load(m, items, version.current).catch(problem)}
                >
                  <span className="auth-workspace-icon" aria-hidden="true">
                    <Store size={18} />
                  </span>
                  <span className="auth-workspace-copy">
                    <strong>{m.name}</strong>
                    <span>Role: {m.role}</span>
                  </span>
                  <ArrowRight
                    size={16}
                    className="auth-workspace-arrow"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}

          {step === "error" && (
            <Button
              variant="outline"
              fullWidth
              leftIcon={<RefreshCw size={15} />}
              onClick={() => location.reload()}
            >
              Retry connection
            </Button>
          )}

          {isFormStep && (
            <form key={step} onSubmit={submit}>
              {["login", "signup", "forgot"].includes(step) && (
                <label>
                  Work email
                  <input
                    name="email"
                    type="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete="username"
                    placeholder="name@company.com"
                    required
                  />
                </label>
              )}

              {["login", "signup", "password"].includes(step) && (
                <div className="password-field">
                  <span className="auth-label-row">
                    <label htmlFor="staff-password">Password</label>
                    {step === "login" && (
                      <button
                        type="button"
                        className="auth-inline-link"
                        disabled={busy}
                        onClick={() => {
                          fail("");
                          notify("");
                          set("forgot");
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <div className="auth-password-wrap">
                    <input
                      type={showPassword ? "text" : "password"}
                      id="staff-password"
                      name="password"
                      aria-describedby={step === "signup" ? "password-help" : undefined}
                      minLength={step === "login" ? 1 : 12}
                      autoComplete={
                        step === "login" ? "current-password" : "new-password"
                      }
                      placeholder={
                        step === "login"
                          ? "Enter your password"
                          : "Minimum 12 characters"
                      }
                      required
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? (
                        <EyeOff size={16} aria-hidden="true" />
                      ) : (
                        <Eye size={16} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {step === "signup" && (
                    <small id="password-help">Use at least 12 characters with mixed case and digits.</small>
                  )}
                </div>
              )}

              {(step === "password" || step === "signup") && (
                <label>
                  Confirm password
                  <input
                    name="repeat"
                    type={showPassword ? "text" : "password"}
                    minLength={12}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    required
                  />
                </label>
              )}

              {step === "verify" && (
                <>
                  {factor.qr && (
                    <>
                      <div className="qr-frame">
                        <img
                          width="192"
                          height="192"
                          alt="Authenticator enrollment QR"
                          src={factor.qr}
                        />
                      </div>
                      {factor.secret && (
                        <div className="auth-setup-key">
                          <span>Manual setup key</span>
                          <code className="auth-setup-key-code">
                            {factor.secret}
                          </code>
                          <Button
                            variant="outline"
                            size="sm"
                            fullWidth
                            leftIcon={
                              copiedSecret ? (
                                <Check size={14} />
                              ) : (
                                <Copy size={14} />
                              )
                            }
                            onClick={() => void handleCopySecret()}
                          >
                            {copiedSecret ? "Copied setup key" : "Copy setup key"}
                          </Button>
                        </div>
                      )}
                    </>
                  )}

                  <label>
                    Authenticator code
                    <input
                      className="auth-otp-input"
                      inputMode="numeric"
                      name="code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      placeholder="000000"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                    />
                  </label>
                </>
              )}

              <Button
                type="submit"
                variant="brand"
                fullWidth
                loading={busy}
                leftIcon={<KeyRound size={16} />}
              >
                {submitLabels[step] ?? "Continue"}
              </Button>
            </form>
          )}

          {error && <AlertBanner tone="danger">{error}</AlertBanner>}
          {notice && <AlertBanner tone="info">{notice}</AlertBanner>}

          {step !== "loading" && step !== "ready" && step !== "login" && step !== "signup" && (
            <Button
              variant="link"
              disabled={busy}
              onClick={() => {
                fail("");
                notify("");
                if (step === "forgot") set("login");
                else void logout();
              }}
            >
              {step === "forgot" ? "Back to sign in" : "Sign out"}
            </Button>
          )}
        </>
      )}
    </AccessLayout>
  );
}