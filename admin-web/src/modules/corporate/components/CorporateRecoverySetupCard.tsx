import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { AlertBanner, Badge, Button } from "../../../design-system";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import type { connect } from "../../../shared/lib/hosted";
import { CorporateRecoveryGuide } from "./CorporateRecoveryGuide";

type CompanyRecoveryDefaults = {
  configured: boolean;
  primary_label: string | null;
  primary_id_tail: string | null;
  backup_label: string | null;
  backup_id_tail: string | null;
  accounts_created_over_72h: boolean;
  eligible_72h: boolean;
  configured_at: string | null;
  updated_at: string | null;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ACCOUNT_ID_RE = /^[1-9][0-9]{9,29}$/;

export function CorporateRecoverySetupCard({
  client,
  company,
  canManage,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  canManage: boolean;
}) {
  const formId = useId();
  const headingId = `${formId}-heading`;
  const primaryEmailRef = useRef<HTMLInputElement>(null);
  const [defaults, setDefaults] = useState<CompanyRecoveryDefaults | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [primaryEmail, setPrimaryEmail] = useState("");
  const [primaryId, setPrimaryId] = useState("");
  const [backupEmail, setBackupEmail] = useState("");
  const [backupId, setBackupId] = useState("");
  const [showIds, setShowIds] = useState(false);
  const [over72h, setOver72h] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});
  const requestEpoch = useRef(0);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    const epoch = ++requestEpoch.current;
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const res = await client.rpc("corporate_get_company_recovery_accounts", { p_shop: company });
        if (!active || epoch !== requestEpoch.current) return;
        if (res.error || !res.data) {
          throw new Error(res.error?.message || "Recovery account settings unavailable.");
        }
        setDefaults(res.data as CompanyRecoveryDefaults);
      } catch (err) {
        if (!active || epoch !== requestEpoch.current) return;
        setError(err instanceof Error ? err.message : "Could not load recovery account settings.");
      } finally {
        if (active && epoch === requestEpoch.current) setLoading(false);
      }
    })();
    return () => {
      active = false;
      ++requestEpoch.current;
    };
  }, [client, company, canManage]);

  if (!canManage) return null;

  function validateForm() {
    const pEmail = primaryEmail.trim().toLowerCase();
    const bEmail = backupEmail.trim().toLowerCase();
    const pId = primaryId.trim();
    const bId = backupId.trim();
    const next: Record<string, boolean> = {
      primaryEmail: !EMAIL_RE.test(pEmail),
      primaryId: !ACCOUNT_ID_RE.test(pId),
      backupEmail: !EMAIL_RE.test(bEmail) || pEmail === bEmail,
      backupId: !ACCOUNT_ID_RE.test(bId) || pId === bId,
      confirmed: !confirmed,
    };
    setInvalidFields(next);
    if (next.primaryEmail) {
      setError("Enter a valid primary company recovery email address.");
      primaryEmailRef.current?.focus();
      return false;
    }
    if (next.primaryId) {
      setError("Enter the primary numeric Google Account ID (10 to 30 digits, no spaces or 'people/' prefix).");
      return false;
    }
    if (next.backupEmail) {
      setError("Enter a valid backup recovery email address that is different from the primary email.");
      return false;
    }
    if (next.backupId) {
      setError("Enter a backup numeric Google Account ID that is different from the primary ID.");
      return false;
    }
    if (next.confirmed) {
      setError("Confirm company ownership and secure off-platform password storage before saving.");
      return false;
    }
    return true;
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setNotice("");
    setError("");
    if (!validateForm()) return;
    setBusy(true);
    const epoch = ++requestEpoch.current;
    try {
      const res = await client.rpc("corporate_save_company_recovery_accounts", {
        p_shop: company,
        p_primary_email: primaryEmail.trim().toLowerCase(),
        p_primary_account_id: primaryId.trim(),
        p_backup_email: backupEmail.trim().toLowerCase(),
        p_backup_account_id: backupId.trim(),
        p_accounts_over_72h: over72h,
        p_confirmed: confirmed,
      });
      if (epoch !== requestEpoch.current) return;
      if (res.error || !res.data) throw new Error(res.error?.message || "Failed to save recovery defaults.");
      setDefaults(res.data as CompanyRecoveryDefaults);
      setPrimaryId("");
      setBackupId("");
      setPrimaryEmail("");
      setBackupEmail("");
      setOver72h(false);
      setConfirmed(false);
      setInvalidFields({});
      setNotice("Company recovery defaults saved. Full numeric IDs are stored privately and masked here.");
    } catch (err) {
      if (epoch === requestEpoch.current) {
        setError(err instanceof Error ? err.message : "Could not save company recovery defaults.");
      }
    } finally {
      if (epoch === requestEpoch.current) setBusy(false);
    }
  }

  async function handleClear() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const epoch = ++requestEpoch.current;
    try {
      const res = await client.rpc("corporate_clear_company_recovery_accounts", { p_shop: company });
      if (epoch !== requestEpoch.current) return;
      if (res.error || !res.data) throw new Error(res.error?.message || "Could not clear recovery defaults.");
      setDefaults(res.data as CompanyRecoveryDefaults);
      setNotice("Saved company recovery defaults cleared. Existing approved device policies are unchanged.");
    } catch (err) {
      if (epoch === requestEpoch.current) {
        setError(err instanceof Error ? err.message : "Could not clear recovery defaults.");
      }
    } finally {
      if (epoch === requestEpoch.current) setBusy(false);
    }
  }

  return (
    <section className="mdm-card recovery-setup-card" aria-labelledby={headingId}>
      <div className="mdm-card-head">
        <div>
          <h3 id={headingId}>Enterprise reset recovery accounts (EFRP)</h3>
          <p className="mdm-muted">
            Company-owned Android 11+ assets only. Stores reference email labels and numeric Google Account IDs —
            never passwords.
          </p>
        </div>
        <Badge tone={defaults?.configured ? (defaults.eligible_72h ? "success" : "warning") : "neutral"}>
          {loading
            ? "Checking"
            : defaults?.configured
              ? defaults.eligible_72h
                ? "Defaults ready"
                : "72h cooldown"
              : "Not configured"}
        </Badge>
      </div>

      <AlertBanner tone="info">
        Google&apos;s Enterprise Factory Reset Protection is free for Device Owner corporate phones. After an untrusted
        Recovery Mode reset, Android requires signing in with the email and password of one of these two company Google
        accounts. Store the actual passwords in your company password manager with 2-Step Verification enabled.
      </AlertBanner>

      <div role="status" aria-live="polite" className="recovery-status-live">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      </div>

      {defaults?.configured && (
        <div className="recovery-defaults-summary">
          <div className="recovery-account-row">
            <span>Primary recovery account</span>
            <strong>
              {defaults.primary_label} <span className="ds-mono">(ID ••••{defaults.primary_id_tail})</span>
            </strong>
          </div>
          <div className="recovery-account-row">
            <span>Backup recovery account</span>
            <strong>
              {defaults.backup_label} <span className="ds-mono">(ID ••••{defaults.backup_id_tail})</span>
            </strong>
          </div>
          <div className="mdm-card-meta-row">
            <span>
              72-hour readiness:{" "}
              <strong>{defaults.eligible_72h ? "Ready" : "Wait 72 hours after account creation"}</strong>
            </span>
            {defaults.updated_at && <span>Updated {formatDateTimeIST(defaults.updated_at)}</span>}
          </div>
          <div className="mdm-row">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void handleClear()}>
              Clear saved defaults
            </Button>
          </div>
        </div>
      )}

      <CorporateRecoveryGuide defaultOpen={!loading && !defaults?.configured} />

      <form
        className="recovery-form"
        aria-labelledby={headingId}
        noValidate
        onSubmit={(e) => void handleSave(e)}
      >
        <fieldset className="recovery-fieldset">
          <legend>{defaults?.configured ? "Replace company recovery accounts" : "Save company recovery accounts"}</legend>

          <div className="recovery-field-grid">
            <div className="recovery-field">
              <label htmlFor={`${formId}-p-email`}>Primary recovery email (label only) *</label>
              <span id={`${formId}-p-email-hint`} className="recovery-hint">
                Reference email only — used so approvers know which Google account this ID belongs to.
              </span>
              <input
                ref={primaryEmailRef}
                id={`${formId}-p-email`}
                name="primary_email"
                className="ds-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={invalidFields.primaryEmail ? "true" : "false"}
                aria-describedby={`${formId}-p-email-hint`}
                value={primaryEmail}
                onChange={(e) => {
                  setPrimaryEmail(e.target.value);
                  if (invalidFields.primaryEmail) setInvalidFields((prev) => ({ ...prev, primaryEmail: false }));
                }}
              />
            </div>

            <div className="recovery-field">
              <label htmlFor={`${formId}-p-id`}>Primary numeric Google Account ID *</label>
              <span id={`${formId}-p-id-hint`} className="recovery-hint">
                10–30 digits from People API <code>people/me</code> (not your email or password).
              </span>
              <input
                id={`${formId}-p-id`}
                name="primary_account_id"
                className="ds-input ds-mono"
                type={showIds ? "text" : "password"}
                inputMode="numeric"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                pattern="[1-9][0-9]{9,29}"
                required
                aria-invalid={invalidFields.primaryId ? "true" : "false"}
                aria-describedby={`${formId}-p-id-hint`}
                value={primaryId}
                onChange={(e) => {
                  setPrimaryId(e.target.value);
                  if (invalidFields.primaryId) setInvalidFields((prev) => ({ ...prev, primaryId: false }));
                }}
              />
            </div>

            <div className="recovery-field">
              <label htmlFor={`${formId}-b-email`}>Backup recovery email (label only) *</label>
              <span id={`${formId}-b-email-hint`} className="recovery-hint">
                Use a second company-controlled Google account so a single lockout cannot brick resets.
              </span>
              <input
                id={`${formId}-b-email`}
                name="backup_email"
                className="ds-input"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={invalidFields.backupEmail ? "true" : "false"}
                aria-describedby={`${formId}-b-email-hint`}
                value={backupEmail}
                onChange={(e) => {
                  setBackupEmail(e.target.value);
                  if (invalidFields.backupEmail) setInvalidFields((prev) => ({ ...prev, backupEmail: false }));
                }}
              />
            </div>

            <div className="recovery-field">
              <label htmlFor={`${formId}-b-id`}>Backup numeric Google Account ID *</label>
              <span id={`${formId}-b-id-hint`} className="recovery-hint">
                Must be different from the primary Google Account ID.
              </span>
              <input
                id={`${formId}-b-id`}
                name="backup_account_id"
                className="ds-input ds-mono"
                type={showIds ? "text" : "password"}
                inputMode="numeric"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                pattern="[1-9][0-9]{9,29}"
                required
                aria-invalid={invalidFields.backupId ? "true" : "false"}
                aria-describedby={`${formId}-b-id-hint`}
                value={backupId}
                onChange={(e) => {
                  setBackupId(e.target.value);
                  if (invalidFields.backupId) setInvalidFields((prev) => ({ ...prev, backupId: false }));
                }}
              />
            </div>
          </div>

          <div className="mdm-row">
            <Button
              type="button"
              variant="secondary"
              aria-pressed={showIds}
              onClick={() => setShowIds((prev) => !prev)}
            >
              {showIds ? "Hide account IDs" : "Show account IDs"}
            </Button>
          </div>

          <div className="recovery-check">
            <input
              id={`${formId}-72h`}
              name="over_72h"
              type="checkbox"
              checked={over72h}
              onChange={(e) => setOver72h(e.target.checked)}
            />
            <label htmlFor={`${formId}-72h`}>
              Both Google accounts were created more than 72 hours ago (required by Google before reset testing).
            </label>
          </div>

          <div className="recovery-check">
            <input
              id={`${formId}-confirm`}
              name="confirm_defaults"
              type="checkbox"
              required
              aria-invalid={invalidFields.confirmed ? "true" : "false"}
              checked={confirmed}
              onChange={(e) => {
                setConfirmed(e.target.checked);
                if (invalidFields.confirmed) setInvalidFields((prev) => ({ ...prev, confirmed: false }));
              }}
            />
            <label htmlFor={`${formId}-confirm`}>
              I confirm both accounts belong to this company, passwords &amp; 2FA recovery codes are stored securely
              outside this app, and individual devices still require second-owner MFA approval.
            </label>
          </div>

          <div className="mdm-row">
            <Button type="submit" variant="primary" disabled={busy} loading={busy}>
              Save company recovery defaults
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
