import { useState, useEffect, useRef } from "react";
import { StatusBadge } from "../../../design-system";
import "../integrations.css";
type Targets = { firebase: string; merchant: string };
export type IntegrationApi = {
  targets: (values?: Targets) => Promise<Targets>;
  check: () => Promise<Targets & { auth: string }>;
  revoke: () => Promise<void>;
};
export function Integrations({ api }: { api: IntegrationApi }) {
  const [values, set] = useState<Targets>(),
    [result, show] = useState<Awaited<ReturnType<IntegrationApi["check"]>>>(),
    [busy, lock] = useState(false),
    [notice, say] = useState(""),
    [error, fail] = useState(""),
    [confirm, ask] = useState(false);
  const pending = useRef(false);
  async function run(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    fail("");
    say("");
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Request failed");
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  useEffect(() => {
    void run(async () => set(await api.targets()));
  }, [api]);
  return (
    <section className="integrations" aria-labelledby="connections-title">
      <h2 id="connections-title">Integrations & account security</h2>
      <p>
        Save public identifiers to check against server configuration. Changing
        these fields does not activate a provider. Enter credentials only in{" "}
        <a
          href="https://supabase.com/dashboard"
          target="_blank"
          rel="noreferrer"
        >
          Supabase → Edge Functions → Secrets
        </a>
        .
      </p>
      {values ? (
        <form
          key={JSON.stringify(values)}
          onChange={() => {
            show(undefined);
            say("");
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const next = {
              firebase: String(data.get("firebase")).trim(),
              merchant: values.merchant,
            };
            const probe =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "check";
            void run(async () => {
              show(undefined);
              if (
                next.firebase !== values.firebase ||
                next.merchant !== values.merchant
              )
                set(await api.targets(next));
              if (probe) {
                show(await api.check());
                say("Checked at " + new Date().toLocaleTimeString());
              } else say("Provider identifiers saved");
            });
          }}
        >
          <fieldset disabled={busy}>
            <div className="provider-list">
              <article className="provider-card">
                <div className="provider-card-head">
                  <h3>Firebase Cloud Messaging</h3>
                  <StatusBadge
                    status={result?.firebase ? "Active" : "Pending"}
                    label={result?.firebase || "Unchecked"}
                  />
                </div>
                <label>
                  Firebase project ID
                  <input
                    name="firebase"
                    defaultValue={values.firebase}
                    pattern="[a-z][a-z0-9\-]{4,28}[a-z0-9]"
                    maxLength={30}
                  />
                </label>
                <p className="provider-helper">
                  Open{" "}
                  <a
                    href="https://console.firebase.google.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Firebase project settings
                  </a>
                  . Configure the Android app, service account and push worker.
                </p>
              </article>
              <article className="provider-card">
                <div className="provider-card-head">
                  <h3>Razorpay</h3>
                  <StatusBadge status="Archived" label="Disabled" />
                </div>
                <p className="provider-helper">
                  Only the owner UPI QR is shown to customers.
                </p>
              </article>
              <article className="provider-card">
                <div className="provider-card-head">
                  <h3>SMS &amp; email</h3>
                  <StatusBadge
                    status={result?.auth ? "Active" : "Pending"}
                    label={result?.auth || "Unchecked"}
                  />
                </div>
                <p className="provider-helper">
                  In Supabase Authentication, configure Phone with your SMS
                  gateway and Email with custom SMTP. Verify your sender and
                  templates.
                </p>
              </article>
            </div>
            <div className="provider-actions">
              <button className="outline">Save identifiers</button>
              <button className="primary" value="check">
                Save &amp; test connections
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <button
          className="outline"
          disabled={busy}
          onClick={() => void run(async () => set(await api.targets()))}
        >
          Reload provider settings
        </button>
      )}
      <p>
        Device financing requires authorized provider onboarding. Commercial
        restrictions are disabled.
      </p>
      <details>
        <summary>Other signed-in devices</summary>
        <p>
          This revokes your other refresh tokens. Existing access tokens may
          work until expiry. This session stays open.
        </p>
        <label>
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => ask(e.target.checked)}
          />{" "}
          Sign me out of other sessions
        </label>
        <button
          className="outline"
          disabled={!confirm || busy}
          onClick={() =>
            void run(async () => {
              await api.revoke();
              ask(false);
              say("Other refresh tokens revoked");
            })
          }
        >
          Revoke other sessions
        </button>
      </details>
      <div role="status">{busy ? "Contacting server…" : notice}</div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
