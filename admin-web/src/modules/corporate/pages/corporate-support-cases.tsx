import { useEffect, useState, type FormEvent } from "react";
import type { connect } from "../../../shared/lib/hosted";

type Case = {company_id: string; id: string; subject: string; state: string; updated_at: string};
type Message = {author_scope: string; body: string; sent_at: string};

export function CorporateSupportCases({ client, company, platform = false }: {
  client: NonNullable<ReturnType<typeof connect>>;
  company?: string;
  platform?: boolean;
}) {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [selected, setSelected] = useState<Case | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_support_cases", { p_company: company ?? null, p_platform: platform });
      if (!current) return;
      if (result.error) setCases(null);
      else setCases(result.data);
    })();
    return () => { current = false; };
  }, [client, company, platform, revision]);
  useEffect(() => {
    let current = true;
    if (selected) void (async () => {
      const result = await client.rpc("corporate_support_messages", {
        p_company: selected.company_id, p_case: selected.id, p_platform: platform,
      });
      if (current) {
        if (result.error) setError("Could not load the support conversation.");
        else setMessages(result.data);
      }
    })();
    return () => { current = false; };
  }, [client, selected, platform, revision]);

  async function submit(event: FormEvent<HTMLFormElement>, existing?: Case) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const result = existing ? await client.rpc("corporate_reply_support_case", {
        p_company: existing.company_id, p_case: existing.id, p_body: fields.get("body"),
        p_platform: platform, p_resolve: fields.has("resolve"),
      }) : await client.rpc("corporate_open_support_case", {
        p_company: company, p_subject: fields.get("subject"), p_body: fields.get("body"),
      });
      if (result.error) throw result.error;
      if (existing && fields.has("resolve")) setSelected({ ...existing, state: "resolved" });
      form.reset();
      setRevision(value => value + 1);
    } catch { setError("Could not save the support request."); }
    finally { setBusy(false); }
  }
  if (!cases) return null;
  return <section className="panel">
    <h2>{platform ? "Platform support inbox" : "Help and support"}</h2>
    {error && <p role="alert">{error}</p>}
    {!platform && <form onSubmit={event => void submit(event)}>
      <p>Describe the issue without including passwords, device credentials, or employee private information.</p>
      <label>Subject <input name="subject" minLength={5} maxLength={140} required /></label>
      <label>Support request <textarea name="body" minLength={5} maxLength={4000} required /></label>
      <button disabled={busy}>Open support case</button>
    </form>}
    {!cases.length && <p>No support cases.</p>}
    {cases.length > 0 && <ul>{cases.map(item => <li key={item.id}>
      <button onClick={() => { setMessages([]); setError(""); setSelected(item); }}>{item.subject}</button> {item.state}
    </li>)}</ul>}
    {selected && <article key={selected.id}>
      <h3>{selected.subject}</h3>
      <button onClick={() => setSelected(null)}>Close conversation</button>
      {selected.state === "open" && <CaseDiagnostics client={client} ticket={selected} platform={platform}
        refresh={() => setRevision(value => value + 1)} />}
      {messages.map((message, index) => <div key={message.sent_at + index}>
        <p><strong>{message.author_scope === "platform" ? "Safety Guard support" : "Company"}</strong> · <time dateTime={message.sent_at}>{new Date(message.sent_at).toLocaleString()}</time></p>
        <p className="corporate-message">{message.body}</p>
      </div>)}
      {selected.state === "open" && <form onSubmit={event => void submit(event, selected)}>
        <label>Reply <textarea name="body" minLength={5} maxLength={4000} required /></label>
        <label><input name="resolve" type="checkbox" /> Resolve this case</label>
        <button disabled={busy}>Send reply</button>
      </form>}
    </article>}
  </section>;
}

function CaseDiagnostics({ client, ticket, platform, refresh }: {
  client: NonNullable<ReturnType<typeof connect>>; ticket: Case; platform: boolean; refresh: () => void;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 30000);
    return () => clearTimeout(timeout);
  }, [message]);
  async function run(action: "request" | "read" | "grant" | "revoke") {
    setBusy(true);
    setMessage("");
    try {
      const {data, error} = await client.rpc("corporate_case_diagnostics", {
        p_company: ticket.company_id, p_case: ticket.id, p_action: action,
      });
      if (error) throw error;
      setMessage(action === "read" ?
        "Assets " + data.assets + " · Assigned " + data.assigned + " · Expired device credentials " + data.expired :
        "Diagnostic access updated. See the conversation for details.");
      refresh();
    } catch {
      setMessage("Action unavailable. Check for an open case, a pending request or an unexpired approval.");
    } finally { setBusy(false); }
  }
  return <details>
    <summary>Time-limited fleet diagnostics</summary>
    <p>The requesting platform reviewer can read asset, assignment and expired credential counts for 15 minutes after company approval. Each read is logged. Resolving the case ends access.</p>
    {platform ? <>
      <button disabled={busy} onClick={() => void run("request")}>Request diagnostics</button>
      <button disabled={busy} onClick={() => void run("read")}>View approved counts</button>
    </> : <>
      <button disabled={busy} onClick={() => void run("grant")}>Approve pending request for 15 minutes</button>
      <button disabled={busy} onClick={() => void run("revoke")}>Deny or revoke access</button>
    </>}
    <p role="status">{message}</p>
  </details>
}
