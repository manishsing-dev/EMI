import { Button, Field, Input } from "../../../design-system";
import { AccessLayout, AppearanceSelect } from "../../auth/components/AccessLayout";
import { ShieldCheck, PanelLeft, LayoutDashboard, Users, Smartphone, Headphones, ClipboardCheck } from "lucide-react";
import { AllocationEditor, ComplianceReport, AssetHistory, FleetArchive, SeatRequests } from "./corporate-reports";
import { useEffect, useState, type FormEvent } from "react";
import { connect } from "../../../shared/lib/hosted";
import "../corporate-applications.css";
import { CompanySetup, downloadCorporateCsv } from "./corporate-setup";
import { CorporateManagement } from "./corporate-management";
import { CorporateBranding } from "./corporate-branding";
import { CorporatePlatform } from "./corporate-platform";
import { CorporateSupportCases } from "./corporate-support-cases";

type CompanyApplication = {
  id: string;
  display_name: string;
  legal_name: string;
  requested_seats: number;
  state: string;
  company_id: string | null;
};
type VerificationDetails = {
  industry: string;
  business_type: string;
  business_email: string;
  business_phone: string;
  business_address: string;
  registration_number: string;
  representative: string;
  use_case: string;
  estimated_employees: number;
  branch_count: number;
};

const statusLabel: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  additional_information_required: "More information required",
  approved: "Approved",
  rejected: "Rejected",
};

export function CorporateApplications({
  review,
  workspace,
  embedded = false,
}: {
  review: boolean;
  workspace: boolean;
  embedded?: boolean;
}) {
  const [client] = useState(() => connect());
  const [principal, setPrincipal] = useState("");
  const [initializing, setInitializing] = useState(true);
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setPrincipal(session?.user.id ?? "");
      setInitializing(false);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  if (!client) return <div className="panel">Safety Guard is unavailable until the backend is configured.</div>;
  if (embedded) {
    return (
      <div className="sa-embedded-review">
        {initializing ? (
          <p role="status">Loading applications…</p>
        ) : (
          <ApplicationSession
            key={principal}
            client={client}
            principal={principal}
            review={review}
            workspace={workspace}
            embedded={true}
          />
        )}
      </div>
    );
  }
  if (!principal) {
    return initializing ? (
      <AccessLayout title={workspace ? "Company workspace" : review ? "Company application review" : "Register your company"} company><p role="status">Checking your session…</p></AccessLayout>
    ) : (
      <ApplicationSession key={principal} client={client} principal={principal} review={review} workspace={workspace} embedded={false} />
    );
  }
  return (
    <main className="corporate-journey">
      <div className="guard-header">
        <div><span className="guard-brand"><ShieldCheck aria-hidden size={18} /> Safety Guard</span><h1>{workspace ? "Company workspace" : review ? "Company application review" : "Register your company"}</h1></div>
        <AppearanceSelect />
      </div>
      {initializing ? <p role="status">Opening Safety Guard…</p>
        : <ApplicationSession key={principal} client={client} principal={principal} review={review} workspace={workspace} embedded={false} />}
    </main>
  );
}

