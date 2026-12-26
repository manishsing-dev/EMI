import { useCallback, useId, useMemo, type ReactNode } from "react";
import { TabPanel } from "../../../design-system";
import "./agreement-workspace.scss";
import {
  buildProvisioningPayload,
  computeFinancialBreakdown,
  deriveEnrollmentLifecycle,
  type EnrollmentStatus,
} from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { ReleaseWizard } from "../../devices/pages/release-wizard";
import { VoidWizard } from "../../devices/pages/void-wizard";
import { AgreementActionsTab } from "../components/AgreementActionsTab";
import { AgreementActivityTab } from "../components/AgreementActivityTab";
import { AgreementCustomerTab } from "../components/AgreementCustomerTab";
import { AgreementDeviceTab } from "../components/AgreementDeviceTab";
import { AgreementDocumentsTab } from "../components/AgreementDocumentsTab";
import { AgreementGuarantorsTab } from "../components/AgreementGuarantorsTab";
import { AgreementHero, type SaleTab } from "../components/AgreementHero";
import { AgreementOverviewTab } from "../components/AgreementOverviewTab";
import { AgreementPaymentsTab } from "../components/AgreementPaymentsTab";
import {
  copyAgreementShareUrl,
  exportAgreementStatement,
} from "../lib/agreementHelpers";

export interface AgreementDetailsViewProps {
  current: Row;
  today: string;
  owner: boolean;
  clerk: boolean;
  hasSignOut: boolean;
  workspace: Workspace;
  customers: Row[];
  payments: Row[];
  inventoryIntegrationEnabled: boolean;
  deviceRevision: number;
  releaseShortcut: boolean;
  showSaleDevice: boolean;
  setShowSaleDevice: (v: boolean) => void;
  saleTab: SaleTab;
  setSaleTab: (tab: SaleTab) => void;
  paymentsView: "schedule" | "history";
  setPaymentsView: (view: "schedule" | "history") => void;
  releaseWizardOpen: boolean;
  setReleaseWizardOpen: (v: boolean) => void;
  voidWizardOpen: boolean;
  setVoidWizardOpen: (v: boolean) => void;
  linkNotice: string;
  setLinkNotice: (msg: string) => void;
  issuedToken: string;
  setIssuedToken: (tok: string) => void;
  shopProv: { apkDownloadUrl: string; apkSha256: string; apiBaseUrl: string };
  revealToken: boolean;
  setRevealToken: (updater: (v: boolean) => boolean) => void;
  enrollmentEdit: boolean;
  setEnrollmentEdit: (updater: (v: boolean) => boolean) => void;
  enrollmentStatusEdit: EnrollmentStatus;
  setEnrollmentStatusEdit: (st: EnrollmentStatus) => void;
  enrollmentNoteEdit: string;
  setEnrollmentNoteEdit: (note: string) => void;
  enrollmentBusy: boolean;
  setEnrollmentBusy: (v: boolean) => void;
  customerQr: { loan: string; code: string; expires: string } | null;
  setCustomerQr: (
    qr: { loan: string; code: string; expires: string } | null,
  ) => void;
  portalLink: string;
  setPortalLink: (link: string) => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  cancelOpen: boolean;
  setCancelOpen: (updater: (v: boolean) => boolean) => void;
  cancelReason: string;
  setCancelReason: (v: string) => void;
  plan: (items: Row[]) => ReactNode;
  printButton: ReactNode;
  pick: (loanId: string) => void;
  setReceipt: (receiptId: string) => void;
  show: (nextModal: string) => void;
  fail: (msg: string) => void;
  go: (pageIndex: number) => void;
  onSetSettingsTabData: () => void;
  onReload: () => Promise<void>;
  onDeviceChanged: () => void;
  onOpenAgreement: (loan: Row, modal?: string, tab?: SaleTab) => void;
}

