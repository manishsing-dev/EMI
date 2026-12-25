import { useId, type ReactNode } from "react";
import { ArrowLeft, Monitor, ShieldCheck } from "lucide-react";
import { Select, useDesignSystem, type ThemeMode } from "../../../design-system";
import "../auth.css";

export function AppearanceSelect() {
  const id = useId();
  const { themeMode, setThemeMode } = useDesignSystem();
  return (
    <div className="access-appearance">
      <Monitor size={16} aria-hidden="true" />
      <label htmlFor={id} className="ds-sr-only">Appearance</label>
      <Select id={id} value={themeMode} onChange={(event) => setThemeMode(event.target.value as ThemeMode)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </Select>
    </div>
  );
}

export function AccessLayout({ title, description, company, children }: {
  title: string;
  description?: string;
  company?: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <main className="auth access-layout">
      <div className="access-bar">
        <a className="access-brand" href={window.location.pathname} aria-label="EMIGuard staff sign in">
          <span className="access-mark"><ShieldCheck size={22} aria-hidden="true" /></span>
          <span>EMIGuard{company && <small>Safety Guard</small>}</span>
        </a>
        <AppearanceSelect />
      </div>
      <div className="access-content">
        <section className="access-card" aria-labelledby={titleId}>
          {company && <a className="access-back" href={window.location.pathname}><ArrowLeft size={16} aria-hidden="true" /> Staff sign in</a>}
          <div className="access-heading">
            <h1 id={titleId}>{title}</h1>
            {description && <p>{description}</p>}
          </div>
          {children}
        </section>
        <aside className="access-guide" aria-label={company ? "Company registration steps" : "EMIGuard workspaces"}>
          <ShieldCheck className="access-guide-mark" size={36} strokeWidth={1.5} aria-hidden="true" />
          <h2>{company ? "Set up your company workspace" : "Your work, in one place"}</h2>
          {company ? (
            <ol>
              <li><strong>Create an administrator account</strong><span>Verify your work email and set up two-step verification.</span></li>
              <li><strong>Submit your company details</strong><span>Provide your business information and requested device seats.</span></li>
              <li><strong>Track your application</strong><span>Sign in to check the review status or respond to requests.</span></li>
            </ol>
          ) : (
            <ul>
              <li><strong>Safety Guard</strong><span>Enroll company devices and manage corporate assets.</span></li>
              <li><strong>SalesTeam</strong><span>Manage device sales, installments, and payments.</span></li>
            </ul>
          )}
        </aside>
      </div>
    </main>
  );
}
