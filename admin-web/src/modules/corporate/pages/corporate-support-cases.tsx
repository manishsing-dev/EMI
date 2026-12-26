import { useEffect, useState, type FormEvent } from "react";
import { Headphones, MessageSquare, Send, ShieldCheck, X } from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  LoadingIndicator,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

type Case = {
  company_id: string;
  id: string;
  subject: string;
  state: string;
  updated_at: string;
};

type Message = { author_scope: string; body: string; sent_at: string };

export function CorporateSupportCases({
  client,
  company,
  platform = false,
}: {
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
      const result = await client.rpc("corporate_support_cases", {
        p_company: company ?? null,
        p_platform: platform,
      });
      if (!current) return;
      if (result.error) { setCases(null); setError("Could not load support cases. Check connection and access."); }
      else setCases(result.data);
    })();
    return () => {
      current = false;
    };
  }, [client, company, platform, revision]);

  useEffect(() => {
    let current = true;
    if (selected) {
      void (async () => {
        const result = await client.rpc("corporate_support_messages", {
          p_company: selected.company_id,
          p_case: selected.id,
          p_platform: platform,
        });
        if (current) {
          if (result.error) setError("Could not load the support conversation.");
          else setMessages(result.data);
        }
      })();
    }
    return () => {
      current = false;
    };
  }, [client, selected, platform, revision]);

  async function submit(event: FormEvent<HTMLFormElement>, existing?: Case) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const result = existing
        ? await client.rpc("corporate_reply_support_case", {
          p_company: existing.company_id,
          p_case: existing.id,
          p_body: fields.get("body"),
          p_platform: platform,
          p_resolve: fields.has("resolve"),
        })
        : await client.rpc("corporate_open_support_case", {
          p_company: company,
          p_subject: fields.get("subject"),
          p_body: fields.get("body"),
        });
      if (result.error) throw result.error;
      if (existing && fields.has("resolve")) {
        setSelected({ ...existing, state: "resolved" });
      }
      form.reset();
      setRevision((value) => value + 1);
    } catch {
      setError("Could not save the support request.");
    } finally {
      setBusy(false);
    }
  }

  if (!cases) return <section className="panel corp-card" aria-label="Support cases">{error ? <AlertBanner tone="danger">{error}</AlertBanner> : <LoadingIndicator label="Loading support cases…" />}</section>;

  return (
    <section className="panel corp-card corp-support-cases">
      <div className="corp-card-head">
        <div>
          <h2>
            <Headphones size={16} aria-hidden="true" />{" "}
            {platform ? "Platform support inbox" : "Help and support"}
          </h2>
          <p className="ds-caption">
            {platform
              ? "Respond to company escalations and request time-limited fleet diagnostics."
              : "Open a support case without sharing passwords, device tokens, or private employee data."}
          </p>
        </div>
        <Badge tone="neutral">{cases.length} cases</Badge>
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      {!platform && (
        <details className="corp-support-compose">
          <summary>Open a support case</summary>
          <form
            className="corp-subcard"
            onSubmit={(event) => void submit(event)}
          >
            <label className="ds-field">
              <span className="ds-label">Subject</span>
              <input
                className="ds-input"
                name="subject"
                minLength={5}
                maxLength={140}
                placeholder="Brief summary of the issue"
                required
              />
            </label>
            <label className="ds-field">
              <span className="ds-label">Support request</span>
              <textarea
                className="ds-textarea"
                name="body"
                minLength={5}
                maxLength={4000}
                placeholder="Describe what happened and any relevant asset reference IDs…"
                required
              />
            </label>
            <div className="ds-form-actions">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busy}
                leftIcon={<Send size={14} />}
              >
                Open support case
              </Button>
            </div>
          </form>
        </details>
      )}

      {cases.length === 0 ? (
        <EmptyState
          icon={<MessageSquare size={20} />}
          title="No support cases"
          description={
            platform
              ? "Active escalations from tenant companies will appear here."
              : "Your open and resolved support conversations will appear here."
          }
        />
      ) : (
        <div className="corp-case-list">
          {cases.map((item) => {
            const isSelected = selected?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isSelected}
                className={
                  isSelected ? "corp-case-item is-selected" : "corp-case-item"
                }
                onClick={() => {
                  setMessages([]);
                  setError("");
                  setSelected(item);
                }}
              >
                <span className="corp-case-icon"><MessageSquare size={18} aria-hidden="true" /></span>
                <div className="corp-case-item-copy">
                  <strong>{item.subject}</strong>
                  <span className="ds-caption ds-numeric">
                    Updated{" "}
                    {new Date(item.updated_at).toLocaleString("en-IN")}
                  </span>
                </div>
                <StatusBadge
                  status={item.state === "open" ? "Pending" : "Completed"}
                  label={item.state}
                />
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <article key={selected.id} className="corp-thread">
          <div className="corp-card-head">
            <div>
              <h3>{selected.subject}</h3>
              <StatusBadge
                status={selected.state === "open" ? "Pending" : "Completed"}
                label={selected.state}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<X size={14} />}
              onClick={() => setSelected(null)}
            >
              Close conversation
            </Button>
          </div>

          {selected.state === "open" && (
            <CaseDiagnostics
              client={client}
              ticket={selected}
              platform={platform}
              refresh={() => setRevision((value) => value + 1)}
            />
          )}

          <div className="corp-thread-messages">
            {messages.map((message, index) => {
              const isPlatform = message.author_scope === "platform";
              return (
                <div
                  key={message.sent_at + index}
                  className={
                    isPlatform
                      ? "corp-thread-msg is-platform"
                      : "corp-thread-msg"
                  }
                >
                  <div className="corp-thread-msg-head">
                    <strong>
                      {isPlatform ? "Safety Guard support" : "Company"}
                    </strong>
                    <time
                      className="ds-caption ds-numeric"
                      dateTime={message.sent_at}
                    >
                      {new Date(message.sent_at).toLocaleString("en-IN")}
                    </time>
                  </div>
                  <p className="corporate-message">{message.body}</p>
                </div>
              );
            })}
          </div>

          {selected.state === "open" && (
            <form
              className="u-stack-sm"
              onSubmit={(event) => void submit(event, selected)}
            >
              <label className="ds-field">
                <span className="ds-label">Reply</span>
                <textarea
                  className="ds-textarea"
                  name="body"
                  minLength={5}
                  maxLength={4000}
                  placeholder="Write your reply…"
                  required
                />
              </label>
              <label className="ds-check">
                <input name="resolve" type="checkbox" />
                <span>Mark this support case as resolved</span>
              </label>
              <div className="ds-form-actions">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busy}
                  leftIcon={<Send size={14} />}
                >
                  Send reply
                </Button>
              </div>
            </form>
          )}
        </article>
      )}
    </section>
  );
}