function ApplicationSession({ client, principal, review, workspace, embedded }: {
  client: NonNullable<ReturnType<typeof connect>>;
  principal: string;
  review: boolean;
  workspace: boolean;
  embedded: boolean;
}) {
  const [applications, setApplications] = useState<CompanyApplication[]>([]);
  const [activeFactor, setActiveFactor] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [loading, setLoading] = useState(Boolean(principal));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<CompanyApplication | null>(null);
  const [editingDetails, setEditingDetails] = useState<VerificationDetails | null>(null);
  const [reviewDetails, setReviewDetails] = useState<{id: string; details: VerificationDetails | null} | null>(null);
  const [signup, setSignup] = useState(false);
  const [showNewApplication, setShowNewApplication] = useState(false);

  async function listApplications() {
    const result = await client.rpc("corporate_list_applications", { p_review_queue: review });
    if (result.error) throw result.error;
    return result.data as CompanyApplication[];
  }

  useEffect(() => {
    if (!principal) return;
    let current = true;
    void (async () => {
      try {
        const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assurance.error) throw assurance.error;
        if (assurance.data.currentLevel !== "aal2") {
          const factors = await client.auth.mfa.listFactors();
          if (factors.error) throw factors.error;
          if (current) {
            setRequiresMfa(true);
            setActiveFactor(factors.data.totp[0]?.id ?? "");
          }
          return;
        }
        const applications = workspace ? [] : await listApplications();
        if (current) setApplications(applications);
      } catch {
        if (current) setError("Could not load applications. Check your sign-in and permissions.");
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => { current = false; };
  }, [client, principal, review, workspace]);

  async function act(task: () => Promise<void>) {
    setError("");
    setMessage("");
    setBusy(true);
    try { await task(); }
    catch { setError("The request could not be completed. Check your details and permissions, then try again."); }
    finally { setBusy(false); }
  }

  function form(event: FormEvent<HTMLFormElement>, task: (data: FormData) => Promise<void>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(() => task(data));
  }

  async function getVerification(application: CompanyApplication) {
    const result = await client.rpc("corporate_application_verification", { p_application: application.id });
    if (result.error) throw result.error;
    return result.data as VerificationDetails | null;
  }

  async function submitAccount(data: FormData) {
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    if (signup && password !== data.get("confirmation")) {
      setError("The passwords must match.");
      return;
    }
    const result = signup ? await client.auth.signUp({ email, password, options: { emailRedirectTo: location.href } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (signup && !result.data.session) setMessage("Check your work email for a verification link.");
  }

  if (!principal && !embedded) {
    const canCreate = !review && (!workspace || new URLSearchParams(location.search).has("invite"));
    return (
      <AccessLayout company title={workspace ? "Company workspace" : review ? "Company application review" : "Register your company"}
        description={signup ? "Create your administrator account to start the application." : "Sign in to start or continue your company application."}>
        <form onSubmit={event => form(event, submitAccount)}>
          <Field label="Work email" htmlFor="company-email"><Input id="company-email" name="email" type="email" autoComplete="email" required /></Field>
          <Field label="Password" htmlFor="company-password" description={signup ? "Use at least 12 characters." : undefined}>
            <Input id="company-password" name="password" type="password" minLength={signup ? 12 : 1} autoComplete={signup ? "new-password" : "current-password"} required />
          </Field>
          {signup && <Field label="Confirm password" htmlFor="company-confirmation"><Input id="company-confirmation" name="confirmation" type="password" minLength={12} autoComplete="new-password" required /></Field>}
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <Button type="submit" variant="brand" fullWidth loading={busy}>{signup ? "Create account" : "Sign in"}</Button>
        </form>
        {canCreate && <div className="access-alternative">
          <p>{signup ? "Already have an account?" : "New to Safety Guard?"}</p>
          <Button variant="outline" fullWidth disabled={busy} onClick={() => { setError(""); setMessage(""); setSignup(value => !value); }}>
            {signup ? "Use an existing account" : "Create a company administrator account"}
          </Button>
        </div>}
      </AccessLayout>
    );
  }

  return (
    <>
      {principal && !embedded && <button disabled={busy} onClick={() => void act(async () => {
        const result = await client.auth.signOut();
        if (result.error) throw result.error;
      })}>Sign out</button>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!principal ? (
        <form className="panel" onSubmit={event => form(event, submitAccount)}>
          <label>Work email <input name="email" type="email" autoComplete="email" required /></label>
          <label>Password <input name="password" type="password" minLength={signup ? 12 : 1}
            autoComplete={signup ? "new-password" : "current-password"} required /></label>
          {signup && <label>Confirm password <input name="confirmation" type="password" minLength={12} autoComplete="new-password" required /></label>}
          <button disabled={busy}>{signup ? "Create account" : "Sign in"}</button>
          {!review && (!workspace || new URLSearchParams(location.search).has("invite")) &&
            <button type="button" onClick={() => setSignup(value => !value)} disabled={busy}>
            {signup ? "Use an existing account" : "Create a company administrator account"}
          </button>}
        </form>
      ) : loading ? <p role="status">Loading applications…</p> : requiresMfa ? (
        <section className="panel">
          <h2>Verify with an authenticator</h2>
          {!activeFactor ? <button disabled={busy} onClick={() => void act(async () => {
            const result = await client.auth.mfa.enroll({ factorType: "totp" });
            if (result.error) throw result.error;
            setQrCode(result.data.totp.qr_code);
            setSetupKey(result.data.totp.secret);
            setActiveFactor(result.data.id);
          })}>Set up authenticator</button> : (
            <form onSubmit={event => form(event, async data => {
              const result = await client.auth.mfa.challengeAndVerify({
                factorId: activeFactor, code: String(data.get("code")),
              });
              if (result.error) throw result.error;
              setQrCode("");
              setSetupKey("");
              if (!workspace) setApplications(await listApplications());
              setRequiresMfa(false);
            })}>
              {qrCode && <div className="qr-frame"><img src={qrCode} alt="Authenticator setup QR code" width={180} height={180} /></div>}
              {setupKey && <div className="auth-setup-key">
                <span>Manual setup key <code>{setupKey}</code></span>
                <button type="button" className="outline" onClick={async () => {
                  try {
                    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
                    await navigator.clipboard.writeText(setupKey);
                    setMessage("Setup key copied.");
                  } catch {
                    setError("Could not copy the setup key. Copy it manually.");
                  }
                }}>
                  Copy setup key
                </button>
              </div>}
              <label>Authenticator code <input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required /></label>
              <button disabled={busy}>Verify</button>
            </form>
          )}
        </section>
      ) : workspace ? <CompanyAssetWorkspace client={client} /> : (
        <>
          {review && !embedded && <CorporatePlatform client={client} revision={applications.map(application => application.id + application.state).join(",")} />}
          {review && !embedded && <SeatRequests client={client} />}
          {review && !embedded && <CorporateSupportCases client={client} platform />}
          {!review && (applications.length === 0 || editing || showNewApplication) && <form className="panel company-application-form" key={editing?.id ?? "new"} onSubmit={event => form(event, async data => {
            const result = await client.rpc("corporate_submit_verified_company", {
              p_application: editing?.id ?? null,
              p_display_name: data.get("display"),
              p_legal_name: data.get("legal"),
              p_requested_seats: Number(data.get("seats")),
              p_company_owned: data.has("agreement:ownership"),
              p_details: {
                accepted_versions: Object.fromEntries([...data.entries()].filter(([key]) => key.startsWith("agreement:"))
                  .map(([key,version]) => [key.slice("agreement:".length),Number(version)])),
                industry: data.get("industry"), business_type: data.get("businessType"),
                email: data.get("businessEmail"), phone: data.get("phone"), address: data.get("address"),
                registration_number: data.get("registration"), representative: data.get("representative"),
                use_case: data.get("useCase"), employees: Number(data.get("employees")), branches: Number(data.get("branches")),
              },
            });
            if (result.error) throw result.error;
            setApplications(await listApplications());
            setEditing(null);
            setEditingDetails(null);
            setShowNewApplication(false);
            setMessage(`Application submitted. Reference ${result.data}`);
          })}>
            <h2>{editing ? "Update application" : "Company application"}</h2>
            <fieldset className="company-application-fields">
              <legend>Company identity</legend>
              <label>Legal name <input name="legal" defaultValue={editing?.legal_name} minLength={2} maxLength={200} required /></label>
              <label>Display name <input name="display" defaultValue={editing?.display_name} minLength={2} maxLength={120} required /></label>
              <label>Industry <input name="industry" minLength={2} maxLength={100} defaultValue={editingDetails?.industry} required /></label>
              <label>Business type <input name="businessType" minLength={2} maxLength={80} defaultValue={editingDetails?.business_type} required /></label>
              <label>Registration number, if applicable <input name="registration" maxLength={80} defaultValue={editingDetails?.registration_number} /></label>
              <label className="company-application-wide">Registered business address <textarea name="address" minLength={8} maxLength={400} defaultValue={editingDetails?.business_address} required /></label>
            </fieldset>
            <fieldset className="company-application-fields">
              <legend>Business contact</legend>
              <label>Authorized representative <input name="representative" minLength={2} maxLength={120} defaultValue={editingDetails?.representative} required /></label>
              <label>Business email <input name="businessEmail" type="email" maxLength={254} defaultValue={editingDetails?.business_email} required /></label>
              <label>Business phone <input name="phone" type="tel" minLength={7} maxLength={32} defaultValue={editingDetails?.business_phone} required /></label>
            </fieldset>
            <fieldset className="company-application-fields">
              <legend>Device rollout</legend>
              <label>Requested seats <input name="seats" type="number" defaultValue={editing?.requested_seats} min={1} max={100000} required /></label>
              <label>Estimated employees <input name="employees" type="number" min={1} max={1000000} defaultValue={editingDetails?.estimated_employees} required /></label>
              <label>Number of branches <input name="branches" type="number" min={1} max={10000} defaultValue={editingDetails?.branch_count} required /></label>
              <label className="company-application-wide">Intended business use <textarea name="useCase" minLength={10} maxLength={1000} defaultValue={editingDetails?.use_case} required /></label>
            </fieldset>
            <RegistrationDocuments client={client} />
            <Button type="submit" variant="brand" loading={busy}>{editing ? "Resubmit application" : "Submit application"}</Button>
          </form>}
          <section className="panel company-application-list">
            <h2>{review ? "Review queue" : "Your applications"}</h2>
            {!review && applications.length > 0 && !editing && !showNewApplication && (
              <Button variant="outline" onClick={() => setShowNewApplication(true)}>Start a company application</Button>
            )}
            {!applications.length && <p>No applications to display.</p>}
            {applications.map(application => (
              <article key={application.id}>
                <h3>{application.display_name}</h3>
                <p>{statusLabel[application.state] ?? application.state} · {application.requested_seats} requested seats</p>
                <p><small>{application.id}</small></p>
                <RegistrationDocuments client={client} application={application.id} />
                {!review && application.state === "approved" &&
                  <a href="?company=workspace">Open company workspace</a>}
                {review && application.company_id && <form className="sa-review-grid" onSubmit={event => form(event, async data => {
                  const term = data.get("term");
                  const allocation = {
                    p_company: application.company_id, p_seats: Number(data.get("seats")), p_reason: data.get("reason"),
                  };
                  const result = term === "custom"
                    ? await client.rpc("corporate_allocate_licenses", { ...allocation, p_expires_at: new Date(String(data.get("expires"))).toISOString() })
                    : await client.rpc("corporate_allocate_term", { ...allocation, p_term: term });
                  if (result.error) throw result.error;
                  setMessage("Licenses allocated.");
                })}>
                  <label>Seats <input name="seats" type="number" min={1} max={100000} required /></label>
                  <LicenseTerm />
                  <label>Reason <input name="reason" minLength={5} maxLength={500} required /></label>
                  <button className="primary" disabled={busy}>Allocate seats</button>
                </form>}
                {review && application.company_id && <AllocationEditor key={application.company_id + message} company={application.company_id} client={client} />}
                {!review && application.state === "additional_information_required" &&
                  <button disabled={busy} onClick={() => void act(async () => {
                    setEditingDetails(await getVerification(application));
                    setEditing(application);
                  })}>Update application</button>}
                {review && <button disabled={busy} onClick={() => void act(async () =>
                  setReviewDetails({ id: application.id, details: await getVerification(application) }))}>View verification details</button>}
                {reviewDetails?.id === application.id && (reviewDetails.details
                  ? <dl>
                    <dt>Industry and business type</dt><dd>{reviewDetails.details.industry} · {reviewDetails.details.business_type}</dd>
                    <dt>Business email and phone</dt><dd>{reviewDetails.details.business_email} · {reviewDetails.details.business_phone}</dd>
                    <dt>Registered address</dt><dd>{reviewDetails.details.business_address}</dd>
                    <dt>Registration number</dt><dd>{reviewDetails.details.registration_number || "Not provided"}</dd>
                    <dt>Representative</dt><dd>{reviewDetails.details.representative}</dd>
                    <dt>Business use</dt><dd>{reviewDetails.details.use_case}</dd>
                    <dt>Estimated employees and branches</dt><dd>{reviewDetails.details.estimated_employees} · {reviewDetails.details.branch_count}</dd>
                  </dl> : <p>This application has no supporting verification details.</p>)}
                {review && ["submitted", "under_review"].includes(application.state) && (
                  <form onSubmit={event => form(event, async data => {
                    const result = await client.rpc("corporate_review_company_application", {
                      p_application: application.id, p_state: data.get("decision"), p_reason: data.get("reason"),
                    });
                    if (result.error) throw result.error;
                    setApplications(await listApplications());
                  })}>
                    <label>Decision <select name="decision">
                      {application.state === "submitted" ? <option value="under_review">Start review</option> : <>
                        <option value="additional_information_required">Request more information</option>
                        <option value="approved">Approve company</option>
                        <option value="rejected">Reject application</option>
                      </>}
                    </select></label>
                    <label>Reason <input name="reason" minLength={5} maxLength={500} required /></label>
                    <button disabled={busy}>Save decision</button>
                  </form>
                )}
              </article>
            ))}
          </section>
        </>
      )}
    </>
  );
}

type CompanyClient = NonNullable<ReturnType<typeof connect>>;
type DirectoryPerson = {
  id: string; name: string; employee_code: string; active: boolean; unit_id: string | null;
  unit_name: string | null; phone: string | null; work_email: string | null; job_title: string | null;
};
type WorkspaceSummary = {
  scoped: boolean;
  report_read: boolean;
  viewers: {actor_id:string; email:string; directory_branch:string|null; directory_department:string|null}[];
  organization_manage: boolean;
  asset_read: boolean;
  asset_manage: boolean;
  employee_read: boolean;
  employee_manage: boolean;
  disclosure_manage: boolean;
  assets?: number;
  assigned?: number;
  enrolled?: number;
  pending_enrollment?: number;
  employees?: number;
};

function CompanyAssetWorkspace({ client }: { client: CompanyClient }) {
  const [companies, setCompanies] = useState<{company_id: string; company_name: string}[]>([]);
  const [company, setCompany] = useState("");
  const [status, setStatus] = useState("Loading companies…");
  const [invitation, setInvitation] = useState(() => new URLSearchParams(location.search).get("invite"));
  const [invitationError, setInvitationError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_list_workspaces");
      if (!current) return;
      if (result.error) return setStatus("Could not load your companies.");
      setCompanies(result.data);
      setCompany(result.data.length === 1 ? result.data[0].company_id : "");
      setStatus(result.data.length ? "" : "Your company will appear here after approval.");
    })();
    return () => { current = false; };
  }, [client, reload]);

  return <>
    {invitation && <button disabled={accepting} onClick={() => void (async () => {
      setAccepting(true);
      setInvitationError("");
      try {
        const result = await client.rpc("corporate_accept_invitation", { p_invitation: invitation });
        if (result.error) throw result.error;
        const url = new URL(location.href);
        url.searchParams.delete("invite");
        history.replaceState(null, "", url);
        setInvitation(null);
        setReload(value => value + 1);
      } catch {
        setInvitationError("This invitation is unavailable. Sign in with the invited work email or contact your company owner.");
      } finally { setAccepting(false); }
    })()}>Accept company invitation</button>}
    {invitationError && <p role="alert">{invitationError}</p>}
    {status && <p role="status">{status}</p>}
    {!!companies.length && <label>Company <select aria-label="Company" value={company} onChange={event => setCompany(event.target.value)}>
      <option value="">Select a company</option>
      {companies.map(item => <option key={item.company_id} value={item.company_id}>{item.company_name}</option>)}
    </select></label>}
    {company && <CompanyOverview key={company} client={client} company={company} />}
  </>;
}

function CompanyOverview({ client, company }: { client: CompanyClient; company: string }) {
  const [compact, setCompact] = useState(false);
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_workspace_context", { p_company: company });
      if (!current) return;
      if (result.error) {
        setSummary(null);
        setError("This workspace is unavailable.");
      } else {
        setSummary(result.data);
        setError("");
      }
    })();
    return () => { current = false; };
  }, [client, company, revision]);
  if (error) return <p role="alert">{error}</p>;
  if (!summary) return <p role="status" className="guard-loading">Loading workspace…</p>;
  const metrics = [
    ["Assets", summary.assets], ["Assigned", summary.assigned], ["Enrolled", summary.enrolled],
    ["Pending enrollment", summary.pending_enrollment], ["Employees", summary.employees],
  ].filter((metric): metric is [string, number] => typeof metric[1] === "number");
  return <div className="corporate-workspace-layout" data-collapsed={compact}>
    <nav className="corporate-workspace-nav" aria-label="Company pages">
      <button className="guard-toggle" aria-label={compact ? "Expand navigation" : "Collapse navigation"} aria-expanded={!compact} onClick={() => setCompact(!compact)}>
        <PanelLeft size={18} aria-hidden /><span>Collapse</span>
      </button>
      <a href="#company-overview" aria-label="Overview" title="Overview"><LayoutDashboard aria-hidden size={18}/><span>Overview</span></a>
      {summary.report_read && <a href="#company-compliance" title="Compliance" aria-label="Compliance"
        onClick={() => {const report = document.getElementById("company-compliance"); if (report instanceof HTMLDetailsElement) report.open=true;}}>
        <ClipboardCheck aria-hidden size={18}/><span>Compliance</span></a>}
      {(summary.scoped || summary.organization_manage || summary.employee_read || summary.disclosure_manage) &&
        <a href="#company-organization" title="Organization and people" aria-label="Organization and people"><Users size={18} aria-hidden/><span>Organization and people</span></a>}
      {summary.asset_read && <a href="#company-assets" title="Device inventory" aria-label="Device inventory"><Smartphone size={18} aria-hidden/><span>Device inventory</span></a>}
      {summary.organization_manage && <a href="#company-support" title="IT support settings" aria-label="IT support settings"><Headphones size={18} aria-hidden/><span>IT support settings</span></a>}
    </nav>
    <div className="corporate-workspace-content" id="company-overview">
    {!!metrics.length && <dl className="panel corporate-metrics">{metrics.map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {summary.report_read && <ComplianceReport client={client} company={company} revision={revision} />}
    {summary.report_read && <FleetArchive client={client} company={company} manage={summary.organization_manage} />}
    {summary.organization_manage && <SeatRequests client={client} company={company} />}
    <CompanySetup client={client} company={company} revision={revision} canManage={summary.organization_manage} />
    {(summary.scoped || summary.organization_manage || summary.employee_read || summary.disclosure_manage) &&
      <CompanyOrganization client={client} company={company} permissions={summary} onChange={() => setRevision(value => value + 1)} />}
    {summary.asset_read && <CompanyAssets client={client} company={company} canManage={summary.asset_manage}
      canAssign={summary.asset_manage && summary.employee_read}
      directoryRevision={revision} onChange={() => setRevision(value => value + 1)} />}
    <CompanySupport client={client} company={company} canManage={summary.organization_manage} revision={revision} />
    <CorporateBranding client={client} company={company} canManage={summary.organization_manage} />
    <CorporateManagement client={client} company={company} />
    <CorporateSupportCases client={client} company={company} />
    </div>
  </div>;
}

function CompanySupport({ client, company, canManage, revision }: {
  client: CompanyClient; company: string; canManage: boolean; revision: number;
}) {
  const [support, setSupport] = useState<{support_phone: string; return_message: string} | null>(null);
  const [events, setEvents] = useState<{id: string; action: string; occurred_at: string}[] | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    let current = true;
    void (async () => {
      const [settings, activity] = await Promise.all([
        client.rpc("corporate_company_support", { p_company: company }),
        client.rpc("corporate_recent_activity", { p_company: company }),
      ]);
      if (!current) return;
      if (!settings.error) setSupport(settings.data[0] ?? { support_phone: "", return_message: "" });
      if (!activity.error) setEvents(activity.data);
      else setEvents(null);
    })();
    return () => { current = false; };
  }, [client, company, revision, saved]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await client.rpc("corporate_save_support", {
        p_company: company, p_support_phone: data.get("phone"), p_return_message: data.get("message"),
      });
      if (result.error) throw result.error;
      setMessage("Support details saved.");
      setSaved(value => value + 1);
    } catch { setError("Could not save support details."); }
    finally { setBusy(false); }
  }

  return <>
    {canManage && support && <section className="panel" id="company-support">
      <h2>Company IT support</h2>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <form onSubmit={save}>
        <label>IT support phone <input name="phone" type="tel" maxLength={32} defaultValue={support.support_phone} /></label>
        <label>Asset return instructions <textarea name="message" minLength={3} maxLength={300}
          defaultValue={support.return_message} required /></label>
        <button disabled={busy}>Save support details</button>
      </form>
    </section>}
    {events && <section className="panel">
      <h2>Recent activity</h2>
      {events.length ? <ul>{events.map(event => <li key={event.id}>
        {event.action.replace(".", " · ")} · <time dateTime={event.occurred_at}>{new Date(event.occurred_at).toLocaleString()}</time>
      </li>)}</ul> : <p>No company activity recorded yet.</p>}
    </section>}
  </>;
}

