import { useState, type FormEvent } from "react";
import { LogOut, Shield } from "lucide-react";
import {
  getFamilyGuardSupabase,
  signInParent,
  signOutParent,
  signUpParent,
} from "../supabase";

interface LiveAuthBannerProps {
  mode: "live" | "demo";
  userEmail: string | null;
  error: string | null;
  onSignedIn: () => void;
  onSignedOut: () => void;
}

function friendlyError(err: string | null): string | null {
  if (!err) return null;
  if (/fg_families|schema cache|does not exist/i.test(err)) {
    return "Your live Supabase database needs the Family Guard migrations (20261223001300–20261223001500) applied before live families can load.";
  }
  return err;
}

export function LiveAuthBanner({
  mode,
  userEmail,
  error,
  onSignedIn,
  onSignedOut,
}: LiveAuthBannerProps) {
  const client = getFamilyGuardSupabase();
  const displayError = friendlyError(error);

  if (mode === "demo") {
    return (
      <div className="fg-banner" style={{ padding: "10px 14px" }}>
        <div className="fg-meta">
          <strong style={{ color: "var(--fg-ink)" }}>Demo workspace</strong>
          <span aria-hidden="true">·</span>
          <span>Sample family data for preview</span>
        </div>
        {client && (
          <button type="button" className="fg-btn fg-btn-sm fg-btn-primary" onClick={onSignedIn}>
            Sign in live
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`fg-banner ${displayError ? "danger" : "gold"}`} style={{ padding: "10px 14px" }}>
      <div className="fg-meta">
        <Shield size={14} color={displayError ? "var(--fg-danger)" : "var(--fg-gold)"} />
        <strong style={{ color: "var(--fg-ink)" }}>Live Supabase</strong>
        {userEmail && (
          <>
            <span aria-hidden="true">·</span>
            <span>{userEmail}</span>
          </>
        )}
        {displayError && (
          <>
            <span aria-hidden="true">·</span>
            <span className="fg-state-danger">{displayError}</span>
          </>
        )}
      </div>
      <button
        type="button"
        className="fg-btn fg-btn-sm"
        onClick={async () => {
          if (client) await signOutParent(client);
          onSignedOut();
        }}
      >
        <LogOut size={13} /> Sign out
      </button>
    </div>
  );
}

interface LiveAuthGateProps {
  error: string | null;
  onSignedIn: () => void;
  onSwitchToDemo: () => void;
}

export function LiveAuthGate({ error, onSignedIn, onSwitchToDemo }: LiveAuthGateProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const client = getFamilyGuardSupabase();
  const displayError = friendlyError(msg || error);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!client) return;
    setBusy(true);
    setMsg(null);
    try {
      if (authMode === "signin") {
        await signInParent(client, email, password);
        onSignedIn();
      } else {
        await signUpParent(client, email, password);
        setMsg("Account created. Verify your email, then sign in.");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fg-auth-shell">
      <div className="fg-auth-card">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="fg-brand-mark" aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 10 }}>
            <Shield size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, letterSpacing: "-0.02em" }}>Family Guard</h1>
            <p className="fg-subtext">Parental safety &amp; family location</p>
          </div>
        </div>

        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>
            {authMode === "signin" ? "Sign in to your family workspace" : "Create guardian account"}
          </h2>
          <p className="fg-subtext">
            Connected to your live Supabase project. Your records stay private and isolated.
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="fg-field">
            <label htmlFor="fg-auth-email">Email</label>
            <input
              id="fg-auth-email"
              type="email"
              className="fg-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="fg-field">
            <label htmlFor="fg-auth-password">Password</label>
            <input
              id="fg-auth-password"
              type="password"
              className="fg-input"
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          {displayError && (
            <p className="fg-subtext fg-state-danger" role="alert" style={{ margin: 0 }}>
              {displayError}
            </p>
          )}
          <button type="submit" className="fg-btn fg-btn-gold" style={{ width: "100%", height: 40 }} disabled={busy}>
            {busy ? "Please wait…" : authMode === "signin" ? "Sign in" : "Create account"}
          </button>
          <button
            type="button"
            className="fg-btn fg-btn-ghost fg-btn-sm"
            onClick={() => {
              setMsg(null);
              setAuthMode((m) => (m === "signin" ? "signup" : "signin"));
            }}
          >
            {authMode === "signin" ? "New here? Create a guardian account" : "Already have an account? Sign in"}
          </button>
        </form>

        <div className="fg-auth-divider">or</div>

        <button type="button" className="fg-btn" style={{ width: "100%" }} onClick={onSwitchToDemo}>
          Explore sample demo workspace
        </button>
      </div>
    </div>
  );
}
