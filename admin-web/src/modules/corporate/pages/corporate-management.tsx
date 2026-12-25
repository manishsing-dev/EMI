import { useEffect, useState, type FormEvent } from "react";
import type { connect } from "../../../shared/lib/hosted";

type Requests = {
  policy: {version: number; screen_capture_disabled: boolean; camera_disabled: boolean} | null;
  devices:number;
  apps: {confirmed:number; observed:number; last_seen:string|null; package_name: string; requested_action: string; requested_at: string}[];
};

export function CorporateManagement({ client, company }: {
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
      const response = await client.rpc("corporate_management_requests", { p_company: company });
      if (current && !response.error) setRequests(response.data);
    })();
    return () => { current = false; };
  }, [client, company]);

  async function submit(event: FormEvent<HTMLFormElement>, kind: "policy" | "app") {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = kind === "policy"
        ? await client.rpc("corporate_publish_device_policy", {
          p_company: company, p_disable_camera: fields.has("camera"), p_disable_screen_capture: fields.has("capture"),
        })
        : await client.rpc("corporate_request_managed_app_intent", {
          p_company: company, p_package: fields.get("package"), p_action: fields.get("action"),
        });
      if (result.error) throw result.error;
      const refresh = await client.rpc("corporate_management_requests", { p_company: company });
      if (refresh.error) throw refresh.error;
      setRequests(refresh.data);
      if (kind === "app") form.reset();
      setMessage(kind === "policy"
        ? "Desired policy published. Device application has not been verified."
        : "App request recorded. An authorized Android management provider is required to fulfill it.");
    } catch { setError("Could not save or reload the management request."); }
    finally { setBusy(false); }
  }
  if (!requests) return null;
  return <section className="panel">
    <h2>Device policy</h2>
    <p>{requests.policy ? "Desired version " + requests.policy.version : "No desired policy published."} Provider delivery and device verification are pending.</p>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <form key={requests.policy?.version ?? 0} onSubmit={event => void submit(event, "policy")}>
      <label><input type="checkbox" name="capture" defaultChecked={requests.policy?.screen_capture_disabled} /> Block screen capture</label>
      <label><input type="checkbox" name="camera" defaultChecked={requests.policy?.camera_disabled} /> Disable camera</label>
      <button disabled={busy}>Publish desired policy</button>
    </form>
    <h2>Managed app requests</h2>
    <form onSubmit={event => void submit(event, "app")}>
      <label>Android package <input name="package" maxLength={200} placeholder="com.example.workapp" required /></label>
      <label>Requested action <select name="action"><option value="install">Install</option><option value="remove">Remove</option></select></label>
      <button disabled={busy}>Record app request</button>
    </form>
    {requests.apps.length > 0 && <ul>{requests.apps.map(app =>
      <li key={app.package_name}>{app.package_name} · {app.requested_action} requested · {app.observed ? <>
        {app.confirmed} of {requests.devices} bound devices match · {app.observed - app.confirmed} differ · {requests.devices-app.observed} unconfirmed
        {app.last_seen && " · Last observation " + new Date(app.last_seen).toLocaleString()}
      </> : "Awaiting provider"}</li>)}</ul>}
  </section>;
}
