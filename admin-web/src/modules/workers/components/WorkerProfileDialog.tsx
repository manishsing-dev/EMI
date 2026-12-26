import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Camera, ChevronRight, FileText, Link2, Receipt, ShieldCheck, Smartphone, User, UserMinus, X } from "lucide-react";
import { Button, EmptyState, IconButton, StatusBadge, TabPanel, Tabs } from "../../../design-system";
import { KycFiles } from "../../documents/pages/documents";
import { date, money } from "../../../shared/components/charts";
import type { Row, Workspace } from "../../../shared/types/model";
import { initials, mask } from "../../../shell/constants";
import "./worker-profile.scss";

type ProfileTab = "details" | "photos" | "sales" | "payments";
type WorkerProfileDialogProps = {
  customer: Row;
  loans: Row[];
  ledger: Row[];
  owner: boolean;
  workspace: Workspace;
  onClose: () => void;
  onOpenLoan: (loan: Row) => void;
  onOpenSalesForCustomer: (name: string) => void;
  onOpenAction: (customerId: string, modal: string) => void;
  initialTab?: ProfileTab;
};

type PhotoLoader = NonNullable<NonNullable<Workspace["documents"]>["profilePhoto"]>;

function ProfileAvatar({ customer, load }: { customer: Row; load?: PhotoLoader }) {
  const [photo, setPhoto] = useState<{ id: string; loader: PhotoLoader; url: string } | null>(null);
  useEffect(() => {
    if (!load) return;
    let active = true;
    let objectUrl: string | undefined;
    void load(customer.id).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setPhoto({ id: customer.id, loader: load, url: objectUrl });
    }).catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [customer.id, load]);
  const url = photo && photo.id === customer.id && photo.loader === load ? photo.url : null;
  return (
    <span className="worker-profile-avatar" aria-hidden="true">
      {initials(customer.name)}
      {url && <img src={url} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
    </span>
  );
}

