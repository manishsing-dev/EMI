import type { FormEvent } from "react";
import { KeyRound } from "lucide-react";

export type AuthFormMode = "login" | "signup" | "forgot" | "enroll" | "verify" | "password";

export function AuthCredentialsForm({
  formMode,
  busy,
  factor,
  error,
  notice,
  onSubmit,
  onSetMode,
  onOpenApply,
  onSignOut,
  onCopySuccess,
  onCopyError,
}: {
  formMode: AuthFormMode;
  busy: boolean;
  factor: { id: string; qr: string; secret: string };
  error: string;
  notice: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSetMode: (mode: AuthFormMode) => void;
  onOpenApply: () => void;
  onSignOut: () => void;
  onCopySuccess: (msg: string) => void;
  onCopyError: (msg: string) => void;
}) {
  return (
    <>
      <form key={formMode} onSubmit={onSubmit}>
        {formMode === "login" && <p>Use the email assigned to your account.</p>}
        {formMode === "forgot" && (
          <p>We’ll email a reset link. Open it in this browser with your authenticator ready.</p>
        )}
        {formMode === "enroll" && (
          <p>Set up an authenticator app before workspace data can load.</p>
        )}
        {formMode === "signup" && (
          <p>Verify your address and set up an authenticator to access EMIGuard.</p>
        )}
        {["login", "signup", "forgot"].includes(formMode) && (
          <label>
            Work email
            <input name="email" type="email" autoComplete="username" required />
          </label>
        )}
        {["login", "signup", "password"].includes(formMode) && (
          <label>
            Password
            <input
              type="password"
              name="password"
              minLength={formMode === "login" ? 1 : 12}
              autoComplete={formMode === "login" ? "current-password" : "new-password"}
              required
            />
          </label>
        )}
        {formMode === "signup" && <small>Use at least 12 characters.</small>}
        {(formMode === "password" || formMode === "signup") && (
          <label>
            Confirm password
            <input name="repeat" type="password" minLength={12} autoComplete="new-password" required />
          </label>
        )}
        {formMode === "verify" && (
          <>
            {factor.qr && (
              <>
                <p>Scan this QR code in your authenticator app.</p>
                <div className="qr-frame">
                  <img width="192" height="192" alt="Authenticator enrollment QR" src={factor.qr} />
                </div>
                {factor.secret && (
                  <div className="auth-setup-key">
                    <span>
                      Manual setup key <code>{factor.secret}</code>
                    </span>
                    <button
                      type="button"
                      className="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(factor.secret);
                          onCopySuccess("Setup key copied.");
                        } catch {
                          onCopyError("Copy the setup key manually.");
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
            : ({
                login: "Sign in",
                signup: "Send verification email",
                forgot: "Send reset link",
                verify: "Verify code",
                enroll: "Show QR code",
                password: "Save password",
              } as Record<AuthFormMode, string>)[formMode]}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {formMode === "login" && (
        <>
          <button type="button" className="outline" onClick={onOpenApply}>
            Register your company
          </button>
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={() => onSetMode("signup")}
          >
            Create staff account
          </button>
        </>
      )}
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={() => {
          if (formMode === "login") onSetMode("forgot");
          else if (formMode === "forgot" || formMode === "signup") onSetMode("login");
          else onSignOut();
        }}
      >
        {formMode === "login"
          ? "Forgot password?"
          : formMode === "forgot" || formMode === "signup"
            ? "Back to sign in"
            : "Sign out"}
      </button>
    </>
  );
}