export function AgreementDetailsView(p: AgreementDetailsViewProps) {
  const tabsId = useId();
  const {
    current,
    today,
    owner,
    clerk,
    workspace,
    payments,
    saleTab,
    setSaleTab,
    setShowSaleDevice,
    setPaymentsView,
    setReleaseWizardOpen,
    setVoidWizardOpen,
    show,
    pick,
    setReceipt,
    setLinkNotice,
    onReload,
    onDeviceChanged,
  } = p;

  const breakdown = useMemo(
    () => computeFinancialBreakdown(current),
    [current],
  );

  const lifecycle = useMemo(
    () =>
      deriveEnrollmentLifecycle({
        enrollmentStatus: current.enrollment_status,
        hasActiveToken: Boolean(current.has_active_token),
        tokenExpiresAt: current.enrollment_token_expires_at,
        hasHeartbeat:
          current.enrollment_status === "verified" ? undefined : false,
      }),
    [
      current.enrollment_status,
      current.has_active_token,
      current.enrollment_token_expires_at,
    ],
  );

  const persistedRef = String(
    current.enrollment_reference || current.id.slice(0, 8),
  );
  const activationCode = p.issuedToken ? `${current.id}:${p.issuedToken}` : "";

  const provPayload = useMemo(
    () =>
      p.issuedToken && p.shopProv.apkDownloadUrl && p.shopProv.apkSha256
        ? buildProvisioningPayload({
          ...p.shopProv,
          loanId: current.id,
          enrollmentToken: p.issuedToken,
          enrollmentReference: persistedRef,
        })
        : null,
    [p.issuedToken, p.shopProv, current.id, persistedRef],
  );

  const primaryQrValue = useMemo(
    () => (provPayload ? JSON.stringify(provPayload) : activationCode),
    [provPayload, activationCode],
  );

  const isAlreadyEnrolled =
    lifecycle.key === "verified" || lifecycle.key === "released";

  const handleSelectTab = useCallback(
    (key: SaleTab) => {
      setSaleTab(key);
      setReleaseWizardOpen(false);
      setVoidWizardOpen(false);
      if (key === "device") {
        setShowSaleDevice(true);
      }
    },
    [setSaleTab, setReleaseWizardOpen, setVoidWizardOpen, setShowSaleDevice],
  );

  const handleOpenReleaseWizard = useCallback(() => {
    setVoidWizardOpen(false);
    setReleaseWizardOpen(true);
  }, [setVoidWizardOpen, setReleaseWizardOpen]);

  const handleOpenVoidWizard = useCallback(() => {
    setReleaseWizardOpen(false);
    setVoidWizardOpen(true);
  }, [setReleaseWizardOpen, setVoidWizardOpen]);

  const handleWizardCompleted = useCallback(async () => {
    await onReload();
    onDeviceChanged();
  }, [onReload, onDeviceChanged]);

  const handleOpenReceipt = useCallback(
    (loanId: string, receiptId: string) => {
      pick(loanId);
      setReceipt(receiptId);
      show("Cash receipt");
    },
    [pick, setReceipt, show],
  );

  const handleReversePayment = useCallback(
    (loanId: string, receiptId: string) => {
      pick(loanId);
      setReceipt(receiptId);
      show("Reverse payment");
    },
    [pick, setReceipt, show],
  );

  const handleCollectPayment = useCallback(
    () => show("Record payment"),
    [show],
  );

  return (
    <div
      className="agreement-modal agreement-workspace"
      data-wizard-open={p.releaseWizardOpen || p.voidWizardOpen ? "true" : undefined}
    >
      <AgreementHero
        current={current}
        today={today}
        breakdown={breakdown}
        lifecycle={lifecycle}
        inventoryIntegrationEnabled={p.inventoryIntegrationEnabled}
        saleTab={saleTab}
        tabsId={tabsId}
        releaseWizardOpen={p.releaseWizardOpen}
        linkNotice={p.linkNotice}
        onSelectTab={handleSelectTab}
        onCollectPayment={handleCollectPayment}
      />

      {p.releaseWizardOpen ? (
        <section
          className="agreement-wizard-surface"
          aria-label="Device release wizard"
        >
          <ReleaseWizard
            loan={current}
            workspace={workspace}
            shopName={workspace.name}
            pendingRelease={current.release_status === "pending"}
            onClose={() => setReleaseWizardOpen(false)}
            onCompleted={handleWizardCompleted}
          />
        </section>
      ) : p.voidWizardOpen ? (
        <section
          className="agreement-wizard-surface is-danger"
          aria-label="Void agreement wizard"
        >
          <VoidWizard
            loan={current}
            workspace={workspace}
            inventoryIntegrationEnabled={p.inventoryIntegrationEnabled}
            onClose={() => setVoidWizardOpen(false)}
            onVoided={handleWizardCompleted}
          />
        </section>
      ) : (
        <TabPanel
          tabsId={tabsId}
          tabKey={saleTab}
          active
          className="agreement-section"
        >
          {saleTab === "overview" && (
            <AgreementOverviewTab
              current={current}
              breakdown={breakdown}
              lifecycle={lifecycle}
              onOpenDevice={() => handleSelectTab(current.sale_type === "cash" ? "device" : "enrollment")}
            />
          )}

          {saleTab === "payments" && (
            <AgreementPaymentsTab
              current={current}
              owner={owner}
              payments={payments}
              paymentsView={p.paymentsView}
              setPaymentsView={setPaymentsView}
              plan={p.plan}
              onCollectPayment={handleCollectPayment}
              onOpenReceipt={handleOpenReceipt}
              onReversePayment={handleReversePayment}
            />
          )}

          {(saleTab === "device" || saleTab === "enrollment") && (
            <AgreementDeviceTab
              mode={saleTab}
              current={current}
              clerk={clerk}
              owner={owner}
              showSaleDevice={p.showSaleDevice}
              workspace={workspace}
              deviceRevision={p.deviceRevision}
              releaseShortcut={p.releaseShortcut}
              today={today}
              lifecycle={lifecycle}
              enrollmentEdit={p.enrollmentEdit}
              setEnrollmentEdit={p.setEnrollmentEdit}
              enrollmentStatusEdit={p.enrollmentStatusEdit}
              setEnrollmentStatusEdit={p.setEnrollmentStatusEdit}
              enrollmentNoteEdit={p.enrollmentNoteEdit}
              setEnrollmentNoteEdit={p.setEnrollmentNoteEdit}
              enrollmentBusy={p.enrollmentBusy}
              setEnrollmentBusy={p.setEnrollmentBusy}
              primaryQrValue={primaryQrValue}
              provPayload={provPayload}
              issuedToken={p.issuedToken}
              activationCode={activationCode}
              persistedRef={persistedRef}
              isAlreadyEnrolled={isAlreadyEnrolled}
              revealToken={p.revealToken}
              setRevealToken={p.setRevealToken}
              customerQr={p.customerQr}
              setCustomerQr={p.setCustomerQr}
              portalLink={p.portalLink}
              setPortalLink={p.setPortalLink}
              setIssuedToken={p.setIssuedToken}
              setLinkNotice={setLinkNotice}
              fail={p.fail}
              onReload={onReload}
              onOpenAgreement={p.onOpenAgreement}
              onOpenReleaseWizard={handleOpenReleaseWizard}
            />
          )}

          {saleTab === "guarantors" && (
            <AgreementGuarantorsTab
              current={current}
              owner={owner}
              clerk={clerk}
              customers={p.customers}
              workspace={workspace}
              onReload={onReload}
              onNotice={setLinkNotice}
              onError={p.fail}
            />
          )}

          {saleTab === "documents" && (
            <AgreementDocumentsTab
              current={current}
              owner={owner}
              workspace={workspace}
              onOpenReceipt={handleOpenReceipt}
            />
          )}

          {saleTab === "customer" && (
            <AgreementCustomerTab
              current={current}
              clerk={clerk}
              owner={owner}
              workspace={workspace}
              onManageGuarantor={() => handleSelectTab("guarantors")}
            />
          )}

          {saleTab === "actions" && (
            <AgreementActionsTab
              current={current}
              owner={owner}
              clerk={clerk}
              hasSignOut={p.hasSignOut}
              workspace={workspace}
              lifecycle={lifecycle}
              printButton={p.printButton}
              busy={p.busy}
              setBusy={p.setBusy}
              cancelOpen={p.cancelOpen}
              setCancelOpen={p.setCancelOpen}
              cancelReason={p.cancelReason}
              setCancelReason={p.setCancelReason}
              setLinkNotice={setLinkNotice}
              fail={p.fail}
              onReload={onReload}
              onCollectPayment={handleCollectPayment}
              onOpenPaymentHistory={() => {
                handleSelectTab("payments");
                setPaymentsView("history");
              }}
              onExportStatement={() => exportAgreementStatement(current, today)}
              onShareAgreementUrl={() =>
                copyAgreementShareUrl(current.id, saleTab, setLinkNotice)
              }
              onOpenDeviceTab={() => handleSelectTab("device")}
              onOpenEnrollmentTab={() => handleSelectTab("enrollment")}
              onOpenReleaseWizard={handleOpenReleaseWizard}
              onOpenReturnModal={() => show("Return or replace device")}
              onManageGuarantor={() => handleSelectTab("guarantors")}
              onOpenSignedHandover={() => show("Signed handover")}
              onOpenCustomerTab={() => handleSelectTab("customer")}
              onOpenDispute={() => show("Open dispute")}
              onOpenActivityTab={() => handleSelectTab("activity")}
              onOpenDeviceReturn={() => show("Record device return")}
              onOpenVoidWizard={handleOpenVoidWizard}
              onOpenDataManagement={p.onSetSettingsTabData}
            />
          )}

          {saleTab === "activity" && (
            <AgreementActivityTab
              current={current}
              owner={owner}
              workspace={workspace}
              onResolveDispute={(caseId) => {
                setReceipt(caseId);
                show("Resolve dispute");
              }}
            />
          )}
        </TabPanel>
      )}
    </div>
  );
}
// import { useId, type ReactNode } from "react";
// import { TabPanel } from "../../../design-system";
// import {
//   buildProvisioningPayload,
//   computeFinancialBreakdown,
//   deriveEnrollmentLifecycle,
//   type EnrollmentStatus,
// } from "../../../shared/lib/sale-utils";
// import type { Row, Workspace } from "../../../shared/types/model";
// import { ReleaseWizard } from "../../devices/pages/release-wizard";
// import { VoidWizard } from "../../devices/pages/void-wizard";
// import { AgreementActionsTab } from "../components/AgreementActionsTab";
// import { AgreementActivityTab } from "../components/AgreementActivityTab";
// import { AgreementCustomerTab } from "../components/AgreementCustomerTab";
// import { AgreementDeviceTab } from "../components/AgreementDeviceTab";
// import { AgreementDocumentsTab } from "../components/AgreementDocumentsTab";
// import { AgreementGuarantorsTab } from "../components/AgreementGuarantorsTab";
// import { AgreementHero, type SaleTab } from "../components/AgreementHero";
// import { AgreementOverviewTab } from "../components/AgreementOverviewTab";
// import { AgreementPaymentsTab } from "../components/AgreementPaymentsTab";
// import { copyAgreementShareUrl, exportAgreementStatement } from "../lib/agreementHelpers";