function CaseDiagnostics({
  client,
  ticket,
  platform,
  refresh,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  ticket: Case;
  platform: boolean;
  refresh: () => void;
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
      const { data, error } = await client.rpc("corporate_case_diagnostics", {
        p_company: ticket.company_id,
        p_case: ticket.id,
        p_action: action,
      });
      if (error) throw error;
      setMessage(
        action === "read"
          ? `Assets: ${data.assets} · Assigned: ${data.assigned} · Expired device credentials: ${data.expired}`
          : "Diagnostic access updated. See the conversation for details.",
      );
      refresh();
    } catch {
      setMessage(
        "Action unavailable. Check for an open case, a pending request, or an unexpired approval.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="corp-subcard">
      <summary>
        <ShieldCheck size={14} aria-hidden="true" /> Time-limited fleet
        diagnostics
      </summary>
      <p className="ds-caption">
        The requesting platform reviewer can read asset, assignment, and expired
        credential counts for 15 minutes after company approval. Each read is
        logged and resolving the case revokes access immediately.
      </p>
      <div className="mdm-row">
        {platform ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void run("request")}
            >
              Request diagnostics
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void run("read")}
            >
              View approved counts
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void run("grant")}
            >
              Approve for 15 minutes
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => void run("revoke")}
            >
              Deny or revoke access
            </Button>
          </>
        )}
      </div>
      {message && <AlertBanner tone="info">{message}</AlertBanner>}
    </details>
  );
}