export function WorkerProfileDialog({
  customer,
  loans,
  ledger,
  owner,
  workspace,
  onClose,
  onOpenLoan,
  onOpenSalesForCustomer,
  onOpenAction,
  initialTab = "details",
}: WorkerProfileDialogProps) {
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabsId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      // When another dialog is opened by an action, do not steal its focus.
      if (document.activeElement === document.body) trigger?.focus({ preventScroll: true });
    };
  }, []);

  const personLoans = loans.filter(
    (l) => l.customer === customer.id || l.customer_id === customer.id,
  );
  const loanIds = new Set(personLoans.map((l) => l.id));
  const personPayments = ledger.filter((p) => loanIds.has(p.loan || p.agreement || p.agreement_id));
  const status = String(
    customer.tags?.at?.(-1) || (personLoans.length ? "Active" : "No agreement"),
  );
  const paidAmt = Number(customer.totalPaid || 0);
  const pendingAmt = Number(customer.outstanding || 0);
  const fields: { label: string; value: string; mono?: boolean; wide?: boolean }[] = [
    { label: "Full name", value: customer.name || "—" },
    { label: "Mobile number", value: customer.phone || mask(customer.phone) || "—", mono: true },
    { label: "Alternative mobile", value: customer.alt_phone || customer.altPhone || "—", mono: true },
    { label: "Email", value: customer.email || "—" },
    { label: "Occupation", value: customer.occupation || "—" },
    { label: "Branch", value: customer.branchName || customer.branch || "—" },
    { label: "Address", value: customer.address || "—", wide: true },
    { label: "Contact consent", value: "Recorded", wide: true },
    ...(customer.notes ? [{ label: "Notes", value: customer.notes, wide: true }] : []),
  ];
  return createPortal(
    <dialog
      ref={dialogRef}
      className="worker-profile-sheet worker-profile-dialog"
      aria-label={`${customer.name} profile`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <header className="worker-profile-hero">
        <span className="worker-profile-handle" aria-hidden="true" />
        <div className="worker-profile-hero-top">
          <span className="worker-profile-eyebrow">Device user profile</span>
          <StatusBadge status={status} />
          <IconButton ref={closeRef} label="Close profile" variant="outline" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </IconButton>
        </div>
        <div className="worker-profile-identity">
          <ProfileAvatar customer={customer} load={owner ? workspace.documents?.profilePhoto : undefined} />
          <div className="worker-profile-identity-copy">
            <h2>{customer.name}</h2>
            <p><span className="ds-mono">{mask(customer.phone)}</span>{customer.branchName ? ` · ${customer.branchName}` : ""}</p>
          </div>
        </div>
      </header>

      <div className="worker-profile-body">
        <div className="worker-profile-metrics" role="region" aria-label="Device user summary">
          <button type="button" className="worker-profile-metric" onClick={() => setTab("sales")}
            aria-label={`View sales: ${personLoans.length}`}>
            <span>Sales</span><strong className="ds-numeric">{personLoans.length}</strong>
          </button>
          <button type="button" className="worker-profile-metric" data-tone="success" onClick={() => setTab("payments")}
            aria-label={`View paid amounts: ${money(paidAmt)}`}>
            <span>Paid</span><strong className="ds-numeric">{money(paidAmt)}</strong>
          </button>
          <button type="button" className="worker-profile-metric" data-tone={pendingAmt > 0 ? (customer.tags?.includes("Overdue") ? "danger" : "warning") : "neutral"}
            onClick={() => setTab("sales")} aria-label={`View outstanding agreements: ${money(pendingAmt)}`}>
            <span>Pending</span><strong className="ds-numeric">{money(pendingAmt)}</strong>
          </button>
          <div className="worker-profile-metric">
            <span>Guarantees</span><strong className="ds-numeric">{Number(customer.guaranteeCount || 0)}</strong>
          </div>
        </div>

        <Tabs<ProfileTab>
          id={tabsId}
          className="worker-profile-tabs"
          label="Profile sections"
          active={tab}
          onChange={setTab}
          items={[
            { key: "details", label: "Details", icon: <User size={15} aria-hidden="true" /> },
            { key: "photos", label: "KYC", icon: <Camera size={15} aria-hidden="true" /> },
            { key: "sales", label: "Sales", icon: <FileText size={15} aria-hidden="true" />, count: personLoans.length },
            { key: "payments", label: "Payments", icon: <Receipt size={15} aria-hidden="true" />, count: personPayments.length },
          ]}
        />

        {tab === "details" && (
          <TabPanel tabsId={tabsId} tabKey={tab} active className="worker-profile-panel">
            <h3><User size={18} aria-hidden="true" /> Personal information</h3>
            <dl className="worker-profile-fields">
              {fields.map(({ label, value, mono, wide }) => (
                <div key={label} className={wide ? "worker-profile-field-wide" : undefined}>
                  <dt>{label}</dt>
                  <dd className={mono ? "ds-mono" : undefined}>{value}</dd>
                </div>
              ))}
            </dl>
        {owner && (workspace.linkCustomer || workspace.unlinkCustomer) && (
          <div className="worker-profile-actions">
            {workspace.linkCustomer && (
              <Button variant="outline" leftIcon={<Link2 size={15} />} onClick={() => {
                onClose();
                onOpenAction(customer.id, "Link customer account");
              }}>Link account</Button>
            )}
            {workspace.unlinkCustomer && (
              <Button variant="outline" leftIcon={<UserMinus size={15} />} onClick={() => {
                onClose();
                onOpenAction(customer.id, "Remove customer access");
              }}>Remove access</Button>
            )}
          </div>
        )}
          </TabPanel>
        )}

        {tab === "photos" && (
          <TabPanel tabsId={tabsId} tabKey={tab} active className="worker-profile-panel">
            <h3><ShieldCheck size={18} aria-hidden="true" /> Private photos & KYC</h3>
            {owner && workspace.documents ? (
              <div className="worker-profile-kyc"><KycFiles key={customer.id} customer={customer.id} api={workspace.documents} /></div>
            ) : (
              <EmptyState title="Owner access required" description="Only owners can view or upload private photos and KYC documents." icon={<ShieldCheck size={22} />} />
            )}
          </TabPanel>
        )}

        {tab === "sales" && (
          <TabPanel tabsId={tabsId} tabKey={tab} active className="worker-profile-panel">
            <div className="worker-profile-panel-heading">
              <h3>Sales & EMI agreements</h3>
              <Button variant="ghost" size="sm" rightIcon={<ArrowRight size={14} />} onClick={() => {
                onClose(); onOpenSalesForCustomer(customer.name);
              }}>View all</Button>
            </div>
            {personLoans.length === 0 ? (
              <EmptyState title="No sales recorded" description="No sales recorded for this device user yet." icon={<FileText size={22} />} />
            ) : (
              <ul className="worker-profile-data-list">
                {personLoans.map((l) => (
                  <li key={l.id} className="worker-profile-sale-item">
                    <button type="button" className="worker-profile-sale-row"
                      aria-label={`Open agreement for ${l.device?.model || l.model || "device"}`}
                      onClick={() => { onClose(); onOpenLoan(l); }}>
                      <span className="worker-profile-device-thumb" aria-hidden="true"><Smartphone size={30} strokeWidth={1.6} /></span>
                      <span className="worker-profile-sale-main">
                        <span className="worker-profile-record-heading">
                          <span className="worker-profile-record-title">
                            <strong>{l.device?.model || l.model || "Device"}</strong>
                            <small className="ds-mono">#{String(l.id).slice(0, 8)}</small>
                          </span>
                          <StatusBadge status={String(l.status || "Active")} />
                        </span>
                        <span className="worker-profile-sale-values">
                          <span><small>Next due</small><strong>{l.next?.day || l.nextDue ? date(l.next?.day || l.nextDue, true) : "—"}</strong></span>
                          <span><small>Balance</small><strong className="ds-numeric">{money(Number(l.outstanding ?? l.balance ?? 0))}</strong></span>
                        </span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="worker-profile-sale-chevron" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>
        )}

        {tab === "payments" && (
          <TabPanel tabsId={tabsId} tabKey={tab} active className="worker-profile-panel">
            <h3>Payment history</h3>
            {personPayments.length === 0 ? (
              <EmptyState title="No payments recorded" description="No payments recorded for this device user yet." icon={<Receipt size={22} />} />
            ) : (
              <ul className="worker-profile-data-list">
                {personPayments.map((p, idx) => (
                  <li key={p.id || idx}>
                    <div className="worker-profile-record-heading">
                      <div className="worker-profile-record-title">
                        <strong>{p.posted || p.day || p.date ? date(p.posted || p.day || p.date, true) : "—"}</strong>
                        <small className="ds-mono">{p.ref || p.reference || "—"}</small>
                      </div>
                      <strong className="ds-numeric">{money(Math.abs(Number(p.amount || 0)))}</strong>
                    </div>
                    <dl className="worker-profile-record-values"><div><dt>Method</dt><dd>{p.payment_mode || p.mode || p.method || "—"}</dd></div></dl>
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>
        )}
      </div>


    </dialog>,
    document.body,
  );
}