// export interface AgreementDetailsViewProps {
//   current: Row;
//   today: string;
//   owner: boolean;
//   clerk: boolean;
//   hasSignOut: boolean;
//   workspace: Workspace;
//   customers: Row[];
//   payments: Row[];
//   inventoryIntegrationEnabled: boolean;
//   deviceRevision: number;
//   releaseShortcut: boolean;
//   showSaleDevice: boolean;
//   setShowSaleDevice: (v: boolean) => void;
//   saleTab: SaleTab;
//   setSaleTab: (tab: SaleTab) => void;
//   paymentsView: "schedule" | "history";
//   setPaymentsView: (view: "schedule" | "history") => void;
//   releaseWizardOpen: boolean;
//   setReleaseWizardOpen: (v: boolean) => void;
//   voidWizardOpen: boolean;
//   setVoidWizardOpen: (v: boolean) => void;
//   linkNotice: string;
//   setLinkNotice: (msg: string) => void;
//   issuedToken: string;
//   setIssuedToken: (tok: string) => void;
//   shopProv: { apkDownloadUrl: string; apkSha256: string; apiBaseUrl: string };
//   revealToken: boolean;
//   setRevealToken: (updater: (v: boolean) => boolean) => void;
//   enrollmentEdit: boolean;
//   setEnrollmentEdit: (updater: (v: boolean) => boolean) => void;
//   enrollmentStatusEdit: EnrollmentStatus;
//   setEnrollmentStatusEdit: (st: EnrollmentStatus) => void;
//   enrollmentNoteEdit: string;
//   setEnrollmentNoteEdit: (note: string) => void;
//   enrollmentBusy: boolean;
//   setEnrollmentBusy: (v: boolean) => void;
//   customerQr: { loan: string; code: string; expires: string } | null;
//   setCustomerQr: (qr: { loan: string; code: string; expires: string } | null) => void;
//   portalLink: string;
//   setPortalLink: (link: string) => void;
//   busy: boolean;
//   setBusy: (v: boolean) => void;
//   cancelOpen: boolean;
//   setCancelOpen: (updater: (v: boolean) => boolean) => void;
//   cancelReason: string;
//   setCancelReason: (v: string) => void;
//   plan: (items: Row[]) => ReactNode;
//   printButton: ReactNode;
//   pick: (loanId: string) => void;
//   setReceipt: (receiptId: string) => void;
//   show: (nextModal: string) => void;
//   fail: (msg: string) => void;
//   go: (pageIndex: number) => void;
//   onSetSettingsTabData: () => void;
//   onReload: () => Promise<void>;
//   onDeviceChanged: () => void;
//   onOpenAgreement: (loan: Row, modal?: string, tab?: SaleTab) => void;
// }

