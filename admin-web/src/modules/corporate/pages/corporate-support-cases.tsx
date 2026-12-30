import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Headphones, MessageSquare, RefreshCw, Send, X } from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  LoadingIndicator,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import { CaseDiagnostics } from "../components/CaseDiagnostics";

import {
  parseSupportCases, parseSupportMessages, supportCaseKey,
  SUPPORT_CASE_LIMIT, SUPPORT_MESSAGE_LIMIT, type SupportCase as Case, type SupportMessage as Message,
} from "../lib/support-inbox";

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company?: string;
  platform?: boolean;
};

// Remount all case selections, drafts and local results on company/platform
// changes. Client identity is also part of the key so a replacement session
// cannot inherit the previous session's conversation.
const clientKeys = new WeakMap<object, number>();
let nextClientKey = 0;
export function CorporateSupportCases(props: Props) {
  let clientKey = clientKeys.get(props.client);
  if (clientKey === undefined) {
    clientKey = ++nextClientKey;
    clientKeys.set(props.client, clientKey);
  }
  return <ScopedSupportCases key={JSON.stringify([clientKey, props.company, !!props.platform])} {...props} />;
}

function ScopedSupportCases({ client, company, platform = false }: Props) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [threadRevision, setThreadRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listRequest = useMemo(() => ({client, company, platform, revision}), [client, company, platform, revision]);
  const [listResult, setListResult] = useState<{request: typeof listRequest; rows: Case[] | null} | null>(null);
  const listSettled = listResult?.request === listRequest;
  const cases = listSettled ? listResult.rows : null;
  const selected = cases?.find(item => supportCaseKey(item) === selectedKey) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    void (async () => {
      try {
        const result = await client.rpc("corporate_support_cases", {
          p_company: company ?? null, p_platform: platform,
        }).abortSignal(controller.signal);
        if (result.error) throw new Error("Unavailable");
        const rows = parseSupportCases(result.data, company, platform);
        if (current) {
          setListResult({request: listRequest, rows});
          setSelectedKey(old => rows.some(r => supportCaseKey(r) === old) ? old : null);
        }
      } catch {
        if (current) { setListResult({request: listRequest, rows: null}); setSelectedKey(null); }
      }
    })();
    return () => { current = false; controller.abort(); };
  }, [listRequest, client, company, platform]);

  const threadRequest = useMemo(() => ({ client, selected, platform, revision, threadRevision }),
    [client, selected, platform, revision, threadRevision]);
  const [threadResult, setThreadResult] = useState<{request: typeof threadRequest; rows: Message[] | null} | null>(null);
  const threadSettled = !!selected && threadResult?.request === threadRequest;
  const messages = threadSettled ? threadResult.rows : null;
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    let current = true;
    void (async () => {
      try {
        const result = await client.rpc("corporate_support_messages", {
          p_company: selected.company_id, p_case: selected.id, p_platform: platform,
        }).abortSignal(controller.signal);
        if (result.error) throw new Error("Unavailable");
        const rows = parseSupportMessages(result.data);
        if (current) setThreadResult({request: threadRequest, rows});
      } catch {
        if (current) setThreadResult({request: threadRequest, rows: null});
      }
    })();
    return () => { current = false; controller.abort(); };
  }, [threadRequest, client, selected, platform]);

  async function submit(event: FormEvent<HTMLFormElement>, existing?: Case) {
    event.preventDefault();
    if (busy || !cases || (existing && (!selected || supportCaseKey(existing) !== supportCaseKey(selected) || !messages))) return;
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
      form.reset();
      setRevision((value) => value + 1);
    } catch {
      setError("Could not save the support request.");
    } finally {
      setBusy(false);
    }
  }

  if (!cases) return <section className="panel corp-card" aria-label="Support cases">
    {listSettled ? <>
      <AlertBanner tone="danger">Could not load support cases. Check connection and access.</AlertBanner>
      <Button variant="outline" size="sm" onClick={() => setRevision(n => n + 1)}>Retry support cases</Button>
    </> : <LoadingIndicator label="Loading support cases…" />}
  </section>;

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
        <div className="u-stack-sm">
          <Badge tone="neutral">{cases.length} recent cases</Badge>
          <Button variant="outline" size="sm" disabled={busy} leftIcon={<RefreshCw size={14} />}
            onClick={() => { setError(""); setRevision(n => n + 1); }}>Refresh cases</Button>
        </div>
      </div>

      <p className="ds-caption">Showing up to {SUPPORT_CASE_LIMIT} most recently updated cases.</p>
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
            const key = supportCaseKey(item);
            const isSelected = selectedKey === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isSelected}
                className={
                  isSelected ? "corp-case-item is-selected" : "corp-case-item"
                }
                onClick={() => {
                  setError("");
                  setThreadRevision(n => n + 1);
                  setSelectedKey(key);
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
        <article key={supportCaseKey(selected)} className="corp-thread">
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
              onClick={() => setSelectedKey(null)}
            >
              Close conversation
            </Button>
          </div>

          {selected.state === "open" && messages !== null && (
            <CaseDiagnostics
              client={client}
              ticket={selected}
              platform={platform}
              refresh={() => setRevision((value) => value + 1)}
            />
          )}

          <div className="corp-thread-messages">
            {!threadSettled ? <LoadingIndicator label="Loading conversation…" /> : messages === null ? <>
              <AlertBanner tone="danger">Could not load the support conversation.</AlertBanner>
              <Button variant="outline" size="sm" onClick={() => setThreadRevision(n => n + 1)}>Retry conversation</Button>
            </> : messages.length === 0 ? <EmptyState title="No messages" description="There are no messages available for this case." /> : <>
            <p className="ds-caption">Showing {messages.length} recent messages (up to {SUPPORT_MESSAGE_LIMIT}).</p>
            {messages.slice().reverse().map((message, index) => {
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
            </>}
          </div>

          {selected.state === "open" && messages !== null && (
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

