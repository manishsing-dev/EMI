import { lazy, Suspense, type FormEvent, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { NewSaleWizard, type RegistrationPrefill } from "../../modules/devices/pages/new-sale-wizard";
import {
  AgreementDetailsView,
  type AgreementDetailsViewProps,
} from "../../modules/agreements/pages/AgreementDetailsView";
import type { Row, Workspace } from "../../shared/types/model";
import { StandardModals } from "./StandardModals";

const Returns = lazy(() =>
  import("../../modules/finance/pages/returns").then((m) => ({ default: m.Returns })),
);

interface AppDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  modal: string;
  id: string;
  receipt: string;
  working: boolean;
  busy: boolean;
  error: string;
  owner: boolean;
  branch: string;
  branches: string[];
  today: string;
  workspace: Workspace;
  customers: Row[];
  devices: Row[];
  loans: Row[];
  stock: Row[];
  list: Row[];
  payments: Row[];
  alerts: Row[];
  current: Row | undefined;
  entry: Row | undefined;
  deviceRevision: number;
  registrationPrefill: RegistrationPrefill | undefined;
  setRegistrationPrefill: (p: RegistrationPrefill | undefined) => void;
  setSavingSale: (v: boolean) => void;
  setIssuedToken: (tok: string) => void;
  setLinkNotice: (msg: string) => void;
  setEnrollmentEdit: (v: boolean) => void;
  setShowSaleDevice: (v: boolean) => void;
  setSaleTab: (tab: "overview" | "payments" | "device" | "guarantors" | "customer" | "documents" | "actions" | "activity") => void;
  printButton: ReactNode;
  pick: (loanId: string) => void;
  show: (nextModal: string) => void;
  go: (pageIndex: number) => void;
  open: (loan: Row) => void;
  submit: (e: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
  onReload: () => Promise<void>;
  agreementProps: Omit<AgreementDetailsViewProps, "current" | "customers">;
}

export function AppDialog({
  dialogRef,
  modal,
  id,
  receipt,
  working,
  busy,
  error,
  owner,
  branch,
  branches,
  today,
  workspace,
  customers,
  devices,
  loans,
  stock,
  list,
  payments,
  alerts,
  current,
  entry,
  deviceRevision,
  registrationPrefill,
  setRegistrationPrefill,
  setSavingSale,
  setIssuedToken,
  setLinkNotice,
  setEnrollmentEdit,
  setShowSaleDevice,
  setSaleTab,
  printButton,
  pick,
  show,
  go,
  open,
  submit,
  onClose,
  onReload,
  agreementProps,
}: AppDialogProps) {
  return (
    <dialog
      ref={dialogRef}
      className={
        modal === "Agreement details"
          ? "wizard-dialog agreement-route-page"
          : modal === "New sale"
            ? "wizard-dialog asset-allocation-drawer"
            : undefined
      }
      aria-labelledby="heading"
      aria-busy={working}
      onCancel={(event) => {
        if (working) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
    >
      <div className="row">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {modal === "Agreement details" && (
            <button type="button" className="outline" disabled={working} onClick={onClose}>
              ← Back
            </button>
          )}
          <h2 id="heading">{modal === "Add customer" ? "Add Device User" : modal}</h2>
        </div>
        <button aria-label="Close" disabled={working} onClick={onClose}>
          <X />
        </button>
      </div>
      <small>
        {workspace.name}
        {workspace.signOut ? "" : " · Local simulation"}
      </small>
      {modal === "New sale" ? (
        <NewSaleWizard
          workspace={workspace}
          customers={customers}
          devices={devices}
          loans={loans}
          stock={stock}
          branches={branches}
          defaultBranch={branch || branches[0] || ""}
          today={today}
          onSaving={setSavingSale}
          registration={registrationPrefill}
          onCancel={() => {
            setRegistrationPrefill(undefined);
            show("");
          }}
          onCompleted={async (res) => {
            await onReload();
            setRegistrationPrefill(undefined);
            if (res.enrollmentToken) {
              setIssuedToken(res.enrollmentToken);
            } else {
              setIssuedToken("");
              setLinkNotice(
                res.saleType === "cash"
                  ? "Cash sale recorded cleanly without financing lock."
                  : "Sale saved. Issue an enrollment credential from the Device tab when ready.",
              );
            }
            setEnrollmentEdit(false);
            setShowSaleDevice(res.saleType !== "cash");
            setSaleTab(res.saleType === "cash" ? "overview" : "device");
            pick(res.agreementId);
            show("Agreement details");
          }}
        />
      ) : modal === "Return or replace device" && current && workspace.returns ? (
        <Suspense fallback={<p role="status">Loading return intake…</p>}>
          <Returns
            key={current.id}
            saleId={current.id}
            shopName={workspace.name}
            owner={owner}
            api={workspace.returns}
            loans={[current]}
            stock={stock}
            revision={deviceRevision}
            reload={onReload}
          />
        </Suspense>
      ) : (
        <form key={modal} onSubmit={submit}>
          <StandardModals
            modal={modal} id={id} receipt={receipt} busy={busy} owner={owner}
            branch={branch} branches={branches} workspace={workspace} customers={customers}
            list={list} payments={payments} alerts={alerts} current={current} entry={entry}
            printButton={printButton} pick={pick} show={show} go={go} open={open}
          />
          {modal === "Agreement details" && current && (
            <AgreementDetailsView current={current} customers={customers} {...agreementProps} />
          )}
          {error && <div role="alert">{error}</div>}
        </form>
      )}
    </dialog>
  );
}