// export function AgreementDetailsView(p: AgreementDetailsViewProps) {
//   const tabsId = useId();
//   const { current, today, owner, clerk, workspace, payments, saleTab, setSaleTab, setPaymentsView, show, pick, setReceipt, go, setLinkNotice, onReload, onDeviceChanged } = p;
//   const breakdown = computeFinancialBreakdown(current);
//   const lifecycle = deriveEnrollmentLifecycle({
//     enrollmentStatus: current.enrollment_status,
//     hasActiveToken: Boolean(current.has_active_token),
//     tokenExpiresAt: current.enrollment_token_expires_at,
//     hasHeartbeat: current.enrollment_status === "verified" ? undefined : false,
//   });
//   const persistedRef = String(current.enrollment_reference || current.id.slice(0, 8));
//   const activationCode = p.issuedToken ? `${current.id}:${p.issuedToken}` : "";
//   const provPayload =
//     p.issuedToken && p.shopProv.apkDownloadUrl && p.shopProv.apkSha256
//       ? buildProvisioningPayload({ ...p.shopProv, loanId: current.id, enrollmentToken: p.issuedToken, enrollmentReference: persistedRef })
//       : null;
//   const primaryQrValue = provPayload ? JSON.stringify(provPayload) : activationCode;
//   const isAlreadyEnrolled = lifecycle.key === "verified" || lifecycle.key === "released";