function CompanyAssets({ client, company, canManage, canAssign, directoryRevision, onChange }: {
  client: CompanyClient; company: string; canManage: boolean; canAssign: boolean;
  directoryRevision: number; onChange: () => void;
}) {
  const [assets, setAssets] = useState<{id: string; asset_tag: string; display_name: string; assigned:boolean; employee_code:string|null; enrollment:string; branch_name:string|null}[]>([]);
  const [usage, setUsage] = useState<{allocated_seats:number; enrolled:number; reserved:number; monthly:number; annual:number; custom_seats:number; next_expiration:string|null} | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [assetState, setAssetState] = useState("all");
  const [assetSearch, setAssetSearch] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const pageSize = 25;
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [employees, setEmployees] = useState<{id: string; name: string; employee_code: string; active: boolean}[]>([]);
  const [assigneeQuery, setAssigneeQuery] = useState("");
  useEffect(() => {
    if (!canAssign) return;
    let current = true;
    void (async () => {
      setEmployees([]);
      const response = await client.rpc("corporate_search_employees", {
        p_company: company, p_query: assigneeQuery, p_status: "active", p_after: null,
      });
      if (!current) return;
      if (response.error) setError("Could not load eligible employees.");
      else setEmployees(response.data);
    })();
    return () => { current = false; };
  }, [client, company, canAssign, directoryRevision, assigneeQuery]);
  useEffect(() => {
    let current = true;
    setStatus("Loading inventory…");
    void (async () => {
      try {
        const inventory = await client.rpc("corporate_inventory_page", {
          p_company:company, p_query:assetSearch, p_state:assetState, p_after:before,
        });
        if (!current) return;
        if (inventory.error) throw inventory.error;
        setAssets(inventory.data.assets.slice(0, pageSize));
        setHasMore(inventory.data.assets.length > pageSize);
        setUsage(inventory.data.usage);
      } catch {
        if (current) setError("Could not load inventory and licenses.");
      } finally {
        if (current) setStatus("");
      }
    })();
    return () => { current = false; };
  }, [client, company, before, assetSearch, assetState, pageSize, revision]);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const result = await client.rpc("corporate_create_asset", {
        p_company: company, p_asset_tag: fields.get("tag"), p_display_name: fields.get("name"),
      });
      if (result.error) throw result.error;
      form.reset();
      setBefore(null);
      setRevision(value => value + 1);
      onChange();
    } catch {
      setError("Could not add the asset. Check your permissions and use a unique asset tag.");
    } finally { setBusy(false); }
  }

  async function manageAsset(event: FormEvent<HTMLFormElement>, asset: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const employee = fields.get("employee");
    if (intent !== "reserve" && intent !== "status" && !employee) return;
    setBusy(true);
    setError("");
    setActionMessage("");
    try {
      if (intent === "status") {
        const result = await client.rpc("corporate_asset_policy_status", { p_company: company, p_asset: asset });
        if (result.error) throw result.error;
        const status = result.data[0];
        setActionMessage(!status ? "No policy has been published."
          : status.outcome ? "Policy version " + status.desired_version + " · Provider reports " + status.outcome + "."
            : "Policy version " + status.desired_version + " · Awaiting provider verification.");
        return;
      }
      const result = intent === "reserve"
        ? await client.rpc("corporate_reserve_asset_enrollment", { p_company: company, p_asset: asset })
        : await client.rpc("corporate_change_asset_assignment", {
          p_company: company, p_asset: asset, p_employee: employee === "return" ? null : employee,
        });
      if (result.error) throw result.error;
      onChange();
      setRevision(value => value + 1);
      setActionMessage(intent === "reserve" ? "Seat reserved. Provider enrollment is still required." : "Asset assignment updated.");
    } catch { setError("The action failed. Check permissions, assignment details, or available seats."); }
    finally { setBusy(false); }
  }
  return <section className="panel" id="company-assets">
    <h2>Device inventory</h2>
    <form role="search" onSubmit={event => {
      event.preventDefault();
      setBefore(null);
      setAssetState(String(new FormData(event.currentTarget).get("state")));
      setAssetSearch(String(new FormData(event.currentTarget).get("assetSearch") ?? "").trim());
    }}>
      <label>Asset tag starts with <input name="assetSearch" type="search" maxLength={100} /></label>
      <small>Also searches device name, branch and authorized employee IDs by prefix.</small>
      <label>Inventory state <select name="state">
        <option value="all">All assets</option><option value="assigned">Assigned</option><option value="available">Unassigned</option>
        <option value="reserved">Reserved</option><option value="bound">Bound identity</option><option value="expired">Expired credential</option>
      </select></label>
      <button>Search inventory</button>
    </form>
    {canAssign && <form role="search" aria-label="Find assignees" onSubmit={event => {
      event.preventDefault();
      setAssigneeQuery(String(new FormData(event.currentTarget).get("assignee") ?? "").trim());
    }}>
      <label>Assignee name or ID starts with <input type="search" name="assignee" maxLength={120} /></label>
      <button>Filter assignment choices</button>
      {employees.length > 50 && <small>Showing the first 50 employees. Narrow your search to find others.</small>}
    </form>}
    {usage && <div aria-live="polite">
      <p>Allocated seats {usage.allocated_seats} · Enrolled {usage.enrolled} · Reserved {usage.reserved} · Available {Math.max(0, usage.allocated_seats - usage.enrolled - usage.reserved)}</p>
      {usage.allocated_seats < usage.enrolled + usage.reserved && <p role="alert">Usage exceeds active licenses. Contact your platform administrator.</p>}
      <p>Monthly {usage.monthly} · Annual {usage.annual} · Custom {usage.custom_seats}
        {usage.next_expiration && " · Next expiry " + new Date(usage.next_expiration).toLocaleString()}</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    {actionMessage && <p role="status">{actionMessage}</p>}
    {canManage && <form onSubmit={createAsset}>
      <label>Asset tag <input name="tag" maxLength={100} required /></label>
      <label>Device name <input name="name" maxLength={160} required /></label>
      <button disabled={busy}>Add asset</button>
    </form>}
    {status ? <p role="status">{status}</p> : assets.length ? <table>
      <thead><tr><th scope="col">Asset tag</th><th scope="col">Device name</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{assets.map(asset => <tr key={asset.id}><td>{asset.asset_tag}</td><td>{asset.display_name}
        <p>{asset.branch_name && asset.branch_name+" · "}{asset.enrollment} · {asset.assigned ? asset.employee_code ?? "Assigned" : "Unassigned"}</p>
        {canAssign && <AssetHistory client={client} company={company} asset={asset.id} revision={revision} />}</td>
        {canManage && <td><form onSubmit={event => void manageAsset(event, asset.id)}>
          {canAssign && <>
            <label>Employee for {asset.asset_tag}
              <select key={JSON.stringify([assigneeQuery, directoryRevision])} name="employee" defaultValue="" required>
                <option value="" disabled>Select an assignment action</option>
                <option value="return">Return to inventory</option>
                {employees.slice(0, 50).map(employee =>
                  <option key={employee.id} value={employee.id}>{employee.name} · {employee.employee_code}</option>)}
              </select>
            </label>
            <button value="assign" disabled={busy}>Save assignment</button>
          </>}
          <button value="reserve" formNoValidate disabled={busy}>Reserve enrollment seat</button>
          <button value="status" formNoValidate disabled={busy}>Check policy status</button>
        </form></td>}
      </tr>)}</tbody>
    </table> : <p>No assets on this page.</p>}
    {before && <button onClick={() => setBefore(null)}>First page</button>}
    {hasMore && <button onClick={() => setBefore(assets.at(-1)!.asset_tag)}>Next page</button>}
  </section>;
}

