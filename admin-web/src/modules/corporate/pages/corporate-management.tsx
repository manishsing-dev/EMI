import { useEffect, useState, type FormEvent } from "react";
import { Package, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  LoadingIndicator,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

type Requests = {
  policy: {
    version: number;
    screen_capture_disabled: boolean;
    camera_disabled: boolean;
  } | null;
  devices: number;
  apps: {
    confirmed: number;
    observed: number;
    last_seen: string | null;
    package_name: string;
    requested_action: string;
    requested_at: string;
  }[];
};

export function CorporateManagement({
  client,
  company,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
}) {
  const [requests, setRequests] = useState<Requests | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const response = await client.rpc("corporate_management_requests", {
        p_company: company,
      });
      if (current) {
        if (response.error) setError("Could not load management requests. Check connection and access.");
        else setRequests(response.data);
      }
    })();
    return () => {
      current = false;
    };
  }, [client, company]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "policy" | "app",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result =
        kind === "policy"
          ? await client.rpc("corporate_publish_device_policy", {
            p_company: company,
            p_disable_camera: fields.has("camera"),
            p_disable_screen_capture: fields.has("capture"),
          })
          : await client.rpc("corporate_request_managed_app_intent", {
            p_company: company,
            p_package: fields.get("package"),
            p_action: fields.get("action"),
          });
      if (result.error) throw result.error;
      const refresh = await client.rpc("corporate_management_requests", {
        p_company: company,
      });
      if (refresh.error) throw refresh.error;
      setRequests(refresh.data);
      if (kind === "app") form.reset();
      setMessage(
        kind === "policy"
          ? "Desired policy published. Device application has not been verified yet."
          : "App request recorded. An authorized Android management provider is required to fulfill it.",
      );
    } catch {
      setError("Could not save or reload the management request.");
    } finally {
      setBusy(false);
    }
  }

  if (!requests) return <section className="panel corp-card" aria-label="Device policy">{error ? <AlertBanner tone="danger">{error}</AlertBanner> : <LoadingIndicator label="Loading management requests…" />}</section>;

  return (
    <div className="u-stack-md">
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      <section className="panel corp-card">
        <div className="corp-card-head">
          <div>
            <h2>
              <ShieldCheck size={16} aria-hidden="true" /> Device policy
            </h2>
            <p className="ds-caption">
              {requests.policy
                ? `Desired policy version v${requests.policy.version} published. Provider delivery and device verification update asynchronously.`
                : "No desired policy published yet."}
            </p>
          </div>
          <Badge tone={requests.policy ? "info" : "neutral"}>
            {requests.policy ? `v${requests.policy.version}` : "Draft"}
          </Badge>
        </div>

        <form
          key={requests.policy?.version ?? 0}
          className="u-stack-md"
          onSubmit={(event) => void submit(event, "policy")}
        >
          <div className="mdm-toggle-grid">
            <label className="mdm-toggle-card">
              <input
                type="checkbox"
                name="capture"
                defaultChecked={requests.policy?.screen_capture_disabled}
              />
              <span>
                <strong>Block screen capture</strong>
                <small>Prevents screenshots and screen recording on managed handsets.</small>
              </span>
            </label>
            <label className="mdm-toggle-card">
              <input
                type="checkbox"
                name="camera"
                defaultChecked={requests.policy?.camera_disabled}
              />
              <span>
                <strong>Disable camera</strong>
                <small>Restricts device camera hardware across managed profiles.</small>
              </span>
            </label>
          </div>

          <div className="ds-form-actions">
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              Publish desired policy
            </Button>
          </div>
        </form>
      </section>

      <section className="panel corp-card">
        <div className="corp-card-head">
          <div>
            <h2>
              <Package size={16} aria-hidden="true" /> Managed app requests
            </h2>
            <p className="ds-caption">
              Record desired install or removal intents for bound Android devices ({requests.devices} bound).
            </p>
          </div>
        </div>

        <form
          className="sa-inline-form"
          onSubmit={(event) => void submit(event, "app")}
        >
          <label className="sa-field-reason">
            Android package
            <input
              className="ds-input ds-mono"
              name="package"
              maxLength={200}
              placeholder="com.example.workapp"
              required
            />
          </label>
          <label className="sa-field-compact">
            Action
            <select className="ds-select" name="action">
              <option value="install">Install</option>
              <option value="remove">Remove</option>
            </select>
          </label>
          <Button type="submit" variant="primary" size="sm" loading={busy}>
            Record app request
          </Button>
        </form>

        {requests.apps.length === 0 ? (
          <EmptyState
            icon={<Package size={20} />}
            title="No managed app intents yet"
            description="Add an Android package above to track install or removal rollout across bound devices."
          />
        ) : (
          <div className="guard-table">
            <table>
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Action</th>
                  <th>Rollout status</th>
                  <th>Last observed</th>
                </tr>
              </thead>
              <tbody>
                {requests.apps.map((app) => (
                  <tr key={app.package_name}>
                    <td>
                      <code className="ds-mono">{app.package_name}</code>
                    </td>
                    <td>
                      <Badge
                        tone={
                          app.requested_action === "remove" ? "danger" : "info"
                        }
                      >
                        {app.requested_action}
                      </Badge>
                    </td>
                    <td className="ds-numeric">
                      {app.observed ? (
                        <span>
                          <strong>{app.confirmed}</strong> / {requests.devices}{" "}
                          match · {app.observed - app.confirmed} differ ·{" "}
                          {requests.devices - app.observed} unconfirmed
                        </span>
                      ) : (
                        <Badge tone="warning">Awaiting provider</Badge>
                      )}
                    </td>
                    <td className="ds-caption ds-numeric">
                      {app.last_seen
                        ? new Date(app.last_seen).toLocaleString("en-IN")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}