//   return (
//     <div className="agreement-modal">
//       <AgreementHero
//         current={current} today={today} breakdown={breakdown} lifecycle={lifecycle}
//         inventoryIntegrationEnabled={p.inventoryIntegrationEnabled} saleTab={saleTab}
//         tabsId={tabsId}
//         releaseWizardOpen={p.releaseWizardOpen} linkNotice={p.linkNotice}
//         onSelectTab={(key) => { setSaleTab(key); p.setReleaseWizardOpen(false); if (key === "device") p.setShowSaleDevice(true); }}
//         onCollectPayment={() => show("Record payment")}
//       />

//       {p.releaseWizardOpen ? (
//         <ReleaseWizard
//           loan={current} workspace={workspace} shopName={workspace.name}
//           pendingRelease={current.release_status === "pending"}
//           onClose={() => p.setReleaseWizardOpen(false)}
//           onCompleted={async () => { await onReload(); onDeviceChanged(); }}
//         />
//       ) : p.voidWizardOpen ? (
//         <VoidWizard
//           loan={current} workspace={workspace} inventoryIntegrationEnabled={p.inventoryIntegrationEnabled}
//           onClose={() => p.setVoidWizardOpen(false)}
//           onVoided={async () => { await onReload(); onDeviceChanged(); }}
//         />
//       ) : (
//         <TabPanel tabsId={tabsId} tabKey={saleTab} active className="agreement-section">
//           {saleTab === "overview" && (
//             <AgreementOverviewTab current={current} breakdown={breakdown} lifecycle={lifecycle} onOpenDevice={() => setSaleTab("device")} />
//           )}

//           {saleTab === "payments" && (
//             <AgreementPaymentsTab
//               current={current} owner={owner} payments={payments}
//               paymentsView={p.paymentsView} setPaymentsView={setPaymentsView} plan={p.plan}
//               onCollectPayment={() => show("Record payment")}
//               onOpenReceipt={(loanId, receiptId) => { pick(loanId); setReceipt(receiptId); show("Cash receipt"); }}
//               onReversePayment={(loanId, receiptId) => { pick(loanId); setReceipt(receiptId); show("Reverse payment"); }}
//             />
//           )}