function CompanyOrganization({ client, company, permissions, onChange }: {
  client: CompanyClient; company: string; permissions: WorkspaceSummary; onChange: () => void;
}) {
  const [branches, setBranches] = useState<{id: string; name: string}[]>([]);
  const [departments, setDepartments] = useState<{id: string; branch_id: string; name: string}[]>([]);
  const [employees, setEmployees] = useState<DirectoryPerson[]>([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unit, setUnit] = useState("branch");
  const [directoryFilter, setDirectoryFilter] = useState({ query: "", unit: "", status: "all", after: null as string | null });
  const [moreEmployees, setMoreEmployees] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const [branchRows, departmentRows, directory] = await Promise.all([
        client.from("corporate_branches").select("id,name").eq("company_id", company).order("name").limit(100),
        client.from("corporate_departments").select("id,branch_id,name").eq("company_id", company).order("name").limit(100),
        (permissions.employee_read || permissions.scoped) ? client.rpc("corporate_people", {
          p_unit: directoryFilter.unit || null,
          p_company: company, p_query: directoryFilter.query, p_status: directoryFilter.status, p_after: directoryFilter.after,
        }) : { data: [], error: null },
      ]);
      if (!current) return;
      setBranches(branchRows.data ?? []);
      setDepartments(departmentRows.data ?? []);
      setEmployees((directory.data ?? []).slice(0, 50));
      setMoreEmployees((directory.data?.length ?? 0) > 50);
      if (directory.error) setError("Could not load the employee directory.");
      if (branchRows.error || departmentRows.error) setError("Could not load organization structure.");
    })();
    return () => { current = false; };
  }, [client, company, revision, permissions.employee_read, permissions.scoped, directoryFilter]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    save: (data: FormData) => PromiseLike<{error: unknown}>,
    success: string,
    failure = "Could not save. Check your permissions and the details you entered.",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await save(new FormData(form));
      if (result.error) throw result.error;
      if (!form.hasAttribute("data-retain")) form.reset();
      setRevision(value => value + 1);
      onChange();
      setMessage(success);
    } catch {
      setError(failure);
    } finally { setBusy(false); }
  }

  function departmentOptions() {
    return departments.map(d => <option key={d.id} value={d.id}>
      {branches.find(b => b.id === d.branch_id)?.name} / {d.name}
    </option>);
  }
  function profileFields(person?: DirectoryPerson) {
    return <>
      <label>Department <select name="unit" defaultValue={person?.unit_id ?? ""}>
        <option value="">Unassigned</option>
        {person?.unit_id && !departments.some(d => d.id === person.unit_id) &&
          <option value={person.unit_id}>{person.unit_name}</option>}
        {departmentOptions()}
      </select></label>
      <label>Job title <input name="title" defaultValue={person?.job_title ?? ""} maxLength={100} /></label>
      <label>Work email <input type="email" name="email" defaultValue={person?.work_email ?? ""} maxLength={254} /></label>
      <label>Work phone <input type="tel" name="phone" defaultValue={person?.phone ?? ""} maxLength={24} /></label>
    </>;
  }
  function saveProfile(fields: FormData, id: string | null) {
    return client.rpc("corporate_save_profile", {
      p_company: company, p_employee: id, p_name: fields.get("name"), p_employee_code: fields.get("code"),
      p_unit: fields.get("unit") || null, p_title: fields.get("title"), p_email: fields.get("email"), p_phone: fields.get("phone"),
    });
  }
  return <section className="panel" id="company-organization">
    <h2>{permissions.organization_manage ? "Organization setup" : "Company directory"}</h2>
    {permissions.viewers.length > 0 && <details>
      <summary>Viewer directory permissions</summary>
      <p>Viewers can see active employees in one branch or department. Contact details stay private.</p>
      {permissions.viewers.map(v => {
        const current = v.directory_branch || v.directory_department || "";
        return <form data-retain key={v.actor_id + current} onSubmit={event => void submit(event, fields => {
          const scope = String(fields.get("scope") ?? current);
          if (scope && ![...branches,...departments].some(unit => unit.id === scope)) throw new Error("Unavailable unit");
          return client.rpc("corporate_set_directory_scope", {
            p_company: company, p_member: v.actor_id,
            p_branch: branches.some(b => b.id === scope) ? scope : null,
            p_department: departments.some(d => d.id === scope) ? scope : null,
          });
        }, "Directory permission updated.")}>
          <label>{v.email}<select name="scope" defaultValue={current}>
            <option value="">No employee access</option>
            {current && ![...branches,...departments].some(u => u.id === current) &&
              <option value={current} disabled>Existing scope outside this list</option>}
            {branches.map(b => <option key={b.id} value={b.id}>Branch · {b.name}</option>)}
            {departmentOptions()}
          </select></label>
          <button disabled={busy}>Save directory permission</button>
        </form>;
      })}
    </details>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {permissions.organization_manage && <form onSubmit={event => void submit(event, fields => client.rpc("corporate_create_unit", {
      p_company: company, p_kind: unit, p_name: fields.get("name"), p_parent: fields.get("parent") || null,
    }), "Organization unit added.")}>
      <label>Unit <select value={unit} onChange={event => setUnit(event.target.value)}>
        <option value="branch">Branch</option><option value="department">Department</option><option value="team">Team</option>
      </select></label>
      {unit !== "branch" && <label>{unit === "department" ? "Branch" : "Department"}
        <select name="parent" key={unit} required defaultValue="">
          <option value="">Select a parent</option>
          {(unit === "department" ? branches : departments).map(parent =>
            <option key={parent.id} value={parent.id}>{parent.name}</option>)}
        </select>
      </label>}
      <label>Name <input name="name" maxLength={120} required /></label>
      <button disabled={busy}>Add unit</button>
    </form>}
    {(permissions.employee_read || permissions.scoped) && <>
      <h2>Employees</h2>
      <form role="search" aria-label="Search employees" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setDirectoryFilter({ unit: String(data.get("unit") ?? ""), query: String(data.get("query") ?? ""), status: String(data.get("status")), after: null });
      }}>
        <label>Name or employee ID starts with <input name="query" type="search" maxLength={120} /></label>
        <label>Filter by department <select name="unit"><option value="">All accessible departments</option>{departmentOptions()}</select></label>
        {!permissions.scoped && <label>Employee status <select name="status">
          <option value="all">All</option><option value="active">Active</option><option value="offboarded">Offboarded</option>
        </select></label>}
        <button>Search employees</button>
      </form>
    </>}
    {permissions.employee_manage && <form onSubmit={event => void submit(event, fields => saveProfile(fields, null), "Employee added.")}>
      <label>Full name <input name="name" minLength={2} maxLength={120} required /></label>
      <label>Employee ID <input name="code" maxLength={40} required /></label>
      {profileFields()}
      <button disabled={busy}>Add employee</button>
    </form>}
    {permissions.employee_manage && <details>
      <summary>Import employees</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const rows = String(new FormData(event.currentTarget).get("rows")).trim().split(/\r?\n/).map(line => {
          const [code, name, extra] = line.split("\t");
          return { code: code.trim(), name: extra === undefined ? name?.trim() : "" };
        });
        const invalid = rows.findIndex(row => !row.code || row.code.length > 40 || !row.name || row.name.length < 2 || row.name.length > 120);
        if (invalid >= 0 || rows.length > 100 || new Set(rows.map(row => row.code)).size !== rows.length) {
          setMessage("");
          setError(invalid >= 0 ? "Check row " + (invalid + 1) + ". Enter an ID (1–40 characters) and a name (2–120 characters)." : "Use up to 100 unique employee IDs.");
          return;
        }
        void submit(event, () => client.rpc("corporate_import_employees", { p_company: company, p_rows: rows }),
          "Imported " + rows.length + " employees.", "Import failed. Check for existing employee IDs and verify your permissions.");
      }}>
        <p>Copy up to 100 rows from a spreadsheet without headers. Existing IDs cancel the entire import.</p>
        <label>Employee IDs and names (tab-separated)<textarea name="rows" rows={5} maxLength={16500} required /></label>
        <button disabled={busy}>Import batch</button>
      </form>
    </details>}
    {permissions.employee_manage && employees.length > 0 && <button onClick={() => downloadCorporateCsv([
      ["Employee ID", "Name", "Status"],
      ...employees.map(employee => [employee.employee_code, employee.name, employee.active ? "Active" : "Offboarded"]),
    ], "safety-guard-employee-page.csv")}>Export current employee page</button>}
    {permissions.employee_manage && employees.some(e => e.active) && <details key={JSON.stringify(directoryFilter) + revision}>
      <summary>Offboard multiple employees</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const ids = new FormData(event.currentTarget).getAll("people");
        if (!ids.length) { setError("Select at least one active employee."); return; }
        void submit(event, () => client.rpc("corporate_offboard_batch", { p_company: company, p_ids: ids }),
          "Employees offboarded and assignments returned.");
      }}>
        {employees.filter(e => e.active).map(e => <label key={e.id}>
          <input type="checkbox" name="people" value={e.id} /> {e.employee_code} · {e.name}
        </label>)}
        <label><input type="checkbox" required /> End all selected assignments and mark these employees inactive</label>
        <button disabled={busy}>Offboard selected employees</button>
      </form>
    </details>}
    {employees.length > 0 && <ul>{employees.map(employee =>
      <li key={employee.id}>
        {employee.employee_code} · {employee.name} · {employee.active ? "Active" : "Offboarded"}
        {employee.job_title && " · " + employee.job_title}{employee.unit_name && " · " + employee.unit_name}
        {permissions.employee_manage && employee.active && <details>
          <summary>Manage {employee.name}</summary>
          <form data-retain key={JSON.stringify(employee)} onSubmit={event => void submit(event,
            fields => saveProfile(fields, employee.id), "Employee details updated.")}>
            <label>Full name <input name="name" minLength={2} maxLength={120} defaultValue={employee.name} required /></label>
            <label>Employee ID <input name="code" maxLength={40} defaultValue={employee.employee_code} required /></label>
            {profileFields(employee)}
            <button disabled={busy}>Save employee details</button>
          </form>
          <form onSubmit={event => void submit(event,
            () => client.rpc("corporate_offboard_employee", { p_company: company, p_employee: employee.id }),
            "Employee offboarded and active assignments returned.")}>
            <label><input type="checkbox" required /> Return this employee’s active asset assignments</label>
            <button disabled={busy}>Offboard employee</button>
          </form>
        </details>}
      </li>)}</ul>}
    {directoryFilter.after && <button onClick={() => setDirectoryFilter(filter => ({ ...filter, after: null }))}>First employee page</button>}
    {moreEmployees && <button onClick={() => setDirectoryFilter(filter => ({
      ...filter, after: employees.at(-1)!.employee_code,
    }))}>Next employee page</button>}
    {permissions.disclosure_manage && <form onSubmit={event => void submit(event, fields => client.rpc("corporate_publish_disclosure", {
      p_company: company, p_title: fields.get("title"), p_body: fields.get("body"),
    }), "Disclosure published.")}>
      <h2>Device disclosure</h2>
      <label>Title <input name="title" minLength={2} maxLength={160} required /></label>
      <label>Notice <textarea name="body" minLength={10} maxLength={20000} required /></label>
      <button disabled={busy}>Publish disclosure</button>
    </form>}
  </section>;
}

