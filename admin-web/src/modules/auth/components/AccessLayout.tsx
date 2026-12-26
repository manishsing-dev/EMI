import { useId, type ReactNode } from "react";
import { ArrowLeft, Lock, Monitor, Moon, ShieldCheck, Sun } from "lucide-react";
import { Select, useDesignSystem, type ThemeMode } from "../../../design-system";
import "../auth.css";

export function AppearanceSelect() {
  const id = useId();
  const { themeMode, setThemeMode } = useDesignSystem();

  const ModeIcon =
    themeMode === "dark" ? Moon : themeMode === "light" ? Sun : Monitor;

  return (
    <div className="access-appearance">
      <ModeIcon size={16} aria-hidden="true" />
      <label htmlFor={id} className="ds-sr-only">
        Appearance
      </label>
      <Select
        id={id}
        value={themeMode}
        onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="ocean">Ocean</option>
        <option value="editorial">Editorial</option>
        <option value="system">System</option>
      </Select>
    </div>
  );
}

export function AccessLayout({
  title,
  description,
  company,
  children,
}: {
  title: string;
  description?: string;
  company?: boolean;
  children: ReactNode;
}) {
  const titleId = useId();

  return (
    <main className="auth access-layout">
      <header className="access-bar">
        <a
          className="access-brand"
          href={window.location.pathname}
          aria-label="EMIGuard staff sign in"
        >
          <span className="access-mark" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <span>
            EMIGuard
            {company && <small>Safety Guard</small>}
          </span>
        </a>
        <AppearanceSelect />
      </header>

      <div className="access-content">
        <section className="access-card" aria-labelledby={titleId}>
          {company && (
            <a className="access-back" href={window.location.pathname}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Staff sign in</span>
            </a>
          )}
          <div className="access-heading">
            <h1 id={titleId}>{title}</h1>
            {description && <p>{description}</p>}
          </div>
          {children}
        </section>

        <aside
          className="access-guide"
          aria-label={
            company ? "Company registration steps" : "EMIGuard workspaces"
          }
        >
          <div className="access-guide-header">
            <ShieldCheck
              className="access-guide-mark"
              size={34}
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span className="access-guide-kicker">
              {company ? "Enterprise Onboarding" : "Unified Retail & MDM Suite"}
            </span>
            <h2>
              {company
                ? "Set up your company workspace"
                : "Your work, in one place"}
            </h2>
          </div>

          {company ? (
            <ol>
              <li>
                <strong>Create an administrator account</strong>
                <span>
                  Verify your work email and set up two-step verification.
                </span>
              </li>
              <li>
                <strong>Submit your company details</strong>
                <span>
                  Provide your business information and requested device seats.
                </span>
              </li>
              <li>
                <strong>Track your application</strong>
                <span>
                  Sign in to check the review status or respond to requests.
                </span>
              </li>
            </ol>
          ) : (
            <ul>
              <li>
                <strong>Safety Guard</strong>
                <span>
                  Enroll company devices, enforce compliance policies, and
                  manage corporate assets.
                </span>
              </li>
              <li>
                <strong>SalesTeam</strong>
                <span>
                  Manage smartphone sales, EMI installment schedules, and daily
                  collections.
                </span>
              </li>
            </ul>
          )}

          <div className="access-guide-foot">
            <Lock size={14} aria-hidden="true" />
            <span>Protected by mandatory 2FA &amp; role-based access control</span>
          </div>
        </aside>
      </div>
    </main>
  );
}