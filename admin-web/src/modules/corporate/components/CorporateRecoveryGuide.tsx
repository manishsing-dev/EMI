/**
 * Inline, password-safe setup guide for Google Enterprise Factory Reset Protection (EFRP).
 * Uses native <details>/<summary> disclosure with no heading elements inside <summary>.
 */
export function CorporateRecoveryGuide({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <details className="recovery-guide" open={defaultOpen}>
      <summary>How to set up recovery email accounts &amp; find Google Account IDs</summary>
      <div className="recovery-guide-body">
        <p className="mdm-muted">
          <strong>Never enter Google passwords here.</strong> Android&apos;s free Enterprise Factory Reset Protection
          API accepts only numeric Google Account IDs (usually 21 digits). When a company phone is force-reset via
          Recovery Mode, Android asks for the <strong>email and password</strong> of one of those authorized Google accounts.
        </p>
        <ol className="recovery-guide-steps">
          <li>
            <strong>Create two dedicated company Google accounts</strong> (primary and backup — e.g.{" "}
            <code>frp-primary@yourcompany.com</code> and <code>frp-backup@yourcompany.com</code>). Turn on 2-Step
            Verification, store both passwords and backup codes in your company password manager, and keep recovery phone
            numbers under company control.
          </li>
          <li>
            <strong>Wait 72 hours for new accounts.</strong> Google notes that newly created Google accounts may not
            be accepted to unlock a factory-reset device for up to <strong>72 hours</strong>.
          </li>
          <li>
            <strong>Get each account&apos;s numeric Google Account ID</strong> using Google&apos;s official People API:{" "}
            <a
              href="https://developers.google.com/people/api/rest/v1/people/get"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Google People API Explorer
            </a>
            . Set <code>resourceName</code> to <code>people/me</code>, run <strong>Execute</strong>, sign in with the
            recovery Google account, and copy the digits after <code>people/</code> (for example,{" "}
            <code>109876543210987654321</code>). Repeat for the backup account.
          </li>
          <li>
            <strong>Verify device &amp; build requirements:</strong> Device Owner mode, Android 11+ (API 30+), Google
            Play Services installed, <strong>OEM unlocking disabled</strong> in Developer Options (OEM unlocking disables
            FRP), and a <code>corporateProductionRelease</code> build with explicit real-policy configuration.
          </li>
          <li>
            <strong>Test on one spare phone first:</strong> On fully managed devices, resetting from Settings does not
            trigger FRP. Always verify by wiping an owned spare handset through <strong>Android Recovery Mode</strong>{" "}
            and confirming only your recovery Google email/password can finish setup.
          </li>
        </ol>
      </div>
    </details>
  );
}