function LicenseTerm() {
  const [term, setTerm] = useState("custom");
  return <>
    <label>License term <select name="term" value={term} onChange={e => setTerm(e.target.value)}>
      <option value="custom">Custom expiration</option>
      <option value="monthly">One month</option>
      <option value="annual">One year</option>
    </select></label>
    {term === "custom" && <label>Expires <input name="expires" type="date" required /></label>}
    <small>Fixed terms start immediately. Custom dates expire at midnight UTC. No automatic renewal.</small>
  </>;
}

type RegistrationDocument = {kind:string; title:string; version:number; body:string};
function RegistrationDocuments({client,application}:{client:CompanyClient; application?:string}) {
  const [open,setOpen]=useState(!application);
  const [docs,setDocs]=useState<RegistrationDocument[]>([]);
  const [accepted,setAccepted]=useState("");
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!open) return;
    let current=true;
    setError("");
    void (async()=>{
      const response=application ? await client.rpc("corporate_agreement_receipt",{p_application:application})
        : await client.rpc("corporate_registration_documents");
      if(!current) return;
      if(response.error) setError("Registration documents unavailable.");
      else if(application && !response.data) setError("No acceptance receipt for this application.");
      else {
        setDocs(application ? response.data.documents : response.data);
        setAccepted(response.data?.accepted_at ?? "");
      }
    })();
    return ()=>{current=false;};
  },[open,application,client,retry]);
  const content=<>
    {error ? <p role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>Reload documents</button></p> :
      !docs.length ? <p role="status">Loading registration documents…</p> : null}
    {accepted && <p>Accepted {new Date(accepted).toLocaleString()}</p>}
    {docs.map(d=><div key={d.kind+d.version}>
      <strong>{d.title} · v{d.version}</strong>
      <p>{d.body}</p>
      {!application && <label><input name={"agreement:"+d.kind} value={d.version} type="checkbox" required /> I accept the {d.title}</label>}
    </div>)}
  </>;
  return application ? <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Agreement receipt</summary>{content}</details>
    : <fieldset className="guard-agreements"><legend>Registration agreements · staging only</legend>{content}</fieldset>;
}
