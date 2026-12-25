import {BranchWorkspace,type BranchChoice} from "../../branches/pages/branches";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { ShieldCheck, Store, ArrowRight, KeyRound } from "lucide-react";
import { connect, hosted, memberships, type Membership } from "../../../shared/lib/hosted";
import type { Workspace, derive, GuarantorDashboardShop } from "../../../shared/types/model";
import {
  isPlatformAdminRouteHash,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_HASH,
} from "../../../shell/constants";
import { PlatformSuperAdminPage } from "../../corporate/pages/PlatformSuperAdminPage";
import { GuarantorPortal } from "../../guarantors/pages/guarantor-portal";
import "../auth.css";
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

export function Auth({
  Dashboard,
}: {
  Dashboard: ComponentType<DashboardProps>;
}) {
  const [step, set] = useState<Step>("loading"),
    [notice, notify] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const [branches,scopes]=useState<BranchChoice[]>([]);
  const [scope,selectScope]=useState<BranchChoice>();
  const [items, list] = useState<Membership[]>([]),
    [guarantorShops, setGuarantorShops] = useState<GuarantorDashboardShop[]>([]),
    [superAdmin, setSuperAdmin] = useState(false),
    [superAdminView, setSuperAdminView] = useState(false),
    [view, display] = useState<DashboardProps>();
  const [factor, challenge] = useState({ id: "", qr: "", secret: "" });
  const recovery = useRef(false),
    version = useRef(0),
    identity = useRef("");
  const auth = client?.auth;
  const account = useRef("");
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
        )
          clear();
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
    scopes([]);selectScope(undefined);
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
      // Ensure a network failure can't restore this browser's session.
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
    const { data, error } = await auth!.getUser();
    if (v !== version.current) return;
    if (error || !data.user?.email) {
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
      } else set("enroll");
      return;
    }
    challenge({ id: "", qr: "", secret: "" });
    if (recovery.current) {
      set("password");
      return;
    }
    const claim = await client!.rpc("claim_owner");
    if (claim.error) throw claim.error;
    const isStrictSuperEmail = identity.current.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
    let isVerifiedSuperAdmin = false;
    if (isStrictSuperEmail) {
      const adminRes = await client!.rpc("is_platform_admin");
      if (!adminRes.error && adminRes.data === true) {
        isVerifiedSuperAdmin = true;
      }
    } else if (isPlatformAdminRouteHash(window.location.hash)) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setSuperAdmin(isVerifiedSuperAdmin);

    const all = await memberships(client!);
    if (v !== version.current) return;
    const branchResult=await client!.rpc("my_branches");
    if (v!==version.current)return;
    if(branchResult.error&&branchResult.error.code!=="PGRST202")throw branchResult.error;
    const assigned:BranchChoice[]=branchResult.data||[];
    scopes(assigned);
    list(all);

    // Super Admin (msms5476@gmail.com only) lands directly on the standalone Super Admin Dashboard
    // even on a fresh database with 0 companies, and handles approvals/keys before SaaS workspaces.
    if (isVerifiedSuperAdmin) {
      if (!isPlatformAdminRouteHash(window.location.hash)) {
        window.history.replaceState(null, "", SUPER_ADMIN_HASH);
      }
      setSuperAdminView(true);
      set("ready");
      return;
    }

    if(assigned.length&&all.length===0&&assigned.length===1){selectScope(assigned[0]);set("ready");}
    else if(assigned.length)set("shops");
    else if (all.length === 1) await load(all[0], all, v);
    else if (all.length) set("shops");
    else {
      // Check if this verified user is an invited/linked Guarantor (read-only dashboard).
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
  function problem(e: any) {
    display(undefined);
    set("error");
    fail(
      e?.code === "54000"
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
      )
        clear();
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
        recovery.current = sessionStorage.getItem(recoveryKey) === result.data.session.user.id;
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
    const email = String(form.get("email")).trim(),
      password = String(form.get("password")),
      code = String(form.get("code"));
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
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: location.origin + import.meta.env.BASE_URL },
        });
        if (error) {
          fail(
            error.status === 429
              ? "Too many attempts. Please wait before trying again."
              : error.code === "weak_password"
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
        const { error } = await auth.resetPasswordForEmail(email, {
          redirectTo: location.origin + import.meta.env.BASE_URL + "?recovery=1",
        });
        if (error) throw error;
        set("login");
        notify("If the account exists, open the reset link in this browser.");
        return;
      }
      if (step === "login") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (step === "enroll") {
        const { data, error } = await auth.mfa.enroll({
          factorType: "totp",
          issuer: "EMIGuard",
          friendlyName: "Staff " + Date.now(),
        });
        if (error) throw error;
        if (v === version.current) {
          challenge({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
          set("verify");
        }
        return;
      } else if (step === "verify") {
        const { error } = await auth.mfa.challengeAndVerify({
          factorId: factor.id,
          code,
        });
        if (error) throw error;
      } else if (step === "password") {
        if (password !== form.get("repeat")) {
          fail("Passwords do not match.");
          return;
        }
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        await logout();
        notify("Password updated. Sign in with your new password.");
        return;
      }
      if (v === version.current) await check(v).catch(problem);
    } catch (error) {
      fail(
        step === "forgot" && error && typeof error === "object" && "status" in error && error.status === 429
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
  if(step==="ready"&&scope&&client)return <BranchWorkspace client={client} choice={scope} logout={logout}/>;
  if (step === "ready" && view) return <Dashboard {...view} />;
  if (step === "ready" && guarantorShops.length > 0) {
    return (
      <GuarantorPortal
        shops={guarantorShops}
        userEmail={identity.current}
        onSignOut={() => void logout()}
      />
    );
  }
  const titles = {
    login: "Staff sign in",
    signup: "Create staff account",
    forgot: "Reset password",
    password: "New password",
    verify: "Verify your identity",
    enroll: "Set up two-step verification",
    loading: "Opening workspace…",
    shops: "Choose a shop",
    blocked: "Shop access required",
    error: "Connection unavailable",
    ready: "Opening workspace…",
  };
  return (
    <main className="app auth">
      <section>
        <div className="brand">
          <ShieldCheck />
          EMI<span>Guard</span>
        </div>
        <h1>{client ? titles[step] : "Supabase setup required"}</h1>
        {!client ? (
          <p>
            Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local
            (for local runs) or GitHub Actions Variables/Secrets (for GitHub Pages),
            then rebuild. No demo data is loaded.
          </p>
        ) : (
          <>
            {step === "blocked" && (
              <>
                <p>
                  No active company workspace is linked to{" "}
                  <strong>{identity.current}</strong> yet. Submit a company
                  registration application or ask an administrator to invite your
                  account ID:{" "}
                  <code className="u-wrap">{account.current}</code>.
                </p>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    window.location.hash = "#/apply";
                    window.location.reload();
                  }}
                >
                  Register your company
                </button>
              </>
            )}
            {step === "shops" && superAdmin && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  window.history.replaceState(null, "", SUPER_ADMIN_HASH);
                  setSuperAdminView(true);
                  set("ready");
                }}
              >
                <ShieldCheck /> Super Admin Dashboard
              </button>
            )}
            {step==="shops"&&branches.map(b=><button key={b.shop} className="outline" onClick={()=>{selectScope(b);set("ready")}}>{b.name} · {b.branch} · {b.job}</button>)}
            {step === "shops" &&
              items.map((m) => (
                <button
                  key={m.shop}
                  className="outline"
                  onClick={() => load(m, items, version.current).catch(problem)}
                >
                  <Store />
                  {m.name} · {m.role}
                  <ArrowRight />
                </button>
              ))}
            {step === "error" && (
              <button className="outline" onClick={() => location.reload()}>
                Retry
              </button>
            )}
            {[
              "login",
              "signup",
              "forgot",
              "password",
              "verify",
              "enroll",
            ].includes(step) && (
              <form key={step} onSubmit={submit}>
                {step === "login" && (
                  <p>Use the email assigned to your shop account.</p>
                )}
                {step === "forgot" && (
                  <p>We’ll email a reset link. Open it in this browser and have your authenticator ready.</p>
                )}
                {step === "enroll" && (
                  <p>
                    Use an authenticator app to protect your staff account.
                    Verification is required before shop data can load.
                  </p>
                )}
                {step === "signup" && (
                  <p>
                    Use your invited email. Verify your address and set up an
                    authenticator to access your shop.
                  </p>
                )}
                {["login", "signup", "forgot"].includes(step) && (
                  <label>
                    Work email
                    <input
                      name="email"
                      type="email"
                      autoComplete="username"
                      required
                    />
                  </label>
                )}
                {["login", "signup", "password"].includes(step) && (
                  <label>
                    Password
                    <input
                      type="password"
                      name="password"
                      minLength={step === "login" ? 1 : 12}
                      autoComplete={
                        step === "login" ? "current-password" : "new-password"
                      }
                      required
                    />
                  </label>
                )}
                {step === "signup" && (
                  <small>Use at least 12 characters.</small>
                )}
                {(step === "password" || step === "signup") && (
                  <label>
                    Confirm password
                    <input
                      name="repeat"
                      type="password"
                      minLength={12}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                )}
                {step === "verify" && (
                  <>
                    {factor.qr && (
                      <>
                        <p>Scan this QR code in your authenticator app.</p>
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
                            <span>Manual setup key <code>{factor.secret}</code></span>
                            <button
                              type="button"
                              className="outline"
                              onClick={async () => {
                                try {
                                  if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
                                  await navigator.clipboard.writeText(factor.secret);
                                  notify("Setup key copied.");
                                } catch {
                                  fail("Could not copy the setup key. Copy it manually.");
                                }
                              }}
                            >
                              Copy setup key
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    <label>
                      Authenticator code
                      <input
                        inputMode="numeric"
                        name="code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        autoComplete="one-time-code"
                        required
                      />
                    </label>
                  </>
                )}
                <button className="primary" disabled={busy}>
                  <KeyRound />
                  {busy
                    ? "Please wait…"
                    : (
                        {
                          login: "Sign in",
                          signup: "Send verification email",
                          forgot: "Send reset link",
                          verify: "Verify code",
                          enroll: "Show QR code",
                          password: "Save password",
                        } as Record<string, string>
                      )[step]}
                </button>
              </form>
            )}
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            {step === "login" && (
              <>
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    window.location.hash = "#/apply";
                    window.location.reload();
                  }}
                >
                  Register your company
                </button>
                <button
                  className="outline"
                disabled={busy}
                onClick={() => {
                  fail("");
                  notify("");
                  set("signup");
                }}
              >
                Create staff account
              </button>
              </>
            )}
            {step !== "loading" && (
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  fail("");
                  notify("");
                  if (step === "login") set("forgot");
                  else if (step === "forgot" || step === "signup") set("login");
                  else void logout();
                }}
              >
                {step === "login"
                  ? "Forgot password?"
                  : step === "forgot" || step === "signup"
                    ? "Back to sign in"
                    : "Sign out"}
              </button>
            )}
          </>
        )}
      </section>
    </main>
  );
}