//           {saleTab === "device" && (
//             <AgreementDeviceTab
//               current={current} clerk={clerk} owner={owner} showSaleDevice={p.showSaleDevice}
//               workspace={workspace} deviceRevision={p.deviceRevision} releaseShortcut={p.releaseShortcut}
//               today={today} lifecycle={lifecycle} enrollmentEdit={p.enrollmentEdit} setEnrollmentEdit={p.setEnrollmentEdit}
//               enrollmentStatusEdit={p.enrollmentStatusEdit} setEnrollmentStatusEdit={p.setEnrollmentStatusEdit}
//               enrollmentNoteEdit={p.enrollmentNoteEdit} setEnrollmentNoteEdit={p.setEnrollmentNoteEdit}
//               enrollmentBusy={p.enrollmentBusy} setEnrollmentBusy={p.setEnrollmentBusy}
//               primaryQrValue={primaryQrValue} provPayload={provPayload} issuedToken={p.issuedToken}
//               activationCode={activationCode} persistedRef={persistedRef} isAlreadyEnrolled={isAlreadyEnrolled}
//               revealToken={p.revealToken} setRevealToken={p.setRevealToken}
//               customerQr={p.customerQr} setCustomerQr={p.setCustomerQr} portalLink={p.portalLink} setPortalLink={p.setPortalLink}
//               setIssuedToken={p.setIssuedToken} setLinkNotice={setLinkNotice} fail={p.fail}
//               onReload={onReload} onOpenAgreement={p.onOpenAgreement} onOpenReleaseWizard={() => p.setReleaseWizardOpen(true)}
//             />
//           )}

//           {saleTab === "guarantors" && (
//             <AgreementGuarantorsTab
//               current={current}
//               owner={owner}
//               clerk={clerk}
//               customers={p.customers}
//               workspace={workspace}
//               onReload={onReload}
//               onNotice={setLinkNotice}
//               onError={p.fail}
//             />
//           )}

//           {saleTab === "documents" && (
//             <AgreementDocumentsTab
//               current={current}
//               owner={owner}
//               workspace={workspace}
//               onOpenReceipt={(loanId, receiptId) => {
//                 pick(loanId);
//                 setReceipt(receiptId);
//                 show("Cash receipt");
//               }}
//             />
//           )}

//           {saleTab === "customer" && (
//             <AgreementCustomerTab current={current} clerk={clerk} owner={owner} workspace={workspace} onManageGuarantor={() => setSaleTab("guarantors")} />
//           )}

//           {saleTab === "actions" && (
//             <AgreementActionsTab
//               current={current} owner={owner} clerk={clerk} hasSignOut={p.hasSignOut}
//               workspace={workspace} lifecycle={lifecycle} printButton={p.printButton}
//               busy={p.busy} setBusy={p.setBusy} cancelOpen={p.cancelOpen} setCancelOpen={p.setCancelOpen}
//               cancelReason={p.cancelReason} setCancelReason={p.setCancelReason} setLinkNotice={setLinkNotice}
//               fail={p.fail} onReload={onReload} onCollectPayment={() => show("Record payment")}
//               onOpenPaymentHistory={() => { setSaleTab("payments"); setPaymentsView("history"); }}
//               onExportStatement={() => exportAgreementStatement(current, today)}
//               onShareAgreementUrl={() => copyAgreementShareUrl(current.id, saleTab, setLinkNotice)}
//               onOpenDeviceTab={() => setSaleTab("device")} onOpenReleaseWizard={() => p.setReleaseWizardOpen(true)}
//               onOpenReturnModal={() => show("Return or replace device")} onManageGuarantor={() => setSaleTab("guarantors")}
//               onOpenSignedHandover={() => show("Signed handover")} onOpenCustomerTab={() => setSaleTab("customer")}
//               onOpenDispute={() => show("Open dispute")} onOpenActivityTab={() => setSaleTab("activity")}
//               onOpenDeviceReturn={() => show("Record device return")} onOpenVoidWizard={() => p.setVoidWizardOpen(true)}
//               onOpenDataManagement={p.onSetSettingsTabData}
//             />
//           )}

//           {saleTab === "activity" && (
//             <AgreementActivityTab current={current} owner={owner} workspace={workspace} onResolveDispute={(caseId) => { setReceipt(caseId); show("Resolve dispute"); }} />
//           )}
//         </TabPanel>
//       )}
//     </div>
//   );
// }
