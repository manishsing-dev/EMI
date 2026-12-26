import { configuredBackendOrigin } from "../shared/lib/backend-config";
import { useState } from "react";
import { AppShell, useDesignSystem } from "../design-system";
import { useDirectory } from "../shared/hooks/directory";
import { readInventoryIntegrationSetting, type EnrollmentStatus } from "../shared/lib/sale-utils";
import { renderAccounts, renderEmiPlan, renderHistory, renderPerson, renderTable } from "../shared/components/RecordTables";
import { sum, type Row, type Workspace, derive } from "../shared/types/model";
import { AppHeader } from "../shell/AppHeader";
import { AppSidebar } from "../shell/AppSidebar";
import { AppTitleBar } from "../shell/AppTitleBar";
import { MobileBottomNav } from "../shell/MobileBottomNav";
import {
  isPlatformAdminRouteHash,
  SUPER_ADMIN_HASH,
  type DashboardSection,
} from "../shell/constants";
import { handleAppKeyDown } from "../shell/keyboardNav";
import { PlatformSuperAdminPage, type PlatformTab } from "../modules/corporate/pages/PlatformSuperAdminPage";
import { DashboardPage } from "../modules/dashboard/pages/DashboardPage";
import type { RegistrationPrefill } from "../modules/devices/pages/new-sale-wizard";
import { DisputesPage } from "../modules/disputes/pages/DisputesPage";
import { InventoryPage } from "../modules/inventory/pages/InventoryPage";
import { GuidedTour } from "../modules/learning/components/guided-tour";
import { ADMIN_GUIDED_TOURS } from "../modules/learning/lib/learning-data";
import { ReportsPage } from "../modules/reports/pages/ReportsPage";
import { SalesCollectionsPage } from "../modules/sales/pages/SalesCollectionsPage";
import { SecondaryRoutePanels } from "../modules/sales/pages/SecondaryRoutePanels";
import { SettingsPage } from "../modules/settings/pages/SettingsPage";
import { WorkersPage } from "../modules/workers/pages/WorkersPage";
import { AppDialog } from "./dialogs/AppDialog";
import { useModalEffects } from "./hooks/useModalEffects";
import { useModalSubmit } from "./hooks/useModalSubmit";
import { usePlatformAdmin } from "./hooks/usePlatformAdmin";
import { useRealtimeSync } from "./hooks/useRealtimeSync";
import { PrintButton } from "./lib/formHelpers";
import { buildDashboardMetrics, getWeekOut, matchesEmiFilter, matchText } from "./lib/portfolioFilters";

type Data = ReturnType<typeof derive>;

export function App({ initial, workspace }: { initial: Data; workspace: Workspace }) {
  const { shop, snapshot, branches, role, signOut } = workspace;
  const owner = role === "owner";
  const clerk = role === "clerk";
  const [stale, setStale] = useState(false);
  const [corpTab, setCorpTab] = useState<"branding" | "setup" | "team" | "reports" | "support">("branding");
  const [platformTab, setPlatformTab] = useState<PlatformTab>("overview");
  const [data, refresh] = useState(initial);
  const [page, setPage] = useState(clerk ? 2 : 0);
  const [branch, setBranch] = useState("");
  const [search, find] = useState("");
  const [filter, select] = useState("");
  const [currentMonthOnly, setCurrentMonthOnly] = useState(false);
  const [collectionTab, setCollectionTab] = useState<"collect" | "history">("collect");
  const [modal, show] = useState("");
  const [id, pick] = useState("");
  const [receipt, setReceipt] = useState("");
  const [menu, toggle] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [registrationPrefill, setRegistrationPrefill] = useState<RegistrationPrefill | undefined>();
  const [, setCustomerCode] = useState("");
  const [portalLink, setPortalLink] = useState("");
  const [customerQr, setCustomerQr] = useState<{ loan: string; code: string; expires: string } | null>(null);
  const [linkNotice, setLinkNotice] = useState("");
  const [issuedToken, setIssuedToken] = useState("");
  const [shopProv, setShopProv] = useState({
    apkDownloadUrl: "",
    apkSha256: "",
    apiBaseUrl: configuredBackendOrigin(),
  });
  const [enrollmentEdit, setEnrollmentEdit] = useState(false);
  const [enrollmentStatusEdit, setEnrollmentStatusEdit] = useState<EnrollmentStatus>("qr_generated");
  const [enrollmentNoteEdit, setEnrollmentNoteEdit] = useState("");
  const [enrollmentBusy, setEnrollmentBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [, setVoidOpen] = useState(false);
  const [, setVoidReason] = useState("");
  const [voidBusy] = useState(false);
  const [count, limit] = useState(12);
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [dashboardTab, setDashboardTab] = useState<DashboardSection>(() => {
    const requested = new URLSearchParams(window.location.search).get("dashboard");
    if (requested === "emis" || requested === "insights") return requested;
    if (owner && (requested === "staff" || requested === "devices")) return requested;
    return "overview";
  });
  const [portfolioDate, setPortfolioDate] = useState("");
  const [insightsPeriod, setInsightsPeriod] = useState<7 | 30 | 90>(30);
  const [compact, setCompact] = useState(localStorage.navCompact === "yes");
  const [savingSale, setSavingSale] = useState(false);
  const [saleView, setSaleView] = useState<"sales" | "incidents" | "returns">("sales");
  const [saleTab, setSaleTab] = useState<"overview" | "payments" | "device" | "enrollment" | "guarantors" | "customer" | "documents" | "actions" | "activity">("overview");
  const [paymentsView, setPaymentsView] = useState<"schedule" | "history">("schedule");
  const [releaseWizardOpen, setReleaseWizardOpen] = useState(false);
  const [voidWizardOpen, setVoidWizardOpen] = useState(false);
  const [revealToken, setRevealToken] = useState(false);
  const [inventoryIntegrationEnabled, setInventoryIntegrationEnabled] = useState<boolean>(() => readInventoryIntegrationSetting());
  const [settingsTab, setSettingsTab] = useState<"general" | "staff" | "branches" | "test-device" | "integrations" | "data">("general");
  const [enrollFilter, setEnrollFilter] = useState("");
  const [showSaleDevice, setShowSaleDevice] = useState(true);
  const [releaseShortcut, setReleaseShortcut] = useState(false);

  const { isDark: dark, density, setDensity } = useDesignSystem();
  const { isPlatformAdmin, platformAdminChecked } = usePlatformAdmin(owner, clerk, shop, page, setPage);
  const working = busy || savingSale || enrollmentBusy || voidBusy;
  const { syncError, connection, deviceRevision, deviceChanged, staffRevision, cashRevision } = useRealtimeSync(workspace, refresh, Boolean(working || modal), modal, working);
  const { loans, cashSales = [], payments, cases, today } = data;
  const dialog = useModalEffects({
    modal, id, owner, workspace, loans, fail, pick, show, setSaleTab, setPaymentsView,
    setCustomerCode, setPortalLink, setLinkNotice, setIssuedToken, setShopProv, setInventoryIntegrationEnabled,
  });

  const changeDashboardTab = (tab: DashboardSection) => {
    setDashboardTab(tab);
    const url = new URL(window.location.href);
    if (tab === "overview") url.searchParams.delete("dashboard");
    else url.searchParams.set("dashboard", tab);
    window.history.replaceState(null, "", url);
  };

  const customers = data.customers.filter((c) => !c.archived_at);
  const devices = data.devices.filter((d) => !d.archived_at);
  const allSales = [...loans, ...cashSales];
  const list = allSales.filter((l) => !branch || l.branch === branch);
  const emiList = loans.filter((l) => !branch || l.branch === branch);
  const loanIds = new Set(list.map((l) => l.id));
  const ledger = payments.filter((p) => loanIds.has(p.loan));
  const recent = ledger.filter((p) => p.day.slice(0, 7) === today.slice(0, 7));
  const stock = devices.filter((d) => !d.sold && (!branch || d.branch === branch) && !loans.some((l) => l.device === d.id && !l.return_closed_at));
  const current = allSales.find((x) => x.id === id);
  const entry = payments.find((x) => x.id === receipt);

  const go = (i: number, f = "", monthly = false) => {
    if (i === 17 && (!platformAdminChecked || !isPlatformAdmin)) return;
    if (i === 2 && !inventoryIntegrationEnabled) {
      i = 3;
    }
    if (i === 17) window.location.hash = SUPER_ADMIN_HASH;
    else if (isPlatformAdminRouteHash(window.location.hash)) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setSaleView("sales"); setPage(i); find(""); select(f); setCurrentMonthOnly(monthly); if (i === 4) setCollectionTab(monthly ? "history" : "collect"); toggle(false); show(""); limit(12); document.getElementById("workspace-content")?.scrollTo({top: 0}); window.scrollTo(0, 0);
  };
  const open = (l: Row, m = "Agreement details", tab: typeof saleTab = "overview") => {
    setShowSaleDevice(true); setReleaseShortcut(false); setReleaseWizardOpen(false); setVoidWizardOpen(false); setRevealToken(false); setSaleTab(tab); pick(l.id); show(m);
  };
  const closeDialog = () => {
    setIssuedToken(""); setEnrollmentEdit(false); setVoidOpen(false); setVoidReason(""); setRegistrationPrefill(undefined);
    if (window.location.hash.startsWith("#/agreement/")) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    show("");
  };

  const match = (...values: string[]) => matchText(search, ...values);
  const weekOut = getWeekOut(today);
  const rows = list
    .filter((l) => match(l.name, l.model, l.phone.slice(-4), l.id.slice(0, 8)) && matchesEmiFilter(l, filter, today, weekOut) && (!enrollFilter || String(l.enrollment_status || "pending_scan") === enrollFilter))
    .sort((a, b) => (a.next?.day || "z").localeCompare(b.next?.day || "z"));
  const visibleLedger = (currentMonthOnly ? recent : ledger).filter((e) => rows.some((loan) => loan.id === e.loan) || Boolean(search && !filter && match(e.ref)));
  const metrics = buildDashboardMetrics(emiList, recent);
  const byCustomer = new Map<string, Row[]>();
  for (const l of list) {
    if (l.return_closed_at) continue;
    if (!byCustomer.has(l.customer)) byCustomer.set(l.customer, []);
    byCustomer.get(l.customer)!.push(l);
  }
  const guaranteesByCustomer = new Map<string, Row[]>();
  for (const sg of data.saleGuarantors ?? []) {
    if (!sg.guarantor_customer_id) continue;
    const listForCust = guaranteesByCustomer.get(sg.guarantor_customer_id) ?? [];
    listForCust.push(sg);
    guaranteesByCustomer.set(sg.guarantor_customer_id, listForCust);
  }
  const customerDirectory = useDirectory(customers.filter((c) => match(c.name, c.phone.slice(-4)) && (!branch || byCustomer.has(c.id))).map((c) => {
    const agreements = byCustomer.get(c.id) || [];
    const guarantees = guaranteesByCustomer.get(c.id) || [];
    const outstanding = sum(agreements, "balance");
    const totalPaid = sum(agreements, "paid");
    const totalRepayment = totalPaid + outstanding;
    const tags = [!agreements.length ? "No agreement" : outstanding ? "Active" : "Completed"];
    if (agreements.some((l) => l.next?.day < today)) tags.push("Overdue");
    if (agreements.some((l) => l.onHold)) tags.push("Disputed");
    const activeAgreement = agreements.find((l) => l.next) || agreements[0];
    const nextDue = agreements.map((l) => l.next?.day).filter(Boolean).sort()[0] || "";
    const nextDueAmount = nextDue
      ? agreements.filter((l) => l.next?.day === nextDue).reduce((amount, l) => amount + Number(l.next?.remaining || 0), 0)
      : null;
    return {
      ...c,
      outstanding,
      totalPaid,
      totalRepayment,
      tags,
      count: agreements.length,
      guaranteeCount: guarantees.length,
      guarantees,
      latestModel: activeAgreement?.model || "",
      branchName: activeAgreement?.branch || "",
      nextDue,
      nextDueAmount,
    };
  }), true, branch + "|" + search);
  const availableIds = new Set(stock.map((d) => d.id));
  const inventoryItems = devices.filter((d) => (!branch || branch === d.branch) && match(d.brand, d.model, d.serial, d.imei1_tail, d.imei2_tail)).map((d) => ({ ...d, tags: [availableIds.has(d.id) ? "Available" : "Sold"] })).sort((a, b) => Number(b.tags[0] === "Available") - Number(a.tags[0] === "Available"));

  const person = (l: Row) => renderPerson(l, open);
  const accounts = (items: Row[]) => renderAccounts(items, filter, today, open);
  const openReceipt = (loanId: string, receiptId: string) => { pick(loanId); setReceipt(receiptId); show("Cash receipt"); };
  const history = (items: Row[]) => renderHistory(items, openReceipt);
  const plan = (items: Row[]) => renderEmiPlan(items, today, current, () => show("Record payment"));
  const action = page === 1 ? "Add customer" : page === 2 ? "Add device" : page === 4 ? "Record payment" : "New sale";
  const launch = () => { pick(""); setRegistrationPrefill(undefined); setIssuedToken(""); setEnrollmentEdit(false); show(action); };
  const submit = useModalSubmit({ modal, id, receipt, branch, busy, current, entry, workspace, setBusy, fail, refresh, setStale, show, setReceipt, setRegistrationPrefill });
  const print = <PrintButton />;
  const alerts = list.filter((l) => l.late || l.due);
  const reload = async () => refresh(await snapshot());

  if (stale) {
    return (
      <div className="loading">
        The change may have been saved. Reload to verify before retrying.{" "}
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }

  return (
    <AppShell
      dark={dark}
      compact={compact}
      density={density}
      menuOpen={menu}
      pageKey={page}
      pageClassName={page === 0 ? "dashboard-page" : undefined}
      onKeyDown={(e) => handleAppKeyDown(e, menu, () => toggle(false))}
      sidebar={
        <AppSidebar
          menu={menu} page={page} workspace={workspace} owner={owner} clerk={clerk} role={role}
          inventoryIntegrationEnabled={inventoryIntegrationEnabled}
          platformAdminChecked={platformAdminChecked} isPlatformAdmin={isPlatformAdmin} go={go}
          onOpenStaffBranches={() => { setSettingsTab(workspace.staff ? "staff" : workspace.branchAdmin ? "branches" : "general"); go(7); }}
          onCloseMenu={() => toggle(false)}
        />
      }
      header={
        <AppHeader
          compact={compact}
          onToggleCompact={() => { localStorage.navCompact = compact ? "no" : "yes"; setCompact(!compact); }}
          onOpenMobileMenu={() => toggle(true)} mobileMenuOpen={menu} search={search}
          onSearchChange={(val) => { find(val); limit(12); if (![1, 2, 3, 4, 8].includes(page)) { setPage(clerk ? 2 : 3); select(""); } }}
          branch={branch} branches={branches} onBranchChange={setBranch}
          onHelpClick={() => (page === 11 ? setTourOpen(true) : go(11))}
          hasAlerts={Boolean(alerts.length)} onOpenAlerts={() => show("Collection alerts")}
        />
      }
      navigation={
        <MobileBottomNav page={page} clerk={clerk} inventoryEnabled={inventoryIntegrationEnabled} onSelectPage={go} />
      }
      overlays={
        <>
          <GuidedTour title={ADMIN_GUIDED_TOURS.overview.label} steps={ADMIN_GUIDED_TOURS.overview.steps} active={tourOpen} onClose={() => setTourOpen(false)} />
          <AppDialog
            dialogRef={dialog} modal={modal} id={id} receipt={receipt} working={working} busy={busy} error={error}
            owner={owner} branch={branch} branches={branches} today={today} workspace={workspace}
            customers={customers} devices={devices} loans={loans} stock={stock} list={list} payments={payments}
            alerts={alerts} current={current} entry={entry} deviceRevision={deviceRevision}
            registrationPrefill={registrationPrefill} setRegistrationPrefill={setRegistrationPrefill}
            setSavingSale={setSavingSale} setIssuedToken={setIssuedToken} setLinkNotice={setLinkNotice}
            setEnrollmentEdit={setEnrollmentEdit} setShowSaleDevice={setShowSaleDevice} setSaleTab={setSaleTab}
            printButton={print} pick={pick} show={show} go={go} open={open} submit={submit} onClose={closeDialog} onReload={reload}
            agreementProps={{
              today, owner, clerk, hasSignOut: Boolean(signOut), workspace, payments, inventoryIntegrationEnabled,
              deviceRevision, releaseShortcut, showSaleDevice, setShowSaleDevice, saleTab, setSaleTab, paymentsView,
              setPaymentsView, releaseWizardOpen, setReleaseWizardOpen, voidWizardOpen, setVoidWizardOpen,
              linkNotice, setLinkNotice, issuedToken, setIssuedToken, shopProv, revealToken, setRevealToken,
              enrollmentEdit, setEnrollmentEdit, enrollmentStatusEdit, setEnrollmentStatusEdit, enrollmentNoteEdit,
              setEnrollmentNoteEdit, enrollmentBusy, setEnrollmentBusy, customerQr, setCustomerQr, portalLink,
              setPortalLink, busy, setBusy, cancelOpen, setCancelOpen, cancelReason, setCancelReason, plan,
              printButton: print, pick, setReceipt, show, fail, go,
              onSetSettingsTabData: () => { setSettingsTab("data"); go(7); },
              onReload: reload, onDeviceChanged: () => deviceChanged((v) => v + 1), onOpenAgreement: open,
            }}
          />
        </>
      }
    >
      <AppTitleBar
        page={page} userName={workspace.user} hasWatch={Boolean(workspace.watch)} connection={connection}
        syncError={syncError} today={today} owner={owner} clerk={clerk} action={action} onLaunch={launch}
        directoryView={page === 1 ? customerDirectory.viewControl : undefined}
        directoryCount={page === 1 ? customerDirectory.itemCount : undefined}
        directoryCountLabel={page === 1 ? customerDirectory.itemCountLabel : undefined}
      />
      {page === 0 && (
        <DashboardPage
          metrics={metrics} owner={owner} workspace={workspace} dashboardTab={dashboardTab} changeDashboardTab={changeDashboardTab}
          list={list} rows={rows} ledger={ledger} today={today}
          customersCount={branch ? new Set(list.map((l) => l.customer)).size : customers.length}
          branch={branch} branches={branches} setBranch={setBranch} portfolioDate={portfolioDate} setPortfolioDate={setPortfolioDate}
          insightsPeriod={insightsPeriod} setInsightsPeriod={setInsightsPeriod} deviceRevision={deviceRevision} cashRevision={cashRevision}
          go={go} open={open} onOpenPaymentHistory={() => { go(4); setCollectionTab("history"); }} onManageStaff={() => { setSettingsTab("staff"); go(7); }}
        />
      )}
      {page === 1 && (
        <WorkersPage
          customerDirectory={customerDirectory} selectedCustomers={selectedCustomers} setSelectedCustomers={setSelectedCustomers}
          owner={owner} workspace={workspace} unlinkedCustomers={data.customers.filter((c) => !loans.some((l) => l.customer === c.id))}
          loans={loans} ledger={ledger}
          onReload={reload} onOpenLoan={open} onOpenSalesForCustomer={(name) => { go(3); find(name); }}
          onOpenAction={(customerId, nextModal) => { pick(customerId); show(nextModal); }}
        />
      )}
      {page === 2 && (
        <InventoryPage
          allItems={inventoryItems} context={JSON.stringify([branch, search])} owner={owner} workspace={workspace}
          archivableDevices={data.devices.filter((d) => !d.sold && (!branch || d.branch === branch))}
          onReload={reload} onOpenRegistration={() => { setRegistrationPrefill(undefined); show("Open Android registration"); }}
          renderTable={renderTable}
        />
      )}
      <SalesCollectionsPage
        page={page} saleView={saleView} setSaleView={setSaleView} workspace={workspace} rows={rows} list={list} today={today}
        weekOut={weekOut} filter={filter} select={select} count={count} limit={limit} owner={owner} clerk={clerk}
        enrollFilter={enrollFilter} setEnrollFilter={setEnrollFilter} currentMonthOnly={currentMonthOnly}
        setCurrentMonthOnly={setCurrentMonthOnly} collectionTab={collectionTab} setCollectionTab={setCollectionTab}
        onOpenReceipt={openReceipt} visibleLedger={visibleLedger} ledger={ledger}
        emiCount={emiList.length} branch={branch} search={search}
        onSearchChange={(val) => { find(val); limit(12); }}
        onClearBranch={() => { setBranch(""); limit(12); }}
        onRecordPayment={launch}
        onCreateSale={() => { pick(""); setRegistrationPrefill(undefined); setIssuedToken(""); setEnrollmentEdit(false); show("New sale"); }}
        onViewSales={() => go(3)}
        onOpenDataImport={() => { setSettingsTab("data"); go(7); }}
        person={person} accounts={accounts}
        history={history} open={open} onShowSaleDevice={() => setShowSaleDevice(true)}
      />
      {page === 5 && <DisputesPage cases={cases} list={list} renderTable={renderTable} renderPerson={person} />}
      <SecondaryRoutePanels
        page={page} saleView={saleView} workspace={workspace} shop={shop} owner={owner} clerk={clerk}
        branch={branch} branches={branches} search={search} today={today} list={list} rows={rows} stock={stock}
        deviceRevision={deviceRevision} cashRevision={cashRevision} go={go} setPage={setPage} open={open}
        onReload={reload} onLaunchTour={() => setTourOpen(true)}
      />
      {page === 6 && <ReportsPage branch={branch} list={list} ledger={ledger} />}
      {page === 7 && (
        <SettingsPage
          workspace={workspace} shop={shop} branch={branch} branches={branches} owner={owner} role={role}
          hasSignOut={Boolean(signOut)} staffRevision={staffRevision} settingsTab={settingsTab} setSettingsTab={setSettingsTab}
          corpTab={corpTab} setCorpTab={setCorpTab} list={list} customers={data.customers} devices={data.devices} loans={data.loans}
          inventoryIntegrationEnabled={inventoryIntegrationEnabled} setInventoryIntegrationEnabled={setInventoryIntegrationEnabled}
          density={density} setDensity={setDensity}
          onOpenAgreement={(loan) => open(loan)} onReload={reload} onGoInventory={() => { find(""); setPage(2); }}
        />
      )}
      {page === 17 && platformAdminChecked && isPlatformAdmin && (
        <PlatformSuperAdminPage
          platformTab={platformTab}
          setPlatformTab={setPlatformTab}
          userEmail={workspace.user}
          onOpenCorporateWorkspace={() => go(7)}
        />
      )}
    </AppShell>
  );
}
