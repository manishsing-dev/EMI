import {Integrations} from "./src/modules/settings/pages/integrations";
import {BranchAdmin} from "./src/modules/branches/pages/branches";
import { Operations } from "./src/modules/dashboard/components/operations";
import { Archive } from "./src/modules/data/pages/archive";
import { Shifts } from "./src/modules/finance/pages/shifts";
import { PortfolioPulse } from "./src/modules/dashboard/components/portfolio-pulse";
import { TeamPerformance, UpcomingEmis } from "./src/modules/dashboard/components/dashboard-widgets";
import { useState, useEffect, useRef, lazy, Suspense, Fragment, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./src/design-system/tokens.scss";
import { Staff } from "./src/modules/staff/pages/staff";
import { ComplianceSettings } from "./src/modules/settings/pages/compliance-settings";
import { DeviceFinancing } from "./src/modules/devices/pages/device-financing";
import { Guarantors } from "./src/modules/guarantors/pages/guarantors";
import { DeviceCompatibility } from "./src/modules/devices/pages/compatibility";
import { GuidedTour } from "./src/modules/learning/components/guided-tour";
import { ADMIN_GUIDED_TOURS } from "./src/modules/learning/lib/learning-data";
const Returns = lazy(()=>import("./src/modules/finance/pages/returns").then(m=>({default:m.Returns})));
import {OwnerPayments} from "./src/modules/finance/pages/owner-qr";
const PushConsole = lazy(()=>import("./src/modules/devices/components/push-console").then(m=>({default:m.PushConsole})));
const LearningCenter = lazy(() => import("./src/modules/learning/pages/learning-center"));
const DesignSystemPreview = lazy(() => import("./design-system-preview"));
const CorporateSetupLazy = lazy(() => import("./src/modules/corporate/pages/corporate-setup").then((m) => ({ default: m.CompanySetup })));
const CorporateBrandingLazy = lazy(() => import("./src/modules/corporate/pages/corporate-branding").then((m) => ({ default: m.CorporateBranding })));
const CorporatePlatformLazy = lazy(() => import("./src/modules/corporate/pages/corporate-platform").then((m) => ({ default: m.CorporatePlatform })));
const CorporateManagementLazy = lazy(() => import("./src/modules/corporate/pages/corporate-management").then((m) => ({ default: m.CorporateManagement })));
const CorporateApplicationsLazy = lazy(() => import("./src/modules/corporate/pages/corporate-applications").then((m) => ({ default: m.CorporateApplications })));
const CorporateComplianceReportLazy = lazy(() => import("./src/modules/corporate/pages/corporate-reports").then((m) => ({ default: m.ComplianceReport })));
const CorporateSupportCasesLazy = lazy(() => import("./src/modules/corporate/pages/corporate-support-cases").then((m) => ({ default: m.CorporateSupportCases })));
import "./src/modules/corporate/corporate-applications.css";
import { connect as connectHosted } from "./src/shared/lib/hosted";
import {
  DesignSystemProvider,
  StatusBadge,
  Tabs,
  useDesignSystem,
  type DensityMode,
  type ThemeMode,
} from "./src/design-system";
import { csvCell } from "./src/design-system/utilities/format";
import { buildSaleTimeline } from "./src/shared/lib/sale-timeline";
import { FinancialCopy, KycFiles } from "./src/modules/documents/pages/documents";
import { EnrollmentScan, enrollmentReference } from "./src/modules/devices/pages/enrollment-scan";
import { NewSaleWizard, type RegistrationPrefill } from "./src/modules/devices/pages/new-sale-wizard";
import { QrCodeSvg } from "./src/shared/components/qr-code";
import { ReleaseWizard } from "./src/modules/devices/pages/release-wizard";
import { VoidWizard } from "./src/modules/devices/pages/void-wizard";
import { DataManagement } from "./src/modules/data/pages/data-management";
import {
  ENROLLMENT_LABELS,
  FINANCIAL_STATE_LABELS,
  MANUAL_ENROLLMENT_STATUS_OPTIONS,
  RELEASE_STATE_LABELS,
  buildCustomerLinkUrl,
  buildEnrollmentReferenceCode,
  buildProvisioningPayload,
  computeFinancialBreakdown,
  customerInvitationPayload,
  paymentGuidance,
  deriveEnrollmentLifecycle,
  deriveFinancialState,
  maskCredential,
  readInventoryIntegrationSetting,
  writeInventoryIntegrationSetting,
  type DeviceReleaseState,
  type EnrollmentStatus,
} from "./src/shared/lib/sale-utils";
import { parseHundredths } from "./src/shared/lib/money-input";
import {
  ShieldCheck,
  LayoutDashboard,
  Users,
  Smartphone,
  Files,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  Search,
  Plus,
  Bell,
  MapPin,
  Menu,
  X,
  CalendarDays,
  HandCoins,
  Clock3,
  TriangleAlert,
  IndianRupee,
  MessagesSquare,
  Store,
  ChevronRight,
  Download,
  Printer,
  Shield,
  ChevronDown,
  ReceiptText,
  UserCheck,
  BookOpen,
  HelpCircle,
  Sun,
  Moon,
  Palette,
  FileText,
  Link2,
  UserMinus,
  Check,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./src/design-system/utilities/design-system.css";
import "./style.css";
import "./retail.css";
import "./src/design-system/utilities/responsive.css";
import "./src/design-system/utilities/shared-components.scss";
import "./src/modules/dashboard/dashboard.scss";
import {useDirectory} from "./src/shared/hooks/directory";
import "./src/modules/learning/learning-center.css";
import "./src/design-system/utilities/application.scss";
import { CashClose } from "./src/modules/finance/pages/cash-close";
import { Grid } from "./src/shared/components/grid";
import { SaleSecurityIncidents, SecurityIncidentIndex } from "./src/modules/devices/components/security-incidents";
import { sum, type Row, type Workspace, derive } from "./src/shared/types/model";
import { money, date, statuses } from "./src/shared/components/charts";
type Data = ReturnType<typeof derive>;
const pages = [
  "Dashboard",
  "Workers",
  "Inventory",
  "Allocating Assets",
  "Collections",
  "Disputes",
  "Reports",
  "Settings",
  "Device Controls",
  "Guarantors",
  "Compatibility",
  "Learning Center",
  "Cash management",
  "Push diagnostics",
  "Payments",
  "Returns & refunds",
  "Design system",
  "Platform Super Admin",
];
const icons = [
  LayoutDashboard,
  Users,
  Smartphone,
  Files,
  Wallet,
  MessagesSquare,
  ChartNoAxesCombined,
  Settings,
  Shield,
  UserCheck,
  Smartphone,
  BookOpen,
  Wallet,
  Bell,
  HandCoins,
  Files,
  Palette,
  ShieldCheck,
];

const PLATFORM_ADMIN_HASH = "#/platform-admin";
type DashboardSection = "overview" | "staff" | "emis" | "devices" | "insights";
const mask = (s: string) => "•••• " + s.slice(-4);
const initials = (s: string) =>
  s
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2);
export function App({
  initial,
  workspace,
}: {
  initial: Data;
  workspace: Workspace;
}) {
  const { shop, execute, snapshot, branches, role, signOut } = workspace;
  const owner = role === "owner",
    clerk = role === "clerk";
  const [stale, setStale] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [platformAdminChecked, setPlatformAdminChecked] = useState(false);
  const [corpTab, setCorpTab] = useState<"branding" | "setup" | "team" | "reports" | "support">("branding");
  const [platformTab, setPlatformTab] = useState<"overview" | "applications">("overview");

  useEffect(() => {
    setIsPlatformAdmin(false);
    setPlatformAdminChecked(false);
    const sb = connectHosted();
    if (!sb || !owner) {
      setPlatformAdminChecked(true);
      return;
    }
    let active = true;
    void sb.rpc("is_platform_admin").then(({ data, error }) => {
      if (!active) return;
      setIsPlatformAdmin(!error && data === true);
      setPlatformAdminChecked(true);
    }, () => {
      if (!active) return;
      setIsPlatformAdmin(false);
      setPlatformAdminChecked(true);
    });
    return () => { active = false; };
  }, [owner, workspace.shop]);

  const [data, refresh] = useState(initial),
    [page, setPage] = useState(clerk ? 2 : 0),
    [branch, setBranch] = useState(""),
    [search, find] = useState(""),
    [filter, select] = useState(""),
    [currentMonthOnly, setCurrentMonthOnly] = useState(false),
    [modal, show] = useState(""),
    [id, pick] = useState(""),
    [receipt, setReceipt] = useState(""),
    [menu, toggle] = useState(false),
    [tourOpen, setTourOpen] = useState(false),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [registrationPrefill, setRegistrationPrefill] = useState<RegistrationPrefill | undefined>(),
    [customerCode, setCustomerCode] = useState(""),
    [portalLink, setPortalLink] = useState(""),
    [customerQr, setCustomerQr] = useState<{ loan: string; code: string; expires: string } | null>(null),
    [linkNotice,setLinkNotice] = useState(""),
    [issuedToken, setIssuedToken] = useState(""),
    [shopProv, setShopProv] = useState({
      apkDownloadUrl: "",
      apkSha256: "",
      apiBaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined) || "",
    }),
    [enrollmentEdit, setEnrollmentEdit] = useState(false),
    [enrollmentStatusEdit, setEnrollmentStatusEdit] = useState<EnrollmentStatus>("qr_generated"),
    [enrollmentNoteEdit, setEnrollmentNoteEdit] = useState(""),
    [enrollmentBusy, setEnrollmentBusy] = useState(false),
    [cancelOpen, setCancelOpen] = useState(false),
    [cancelReason, setCancelReason] = useState(""),
    [voidOpen, setVoidOpen] = useState(false),
    [voidReason, setVoidReason] = useState(""),
    [voidBusy, setVoidBusy] = useState(false),
    [count, limit] = useState(12),
    [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [dashboardTab, setDashboardTab] = useState<DashboardSection>(() => {
    const requested = new URLSearchParams(window.location.search).get("dashboard");
    if (requested === "emis" || requested === "insights") return requested;
    if (owner && (requested === "staff" || requested === "devices")) return requested;
    return "overview";
  });
  const [portfolioDate, setPortfolioDate] = useState("");
  const [insightsPeriod, setInsightsPeriod] = useState<7 | 30 | 90>(30);
  const changeDashboardTab = (tab: DashboardSection) => {
    setDashboardTab(tab);
    const url = new URL(window.location.href);
    if (tab === "overview") url.searchParams.delete("dashboard");
    else url.searchParams.set("dashboard", tab);
    window.history.replaceState(null, "", url);
  };
  useEffect(() => {
    if (!platformAdminChecked) return;
    if (window.location.hash === PLATFORM_ADMIN_HASH) {
      if (isPlatformAdmin) {
        setPage(17);
      } else {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
        setPage(clerk ? 2 : 0);
      }
    } else if (page === 17 && !isPlatformAdmin) {
      setPage(clerk ? 2 : 0);
    }
  }, [clerk, isPlatformAdmin, page, platformAdminChecked]);
  useEffect(() => {
    const syncPlatformAdminRoute = () => {
      if (window.location.hash === PLATFORM_ADMIN_HASH) {
        if (platformAdminChecked && isPlatformAdmin) setPage(17);
      } else if (page === 17) {
        setPage(clerk ? 2 : 0);
      }
    };
    window.addEventListener("hashchange", syncPlatformAdminRoute);
    return () => window.removeEventListener("hashchange", syncPlatformAdminRoute);
  }, [clerk, isPlatformAdmin, page, platformAdminChecked]);
  const { isDark: dark, themeMode, setThemeMode, toggleTheme, density, setDensity } = useDesignSystem();
  const [compact, setCompact] = useState(localStorage.navCompact === "yes");
  const [savingSale, setSavingSale] = useState(false);
  const working = busy || savingSale || enrollmentBusy || voidBusy;
  const [syncError, setSyncError] = useState(false);
  const [connection, setConnection] = useState<import("./src/shared/lib/realtime").Connection>("Connecting");
  const [deviceRevision, deviceChanged] = useState(0);
  const [staffRevision, staffChanged] = useState(0);
  const [cashRevision, cashChanged] = useState(0);
  const holdRefresh = useRef(false);
  holdRefresh.current = Boolean(working || modal);
  const resync = useRef<()=>void>(()=>{});
  useEffect(() => {
    if (!workspace.watch) return;
    const pending = new Set<import("./src/shared/lib/realtime").Topic>();
    let active = true, fetching = false, attempts = 0;
    let timer: number | undefined;
    function schedule(delay = 200) {
      if (!active || fetching || timer !== undefined || !pending.size) return;
      timer = window.setTimeout(() => {timer = undefined; void flush()}, delay);
    }
    async function flush() {
      if (!active || fetching || !navigator.onLine || !pending.size) return;
      if ((document.hidden || holdRefresh.current) && !pending.has("access")) return;
      const batch=new Set(pending);
      pending.clear();
      const has=(topic:import("./src/shared/lib/realtime").Topic)=>batch.has("all")||batch.has(topic);
      fetching=true;
      try {
        if(has("access") || has("portfolio") || has("inventory")){
          const next=await snapshot();
          if(!active)return;
          if(holdRefresh.current && !batch.has("access"))pending.add("portfolio");
          else refresh(next);
          setSyncError(false);
        }
        if(has("devices") || has("inventory") || has("portfolio"))deviceChanged(v=>v+1);
        if(has("staff"))staffChanged(v=>v+1);
        if(has("cash") || has("portfolio"))cashChanged(v=>v+1);
        attempts=0;
      } catch(err) {
        if(!active)return;
        const code = (err as {code?:string})?.code;
        if (code === "42501") {
          // Only sign out if the Auth session itself is genuinely revoked; ordinary RPC/RLS errors keep the session alive.
          const revoked = workspace.isSessionRevoked
            ? await workspace.isSessionRevoked().catch(() => false)
            : false;
          if (!active) return;
          if (revoked) { signOut?.(); return; }
          setSyncError(true);
          attempts++;
          return;
        }
        setSyncError(true);
        batch.forEach(topic=>pending.add(topic));
        attempts++;
      } finally {
        fetching=false;
        schedule(attempts?Math.min(30000,500*2**Math.min(6,attempts)):200);
      }
    }
    resync.current=()=>schedule();
    const unsubscribe=workspace.watch(topic=>{
      pending.add(topic);
      if(topic==="access"){clearTimeout(timer);timer=undefined;}
      schedule(topic==="access"?0:200);
    },setConnection);
    return ()=>{active=false;clearTimeout(timer);unsubscribe();resync.current=()=>{}};
  },[workspace,snapshot,signOut]);
  useEffect(()=>{if(!modal&&!working)resync.current()},[modal,working]);
  useEffect(() => {
    setCustomerCode(""); setPortalLink(""); setLinkNotice("");
    if (modal !== "Agreement details") setIssuedToken("");
    if (modal === "Agreement details" && id) {
      const targetHash = `#/agreement/${encodeURIComponent(id)}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, "", targetHash);
      }
    }
  }, [modal,id]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
      if (modal === "Agreement details" && owner && workspace.compliance) {
        workspace.compliance.loadShop().then(
          (s) =>
            setShopProv({
              apkDownloadUrl: s.apkDownloadUrl || "",
              apkSha256: s.apkSha256 || "",
              apiBaseUrl:
                s.apiBaseUrl || (import.meta.env.VITE_SUPABASE_URL as string | undefined) || "",
            }),
          () => {},
        );
      }
    } else dialog.current?.close();
    fail("");
  }, [modal]);
  const { loans, payments, cases, today } = data;
  const customers = data.customers.filter(c => !c.archived_at);
  const devices = data.devices.filter(d => !d.archived_at);
  const list = loans.filter((l) => !branch || l.branch === branch);
  const loanIds = new Set(list.map(l => l.id));
  const ledger = payments.filter((p) => loanIds.has(p.loan));
  const recent = ledger.filter((p) => p.day.slice(0, 7) === today.slice(0, 7));
  const stock = devices.filter(
    (d) =>
      !d.sold &&
      (!branch || d.branch === branch) &&
      !loans.some((l) => l.device === d.id && !l.return_closed_at),
  );
  const current = loans.find((x) => x.id === id);
  const entry = payments.find((x) => x.id === receipt);
  const [saleView, setSaleView] = useState<"sales" | "incidents" | "returns">("sales");
  const [saleTab, setSaleTab] = useState<"overview" | "payments" | "device" | "customer" | "actions" | "activity">("overview");
  const [paymentsView, setPaymentsView] = useState<"schedule" | "history">("schedule");
  const [releaseWizardOpen, setReleaseWizardOpen] = useState(false);
  const [voidWizardOpen, setVoidWizardOpen] = useState(false);
  const [revealToken, setRevealToken] = useState(false);
  const [inventoryIntegrationEnabled, setInventoryIntegrationEnabled] = useState<boolean>(() =>
    readInventoryIntegrationSetting(),
  );
  useEffect(() => {
    if (!owner || !workspace.dataManagement) return;
    let active = true;
    workspace.dataManagement.summary().then(
      (s) => {
        if (!active) return;
        setInventoryIntegrationEnabled(s.inventory_integration_enabled);
        writeInventoryIntegrationSetting(s.inventory_integration_enabled);
      },
      () => {},
    );
    return () => { active = false; };
  }, [owner, workspace.dataManagement]);
  const [settingsTab, setSettingsTab] = useState<"general" | "staff" | "branches" | "integrations" | "data">("general");
  const [enrollFilter, setEnrollFilter] = useState("");
  const [showSaleDevice, setShowSaleDevice] = useState(true);
  const [releaseShortcut, setReleaseShortcut] = useState(false);
  // Support direct deep links (?sale=<id>&tab=<tab> or /sales/:saleId) on mount
  useEffect(() => {
    try {
      const pathMatch = location.pathname.match(/\/sales\/([^/]+)/);
      const params = new URLSearchParams(location.search);
      const deepSale = pathMatch?.[1] || params.get("sale");
      const deepTab = params.get("tab");
      if (deepSale && data.loans.some((l) => l.id === deepSale)) {
        pick(deepSale);
        if (deepTab === "schedule") {
          setSaleTab("payments");
          setPaymentsView("schedule");
        } else if (deepTab && ["overview", "payments", "device", "customer", "actions", "activity"].includes(deepTab)) {
          setSaleTab(deepTab as typeof saleTab);
        }
        show("Agreement details");
      }
    } catch {
      // ignore invalid URL
    }
  }, []);
  const go = (i: number, f = "", monthly = false) => {
    if (i === 17 && (!platformAdminChecked || !isPlatformAdmin)) return;
    if (i === 17) {
      window.location.hash = PLATFORM_ADMIN_HASH;
    } else if (window.location.hash === PLATFORM_ADMIN_HASH) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
    setSaleView("sales");
    setPage(i);
    find("");
    select(f);
    setCurrentMonthOnly(monthly);
    toggle(false);
    show("");
    limit(12);
    window.scrollTo(0, 0);
  };
  const open = (l: Row, m = "Agreement details", tab: typeof saleTab = "overview") => {
    setShowSaleDevice(true);
    setReleaseShortcut(false);
    setReleaseWizardOpen(false);
    setVoidWizardOpen(false);
    setRevealToken(false);
    setSaleTab(tab);
    pick(l.id);
    show(m);
  };
  const match = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const weekOut = new Date(Date.parse(today) + 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  const matchesFilter = (l: Row, f: string) =>
    !f ||
    (f === "Due today"
      ? l.due > 0
      : f === "Due in 7 days"
        ? Boolean(l.next && l.next.day > today && l.next.day <= weekOut)
        : f === "Active"
          ? Boolean(l.balance)
          : f === "Review hold"
            ? Boolean(l.onHold)
            : l.status === f);
  const rows = list
    .filter(
      (l) =>
        match(l.name, l.model, l.phone.slice(-4), l.id.slice(0, 8)) &&
        matchesFilter(l, filter) &&
        (!enrollFilter || String(l.enrollment_status || "pending_scan") === enrollFilter),
    )
    .sort((a, b) => (a.next?.day || "z").localeCompare(b.next?.day || "z"));
  const emiFilterPills = [
    ["", "All"],
    ["On track", "Coming up"],
    ["Due in 7 days", "Due in 7 days"],
    ["Due today", "Due today"],
    ["Overdue", "Date passed"],
    ["Completed", "Completed"],
    ["Review hold", "Hold"],
  ] as const;
  const visibleLedger = (currentMonthOnly ? recent : ledger).filter(
    (entry) =>
      rows.some((loan) => loan.id === entry.loan) ||
      Boolean(search && !filter && match(entry.ref)),
  );
  const metrics = [
    [
      "Collected this month",
      sum(recent),
      HandCoins,
      "green",
      recent.filter((e) => !e.undo).length + " receipts",
      4,
      "",
    ],
    [
      "Due today",
      sum(list, "due"),
      Clock3,
      "orange",
      list.filter((l) => l.due).length + " installments",
      4,
      "Due today",
    ],
    [
      "Overdue",
      sum(list, "late"),
      TriangleAlert,
      "red",
      list.filter((l) => l.late).length + " agreements",
      4,
      "Overdue",
    ],
    [
      "Outstanding",
      sum(list, "balance"),
      IndianRupee,
      "blue",
      list.filter((l) => l.balance).length + " active agreements",
      3,
      "Active",
    ],
  ] as const;
  const byCustomer = new Map<string,Row[]>();
  for (const l of list) {
    if(l.return_closed_at) continue;
    if(!byCustomer.has(l.customer))byCustomer.set(l.customer,[]);
    byCustomer.get(l.customer)!.push(l);
  }
  const customerDirectory=useDirectory(customers.filter(c=>match(c.name,c.phone.slice(-4))&&(!branch||byCustomer.has(c.id))).map(c=>{
    const agreements=byCustomer.get(c.id)||[];
    const outstanding=sum(agreements,"balance");
    const tags=[!agreements.length?"No agreement":outstanding?"Active":"Completed"];
    if(agreements.some(l=>l.next?.day<today))tags.push("Overdue");
    if(agreements.some(l=>l.onHold))tags.push("Disputed");
    const activeAgreement=agreements.find(l=>l.next)||agreements[0];
    const nextDue=agreements.map(l=>l.next?.day).filter(Boolean).sort()[0]||"";
    return {...c,outstanding,tags,count:agreements.length,latestModel:activeAgreement?.model||"",branchName:activeAgreement?.branch||"",nextDue};
  }),true,branch+"|"+search);
  const availableIds=new Set(stock.map(d=>d.id));
  const inventoryDirectory=useDirectory(devices.filter(d=>(!branch||branch===d.branch)&&match(d.brand,d.model,d.serial,d.imei1_tail,d.imei2_tail)).map(d=>({...d,tags:[availableIds.has(d.id)?"Available":"Sold"]})).sort((a,b)=>Number(b.tags[0]==="Available")-Number(a.tags[0]==="Available")),false,branch+"|"+search);
  function table(heads: string[], body: React.ReactNode[]) {
    return (
      <div className="scroll">
        <table className={heads[3] === "Sales goal" ? "accounts" : ""}>
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
        {!body.length && <p className="empty">No matching records</p>}
      </div>
    );
  }
  const person = (l: Row) => (
    <button className="person" onClick={() => open(l)}>
      <span aria-hidden="true" className={"avatar a" + (l.phone.slice(-2) % 5)}>
        {initials(l.name)}
      </span>
      {l.name}
    </button>
  );
  function accounts(items: Row[]) {
    return table(
      ["Customer", "Device", "Next due", "Due amount", "Status", "Action"],
      items.map((l) => (
        <tr key={l.id}>
          <td>{person(l)}</td>
          <td>{l.model}</td>
          <td>
            {filter === "Due today"
              ? date(today, true)
              : l.next
                ? date(l.next.day, true)
                : "—"}
          </td>
          <td>
            <b>
              {money(filter === "Due today" ? l.due : l.next?.remaining || 0)}
            </b>
          </td>
          <td>
            <span className={"badge s" + statuses.indexOf(l.status)}>
              {l.status}
            </span>
            {l.onHold && " · Hold"}
          </td>
          <td>
            <button
              className="link"
              onClick={() =>
                open(
                  l,
                  l.balance && !l.onHold
                    ? "Record payment"
                    : "Agreement details",
                )
              }
            >
              {l.balance && !l.onHold ? "Collect" : "View"}{" "}
              <ChevronRight size={14} />
            </button>
          </td>
        </tr>
      )),
    );
  }
  function history(items: Row[]) {
    return table(
      ["Reference", "Date", "Net cash", "Receipt"],
      items.map((e) => (
        <tr key={e.id}>
          <td>{e.ref}</td>
          <td>{date(e.day, true)}</td>
          <td>{money(e.amount)}</td>
          <td>
            <button
              className="link"
              onClick={() => {
                pick(e.loan);
                setReceipt(e.id);
                show("Cash receipt");
              }}
            >
              View receipt
            </button>
          </td>
        </tr>
      )),
    );
  }
  function plan(items: Row[]) {
    return (
      <div className="emi-schedule-list">
        {items.map((x) => {
          const paid = Number(x.paid || 0);
          const amount = Number(x.amount);
          const rem = Math.max(0, amount - paid);
          const isPaid = paid >= amount;
          const isPartial = paid > 0 && !isPaid;
          const dpd = !isPaid && x.day < today ? Math.max(1, Math.floor((Date.parse(today) - Date.parse(x.day)) / 86400000)) : 0;
          const label = isPaid
            ? "Paid"
            : x.day < today
              ? isPartial
                ? "Partial · Late"
                : "Date passed"
              : x.day === today
                ? "Due today"
                : isPartial
                  ? "Partial"
                  : "Coming up";
          const cls = isPaid
            ? "st-released"
            : x.day < today
              ? "st-restricted"
              : x.day === today
                ? "st-reminder"
                : "st-active";
          return (
            <div key={x.seq} className={`emi-inst-card${isPaid ? " is-paid" : dpd > 0 ? " is-overdue" : ""}`}>
              <div className="emi-inst-head">
                <div className="emi-inst-title">
                  <span className="emi-inst-num">#{x.seq}</span>
                  <span>{date(x.day, true)}</span>
                </div>
                <span className={`financing-state-pill ${cls}`}>{label}</span>
              </div>
              <div className="emi-inst-body">
                <div className="emi-inst-amounts">
                  <strong className="ds-numeric">{money(amount)}</strong>
                  <small className="ds-numeric">
                    Paid {money(paid)}{rem > 0 ? ` · Due ${money(rem)}` : ""}{dpd > 0 ? ` · ${dpd}d late` : ""}
                  </small>
                </div>
                {!isPaid && current && !current.onHold && (
                  <button
                    type="button"
                    className="emi-inst-collect"
                    onClick={() => show("Record payment")}
                  >
                    Collect
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  const action =
    page === 1
      ? "Add customer"
      : page === 2
        ? "Add device"
        : page === 4
          ? "Record payment"
          : "New sale";
  const launch = () => {
    pick("");
    setRegistrationPrefill(undefined);
    setIssuedToken("");
    setEnrollmentEdit(false);
    show(action);
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    setBusy(true);
    fail("");
    try {
      if (modal === "Open Android registration" && workspace.lookupEnrollment) {
        const reference = enrollmentReference(f.registration);
        if (!reference) {
          fail("Enter a valid EMIGuard registration reference.");
          return;
        }
        const registration = await workspace.lookupEnrollment(reference);
        if (!registration) {
          fail("Registration not found in the selected shop.");
          return;
        }
        const latest = await snapshot();
        const device = latest.devices.find((item) => item.id === registration.device);
        if (branch && device?.branch !== branch) {
          fail("Select the registered device’s branch or All branches and try again.");
          return;
        }
        if (!device || device.sold || latest.loans.some((l) => l.device === device.id && !l.return_closed_at) ||
            !latest.customers.some((c) => c.id === registration.customer)) {
          fail("This registration is no longer available for a new sale.");
          return;
        }
        refresh(latest);
        setRegistrationPrefill({
          customerId: registration.customer,
          deviceId: registration.device,
          reference,
        });
        show("New sale");
        return;
      }
      let next = "";
      if (modal === "Add customer")
        await execute("customer", [shop, f.name.trim(), f.phone]);
      if (modal === "Remove customer access" && workspace.unlinkCustomer)
        await workspace.unlinkCustomer(id);
      if (modal === "Link customer account" && workspace.linkCustomer)
        await workspace.linkCustomer(id, f.email.trim());
      if (modal === "Add device") {
        const imei1 = String(f.imei1 || "").trim();
        const imei2 = String(f.imei2 || "").trim();
        if (workspace.compliance && (f.brand || imei1 || imei2 || f.purchasePrice || f.downPayment)) {
          await workspace.compliance.registerDevice({
            brand: String(f.brand || "").trim(),
            model: f.model.trim(),
            serial: f.serial.trim().toUpperCase(),
            imei1,
            imei2,
            branch: f.branch,
            purchasePrice: f.purchasePrice ? parseHundredths(f.purchasePrice) : null,
            downPayment: f.downPayment ? parseHundredths(f.downPayment) : null,
          });
        } else {
          await execute("device", [
            shop,
            f.model.trim(),
            f.serial.trim().toUpperCase(),
            f.branch,
          ]);
        }
      }
      if (modal === "Record payment") {
        if (!current || current.onHold) {
          fail("Collection is paused while a dispute is open.");
          return;
        }
        const paymentMode =
          f.paymentMode === "upi" || f.paymentMode === "bank_transfer"
            ? f.paymentMode
            : "cash";
        if (workspace.compliance && paymentMode !== "cash") {
          const postedId = await workspace.compliance.postPayment(
            id,
            parseHundredths(f.amount),
            f.ref.trim().toUpperCase(),
            paymentMode,
          );
          setReceipt(postedId);
        } else {
          const [r] = await execute("payment", [
            shop,
            id,
            parseHundredths(f.amount),
            f.ref.trim().toUpperCase(),
          ]);
          setReceipt(r.id);
        }
        next = "Cash receipt";
      }
      if (modal === "Signed handover" && current && workspace.compliance) {
        await workspace.compliance.recordHandover({
          loan: current.id,
          boxSealed: true,
          imeiMatched: true,
          kfsExplained: true,
          dpcDisclosed: true,
          signerName: f.signer.trim(),
        });
        next = "Agreement details";
      }
      if (modal === "Record device return" && current && workspace.compliance) {
        await workspace.compliance.recordReturn(current.device, f.reason.trim());
        next = "Agreement details";
      }
      if (modal === "Reverse payment" && entry) {
        await execute("reverse", [
          shop,
          id,
          -entry.amount,
          "REV-" + entry.id,
          entry.id,
          f.reason,
        ]);
        next = "Agreement details";
      }
      if (modal === "Open dispute") {
        await execute("dispute", [shop, id, f.reason]);
        next = "Agreement details";
      }
      if (modal === "Resolve dispute") {
        await execute("resolve", [f.reason, receipt]);
        next = "Agreement details";
      }
      try {
        refresh(await snapshot());
      } catch {
        setStale(true);
        return;
      }
      show(next);
    } catch (err: any) {
      fail(modal === "Open Android registration"
        ? "Could not load the registration. Check your connection and shop access."
        :
        err.code === "EM001"
          ? "Collection is paused while a dispute is open. Refresh to see the current agreement status."
          : err.code === "23505"
            ? "Duplicate phone, serial, assignment or payment reference."
            : err.message?.startsWith("Enter the")
              ? err.message
              : "Check the amounts, terms and required fields. The request could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }
  const field = (
    label: string,
    name: string,
    value = "",
    type = "text",
    props: Row = {},
  ) => (
    <label>
      {label}
      <input required name={name} type={type} defaultValue={value} {...props} />
    </label>
  );
  const cash = (
    label: string,
    name: string,
    value: string,
    min = 0,
    max = 10000000,
  ) => field(label + " (₹)", name, value, "number", { min, max, step: 0.01 });
  const confirm = (s: string) => (
    <label className="check">
      <input type="checkbox" required />
      {s}
    </label>
  );
  const button = (s: string) => (
    <button disabled={busy} className="primary">
      {busy ? "Saving…" : s}
    </button>
  );
  const print = (
    <button type="button" className="outline" onClick={() => window.print()}>
      <Printer />
      Print / Save PDF
    </button>
  );
  const alerts = list.filter((l) => l.late || l.due);

  if (stale)
    return (
      <div className="loading">
        The change may have been saved. Reload to verify before retrying.{" "}
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    );
  return (
    <div className={dark ? "app dark" : "app"} data-compact={compact} onKeyDown={e => {
      if (e.key === "Escape" && menu) toggle(false);
      if (e.defaultPrevented || !(e.target instanceof HTMLButtonElement) || e.target.getAttribute("role") !== "tab") return;
      const tabGroup = e.target.closest('[role="tablist"], nav[aria-label]');
      if (!tabGroup) return;
      const tabs = Array.from(tabGroup.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      const index = tabs.indexOf(e.target);
      let nextIndex: number | undefined;
      if (e.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      if (e.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") nextIndex = 0;
      if (e.key === "End") nextIndex = tabs.length - 1;
      if (nextIndex !== undefined) {
        e.preventDefault();
        tabs[nextIndex]?.click();
        tabs[nextIndex]?.focus();
      }
    }}>
      {menu && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={menu ? "visible" : ""}>
        <div className="brand">
          <ShieldCheck />
          Safety<span>Guard</span>
        </div>
        <div className="shop">
          <Store />
          <div>
            {workspace.name}
            <small>{signOut ? "Staff workspace" : "Ahmedabad, IN"}</small>
          </div>
        </div>
        <nav>
          {([0, 3, 1, 2, 4, 12, 6, 7, 17, -1] as const).map((section) => {
            const secondary = [5, 8, 9, 10, 11, 13, 14, 16];
            const links = (section === -1 ? secondary : [section]).map((i) => {
            const p = pages[i];
            if (i === 16 && !import.meta.env.DEV) return null;
            if (i === 17 && (!platformAdminChecked || !isPlatformAdmin)) return null;
            if (i === 14 && (!owner || !workspace.compliance)) return null;
            if (i === 13 && !workspace.push) return null;
            if (i === 12 && !workspace.shift) return null;
            if (clerk && i !== 2 && i !== 7 && i !== 11) return null;
            const Icon = icons[i];
            const tourAttr =
              i === 0
                ? "nav-dashboard"
                : i === 10
                  ? "nav-compatibility"
                  : i === 11
                    ? "nav-learning"
                    : undefined;
            return (
              <div key={p}>
                <button
                  data-tour={tourAttr}
                  aria-current={page === i ? "page" : undefined}
                  className={page === i ? "active" : ""}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {i === 0 ? "Overview" : i === 17 ? "Super Admin" : p}
                </button>
              </div>
            );
            });
            return section === -1 ? (
              <Fragment key="staff-tools">
                {owner && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab(workspace.staff ? "staff" : workspace.branchAdmin ? "branches" : "general");
                      go(7);
                    }}
                  >
                    <UserCheck />
                    Staff &amp; Branches
                  </button>
                )}
                <details className="secondary-nav" open={secondary.includes(page) || undefined}>
                  <summary>More tools</summary>
                  {links}
                </details>
              </Fragment>
            ) : links;
          })}
        </nav>
        {!signOut && <div className="simulation">Local demo workspace</div>}
        <button className="profile" onClick={() => go(7)}>
          <span className="avatar">{initials(workspace.user)}</span>
          <div title={workspace.user}>
            {workspace.user}
            <small>{role}</small>
          </div>
          <ChevronRight />
        </button>
        {signOut && (
          <button
            className="outline u-signout-btn"
            onClick={signOut}
          >
            Sign out
          </button>
        )}
      </aside>
      <main>
        <header>
          <button className="nav-collapse" aria-expanded={!compact} aria-label={compact ? "Expand navigation" : "Collapse navigation"}
            title={compact ? "Expand navigation" : "Collapse navigation"}
            onClick={() => { localStorage.navCompact = compact ? "no" : "yes"; setCompact(!compact); }}>
            <Menu />
          </button>
          <button
            className="mobile"
            aria-label="Navigation"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <div className="search" data-tour="global-search">
            <Search />
            <input
              aria-label="Search records"
              placeholder={
                window.innerWidth < 760
                  ? "Search…"
                  : "Search customers, devices, agreements..."
              }
              value={search}
              onChange={(e) => {
                find(e.target.value);
                limit(12);
                if (![1, 2, 3, 4, 8].includes(page)) {
                  setPage(clerk ? 2 : 3);
                  select("");
                }
              }}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => find("")}>
                <X />
              </button>
            )}
          </div>
          <label className="branch" data-tour="branch-filter">
            <MapPin />
            <select
              value={branch}
              aria-label="Branch"
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button
            className="lc-help-btn"
            aria-label="Help and product tour"
            title="Show me how"
            onClick={() => (page === 11 ? setTourOpen(true) : go(11))}
          >
            <HelpCircle />
            <span>Help</span>
          </button>
          <button
            type="button"
            className="lc-help-btn"
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
            title={dark ? "Light theme" : "Dark theme"}
            onClick={toggleTheme}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="bell"
            aria-label="Collection alerts"
            onClick={() => show("Collection alerts")}
          >
            <Bell />
            {!!alerts.length && <i />}
          </button>
        </header>
        <article className={page === 0 ? "dashboard-page" : undefined} data-page={page}>
          <div className="row title">
            <div>
              <h1>
                {page === 0
                  ? `Welcome back, ${workspace.user.split(/\s+/)[0]}`
                  : page === 3
                    ? "Allocating Assets & Gift Release"
                    : pages[page]}
              </h1>
              {page === 0 && (
                <p className="dashboard-subtitle">
                  Your portfolio overview for today.
                </p>
              )}
              {workspace.watch && <small className="sync-state" role="status" data-live={connection==="Live"&&!syncError}>
                {syncError ? "Refresh failed · Retrying" : connection}
              </small>}
              <small>
                <CalendarDays />
                {new Date(today + "T12:00:00").toLocaleDateString("en-IN", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </small>
            </div>
            {page < 5 && (owner || page === 4 || (clerk && page === 2)) && (
              <button className="primary" data-tour="primary-action" onClick={launch}>
                <Plus />
                {action}
              </button>
            )}
          </div>
          {page === 0 && (
            <>
              <div className="metrics dashboard-metrics">
                {metrics.map(([label, value, Icon, color, sub, i, f]) => (
                  <button
                    key={label}
                    data-tone={color}
                    onClick={() => go(i, f, label === "Collected this month")}
                  >
                    <div className="row">
                      <span>{label}</span>
                      <em className={color}>
                        <Icon />
                      </em>
                    </div>
                    <strong>{money(value)}</strong>
                    <small>{sub}</small>
                  </button>
                ))}
              </div>

              <Tabs<DashboardSection>
                id="dashboard-sections"
                label="Dashboard sections"
                active={dashboardTab}
                onChange={changeDashboardTab}
                className="dashboard-section-tabs"
                items={[
                  { key: "overview", label: "Overview" },
                  ...(owner ? [{ key: "staff" as const, label: "Team activity" }] : []),
                  { key: "emis", label: "EMI watchlist" },
                  ...(owner ? [{ key: "devices" as const, label: "Device controls" }] : []),
                  { key: "insights", label: "Insights" },
                ]}
              />
              <div
                id={`dashboard-sections-panel-${encodeURIComponent(dashboardTab)}`}
                role="tabpanel"
                aria-labelledby={`dashboard-sections-tab-${encodeURIComponent(dashboardTab)}`}
                tabIndex={0}
                className="dashboard-tab-panel"
              >
                {dashboardTab === "overview" && (
                  <div className="dashboard-overview-panels">
                    <PortfolioPulse
                      loans={list}
                      ledger={ledger}
                      today={today}
                      customers={branch ? new Set(list.map((l) => l.customer)).size : customers.length}
                      go={go}
                      branch={branch}
                      branches={branches}
                      onBranchChange={setBranch}
                      dateValue={portfolioDate}
                      onDateChange={setPortfolioDate}
                      periodDays={insightsPeriod}
                      onPeriodChange={setInsightsPeriod}
                    />
                    {owner && workspace.summary && (
                      <section className="dashboard-widget dashboard-operations">
                        <div className="dashboard-widget-heading">
                          <div>
                            <span className="dashboard-eyebrow">DEVICE &amp; CASH</span>
                            <h2>Operations snapshot</h2>
                          </div>
                        </div>
                        <Operations
                          key={branch}
                          branch={branch}
                          revision={deviceRevision + "-" + cashRevision}
                          load={workspace.summary}
                          go={go}
                        />
                      </section>
                    )}
                  </div>
                )}
                {dashboardTab === "staff" && owner && (
                  <TeamPerformance
                    workspace={workspace}
                    loans={list}
                    payments={ledger}
                    onManage={() => {
                      setSettingsTab("staff");
                      go(7);
                    }}
                  />
                )}
                {dashboardTab === "emis" && (
                  <UpcomingEmis loans={list} today={today} open={open} />
                )}
                {dashboardTab === "devices" && owner && (
                  <DeviceFinancing
                    key={`dashboard-device-${branch}`}
                    compact
                    initialLoan={rows.find((loan) => loan.balance > 0)?.id}
                    revision={deviceRevision}
                    workspace={workspace}
                    loans={list}
                    today={today}
                    branch={branch}
                    search=""
                    onOpenAgreement={(loan) => open(loan, "Agreement details", "device")}
                    onOpenFullControls={() => go(8)}
                  />
                )}
                {dashboardTab === "insights" && (
                  <PortfolioPulse
                    loans={list}
                    ledger={ledger}
                    today={today}
                    customers={branch ? new Set(list.map((l) => l.customer)).size : customers.length}
                    go={go}
                    branch={branch}
                    branches={branches}
                    onBranchChange={setBranch}
                    dateValue={portfolioDate}
                    onDateChange={setPortfolioDate}
                    periodDays={insightsPeriod}
                    onPeriodChange={setInsightsPeriod}
                    showSummary={false}
                    showInsights
                  />
                )}
              </div>
            </>
          )}
          {page === 1 && (() => {
            const visibleIds = customerDirectory.items.map((c) => c.id);
            const activeSelected = customerDirectory.items.filter((c) => selectedCustomers.includes(c.id));
            const allChecked = visibleIds.length > 0 && activeSelected.length === visibleIds.length;
            const exportSelected = () => {
              if (!activeSelected.length) return;
              const lines = [
                ["Customer", "Phone", "Agreements", "Balance", "Status", "Contact consent"].map(csvCell).join(","),
                ...activeSelected.map((c) => [
                  c.name,
                  mask(c.phone),
                  c.count,
                  (c.outstanding / 100).toFixed(2),
                  c.tags.at(-1) || "",
                  "Recorded",
                ].map(csvCell).join(",")),
              ];
              const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = "emiguard-customers.csv";
              a.click();
              URL.revokeObjectURL(url);
            };
            const showActions = Boolean(owner && workspace.documents);
            return (
              <section className={"directory customers " + customerDirectory.view}>
                {customerDirectory.controls}
                <div className="cust-toolbar-row">
                  {owner && workspace.archive ? (
                    <Archive
                      kind="customer"
                      records={data.customers.filter((c) => !loans.some((l) => l.customer === c.id))}
                      save={workspace.archive}
                      reload={async () => refresh(await snapshot())}
                    />
                  ) : (
                    <span />
                  )}
                  {activeSelected.length > 0 && (
                    <div className="cust-selection-bar" role="region" aria-label="Selected customers">
                      <span>{activeSelected.length} selected</span>
                      <button type="button" className="cust-sel-btn" onClick={exportSelected}>
                        <Download size={14} /> Export CSV
                      </button>
                      <button
                        type="button"
                        className="cust-sel-btn subtle"
                        onClick={() => setSelectedCustomers([])}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <div className="scroll cust-table-wrap">
                  <table className="cust-table">
                    <thead>
                      <tr>
                        <th className="cust-check-col">
                          <label className="cust-check" aria-label="Select all customers on this page">
                            <input
                              type="checkbox"
                              checked={allChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedCustomers((prev) => Array.from(new Set([...prev, ...visibleIds])));
                                } else {
                                  setSelectedCustomers((prev) => prev.filter((cid) => !visibleIds.includes(cid)));
                                }
                              }}
                            />
                            <span className="cust-check-box" aria-hidden="true">
                              {allChecked && <Check size={11} strokeWidth={3} />}
                            </span>
                          </label>
                        </th>
                        <th>Customer</th>
                        <th>Phone</th>
                        <th>Agreements</th>
                        <th>Balance</th>
                        <th>Status</th>
                        <th>Consent</th>
                        {showActions && <th className="cust-actions-col">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {customerDirectory.items.map((c) => {
                        const status = String(c.tags.at(-1) || "No agreement");
                        const checked = selectedCustomers.includes(c.id);
                        const avatarTone = Number(String(c.phone || "").slice(-2)) % 5;
                        const dueLabel = c.outstanding > 0
                          ? (c.nextDue ? `Due ${date(c.nextDue, true)}` : "Active balance")
                          : c.count > 0
                            ? "Settled"
                            : "No balance";
                        return (
                          <tr
                            key={c.id}
                            data-status={status}
                            data-selected={checked ? "true" : undefined}
                          >
                            <td className="cust-check-col">
                              <label className="cust-check" aria-label={`Select ${c.name}`}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedCustomers((prev) =>
                                      e.target.checked
                                        ? Array.from(new Set([...prev, c.id]))
                                        : prev.filter((cid) => cid !== c.id),
                                    );
                                  }}
                                />
                                <span className="cust-check-box" aria-hidden="true">
                                  {checked && <Check size={11} strokeWidth={3} />}
                                </span>
                              </label>
                            </td>
                            <td className="cust-primary-cell">
                              <button
                                type="button"
                                className="cust-person"
                                onClick={() => {
                                  go(3);
                                  find(c.name);
                                }}
                              >
                                <span aria-hidden="true" className={"avatar a" + (Number.isNaN(avatarTone) ? 0 : avatarTone)}>
                                  {initials(c.name)}
                                </span>
                                <span className="cust-stack">
                                  <span className="cust-name">{c.name}</span>
                                  <small className="cust-sub">{c.latestModel || "No financed device"}</small>
                                </span>
                              </button>
                            </td>
                            <td data-title="Phone">
                              <span className="cust-mono">{mask(c.phone)}</span>
                            </td>
                            <td data-title="Agreements">
                              <span className="cust-stack">
                                <span className="cust-primary-text">
                                  {c.count} {c.count === 1 ? "agreement" : "agreements"}
                                </span>
                                <small className="cust-sub">{c.branchName || "—"}</small>
                              </span>
                            </td>
                            <td data-title="Balance">
                              <span className="cust-stack">
                                <strong className="cust-amount">{money(c.outstanding)}</strong>
                                <small className="cust-sub">{dueLabel}</small>
                              </span>
                            </td>
                            <td data-title="Status">
                              <span className="cust-status" data-status={status}>
                                <i aria-hidden="true" />
                                {status}
                              </span>
                            </td>
                            <td data-title="Consent">
                              <span className="cust-consent">
                                <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                                Recorded
                              </span>
                            </td>
                            {showActions && (
                              <td className="record-actions cust-actions-cell">
                                <button
                                  type="button"
                                  className="cust-icon-btn is-info"
                                  aria-label="Private documents"
                                  title="Private documents"
                                  onClick={() => {
                                    pick(c.id);
                                    show("Private documents");
                                  }}
                                >
                                  <FileText size={15} />
                                </button>
                                {workspace.linkCustomer && (
                                  <button
                                    type="button"
                                    className="cust-icon-btn is-neutral"
                                    aria-label="Link account"
                                    title="Link customer account"
                                    onClick={() => {
                                      pick(c.id);
                                      show("Link customer account");
                                    }}
                                  >
                                    <Link2 size={15} />
                                  </button>
                                )}
                                {workspace.unlinkCustomer && (
                                  <button
                                    type="button"
                                    className="cust-icon-btn is-danger"
                                    aria-label="Remove access"
                                    title="Remove customer access"
                                    onClick={() => {
                                      pick(c.id);
                                      show("Remove customer access");
                                    }}
                                  >
                                    <UserMinus size={15} />
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!customerDirectory.items.length && (
                    <p className="empty">No matching records</p>
                  )}
                </div>
                {customerDirectory.footer}
              </section>
            );
          })()}
          {page === 2 && (
            <section className={"directory devices "+inventoryDirectory.view}>{inventoryDirectory.controls}
              {owner && workspace.archive && <Archive kind="device" records={data.devices.filter(d=>!d.sold&&(!branch||d.branch===branch))} save={workspace.archive} reload={async()=>refresh(await snapshot())} />}
              {owner && workspace.lookupEnrollment && (
                <div className="row pad">
                  <h2>Device inventory</h2>
                  <button className="outline" onClick={() => {
                    setRegistrationPrefill(undefined);
                    show("Open Android registration");
                  }}>Open Android registration</button>
                </div>
              )}
              {table(
                ["Model", "Serial", "Branch", "Status"],
                inventoryDirectory.items
                  .map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.model}</strong></td>
                      <td data-title="Serial">{mask(d.serial)}</td>
                      <td data-title="Branch">{d.branch}</td>
                      <td data-title="Status"><span className="record-chip" data-status={d.tags[0]}>{d.tags[0]}</span></td>
                    </tr>
                  )),
              )}
            {inventoryDirectory.footer}
            </section>
          )}
          {page === 3 && (workspace.securityIncidentIndex || workspace.returns) && (
            <div className="ds-tabs ds-tabs-segmented sale-view-tabs" role="group" aria-label="Sales view">
              <button type="button" className={saleView === "sales" ? "ds-tab is-active" : "ds-tab"} aria-pressed={saleView === "sales"} onClick={() => setSaleView("sales")}>All sales</button>
              {workspace.securityIncidentIndex && <button type="button" className={saleView === "incidents" ? "ds-tab is-active" : "ds-tab"} aria-pressed={saleView === "incidents"} onClick={() => setSaleView("incidents")}>Security incidents</button>}
              {workspace.returns && <button type="button" className={saleView === "returns" ? "ds-tab is-active" : "ds-tab"} aria-pressed={saleView === "returns"} onClick={() => setSaleView("returns")}>Returns &amp; replacements</button>}
            </div>
          )}
          {(page === 4 || (page === 3 && saleView === "sales")) && (
            <section>
              <div className="pad filter-header">
                <h2>
                  {page === 3 ? "Sales" : "EMI schedule"} ({rows.length})
                </h2>
                <div className="filter-pills" role="tablist" aria-label="EMI due status filter">
                  {emiFilterPills.map(([key, label]) => {
                    const n = list.filter((l) => matchesFilter(l, key)).length;
                    return (
                      <button
                        key={label}
                        type="button"
                        className={filter === key ? "filter-pill active" : "filter-pill"}
                        onClick={() => {
                          select(key);
                          limit(12);
                        }}
                      >
                        {label} <span className="pill-count">{n}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {page === 3 ? (
                <Grid<Row & { id: string }>
                  name="Sales"
                  items={rows.map((sale) => ({ ...sale, id: sale.id }))}
                  allowExport={owner}
                  defaultView="list"
                  className="sales-records-grid"
                  toolbarExtra={
                    <select
                      className="ds-select ds-select-sm"
                      aria-label="Filter sales by enrollment status"
                      value={enrollFilter}
                      onChange={(e) => setEnrollFilter(e.target.value)}
                    >
                      <option value="">All enrollment states</option>
                      {(Object.keys(ENROLLMENT_LABELS) as EnrollmentStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {ENROLLMENT_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  }
                  columns={[
                  { label: "Sale ID", value: (sale) => sale.id.slice(0, 8), priority: 1, render: (sale) => (
                    <button type="button" className="link ds-mono" onClick={() => open(sale)}>{sale.id.slice(0, 8)}</button>
                  ) },
                  { label: "Customer", value: (sale) => sale.name, render: person, priority: 1 },
                  { label: "Mobile", value: (sale) => String(sale.phone || "").trim().length > 4 ? String(sale.phone).trim() : mask(String(sale.phone || "")), render: (sale) => {
                    const raw = String(sale.phone || "").trim();
                    const full = raw.length > 4;
                    return (
                      <span
                        className="ds-mono"
                        title={full ? undefined : "Last 4 digits only — full mobile number is restricted by database privacy rules"}
                      >
                        {full ? raw : mask(raw)}
                      </span>
                    );
                  }, priority: 3 },
                  { label: "Device", value: (sale) => sale.model, priority: 2 },
                  { label: "Sale amount", value: (sale) => sale.price, render: (sale) => money(sale.price), numeric: true, priority: 2 },
                  { label: "Down payment", value: (sale) => sale.deposit, render: (sale) => money(sale.deposit), numeric: true, priority: 3 },
                  { label: "Financed", value: (sale) => sale.price - sale.deposit, render: (sale) => money(sale.price - sale.deposit), numeric: true, priority: 3 },
                  { label: "Paid", value: (sale) => sale.paid, render: (sale) => money(sale.paid), numeric: true, priority: 2 },
                  { label: "Outstanding", value: (sale) => sale.balance, render: (sale) => money(sale.balance), numeric: true, priority: 1 },
                  { label: "Next EMI", value: (sale) => sale.next?.day || "", render: (sale) => sale.next ? date(sale.next.day, true) : "—", priority: 2 },
                  { label: "Payment status", value: (sale) => sale.onHold ? "Hold" : sale.status, render: (sale) => <StatusBadge status={sale.onHold ? "Hold" : sale.status} />, priority: 1 },
                  { label: "Enrollment", value: (sale) => ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending", render: (sale) => <StatusBadge status={String(sale.enrollment_status || "pending_scan")} label={ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending"} />, priority: 2 },
                  { label: "Actions", action: true, value: () => "", render: (sale) => (
                    <div className="sale-row-actions">
                      {sale.balance > 0 && !sale.onHold && <button type="button" className="link" onClick={() => open(sale, "Record payment")}>Collect</button>}
                      {!clerk && <button type="button" className="link" onClick={() => { open(sale, "Agreement details", "device"); setShowSaleDevice(true); }}>Manage device</button>}
                    </div>
                  ) },
                ]} />
              ) : accounts(rows.slice(0, count))}
              {page === 4 && count < rows.length && (
                <button
                  className="outline more"
                  onClick={() => limit(count + 20)}
                >
                  Show more
                </button>
              )}
            </section>
          )}
          {page === 4 && (
            <section>
              <div className="pad">
                <h2>
                  {currentMonthOnly
                    ? "Cash ledger · This month"
                    : "Cash ledger"}
                </h2>
                {currentMonthOnly && (
                  <button
                    className="outline"
                    onClick={() => {
                      setCurrentMonthOnly(false);
                      limit(12);
                    }}
                  >
                    Show all dates
                  </button>
                )}
              </div>
              {history(visibleLedger.slice(0, count))}
              {visibleLedger.length > count && (
                <button
                  className="outline more"
                  onClick={() => limit(count + 20)}
                >
                  Show more
                </button>
              )}
            </section>
          )}
          {page === 5 && (
            <section>
              {table(
                ["Customer", "Reason", "Status"],
                cases
                  .filter((c) => list.some((l) => l.id === c.loan))
                  .map((c) => (
                    <tr key={c.id}>
                      <td>{person(list.find((l) => l.id === c.loan)!)}</td>
                      <td>{c.reason}</td>
                      <td>{c.resolution || "Review hold"}</td>
                    </tr>
                  )),
              )}
              <div className="pad">
                Open an agreement to submit or resolve a dispute.
              </div>
            </section>
          )}
          {page === 3 && saleView === "incidents" && workspace.securityIncidentIndex && (
            <SecurityIncidentIndex api={workspace.securityIncidentIndex} loans={list} revision={deviceRevision} openSale={open} />
          )}
          {page === 3 && saleView === "returns" && workspace.returns && <Suspense fallback={<p role="status">Loading returns…</p>}>
            <Returns key={branch} shopName={workspace.name} owner={owner} api={workspace.returns} loans={list} stock={stock} revision={deviceRevision} reload={async()=>refresh(await snapshot())}/>
          </Suspense>}
          {page === 14 && (owner && workspace.compliance ? (
            <OwnerPayments workspace={workspace} settings={()=>setPage(7)}/>
          ) : (
            <section className="panel">
              <h2>Payments &amp; UPI Verification</h2>
              <p>Hosted UPI verification is available when connected to Supabase staging. In local simulation mode, open any sale from <strong>Sales</strong> to record EMI payments and inspect receipts.</p>
              <button type="button" className="primary" onClick={() => go(3)}>Open Sales</button>
            </section>
          ))}
          {page === 13 && (workspace.push ? (
            <Suspense fallback={<p role="status">Loading diagnostics…</p>}>
              <PushConsole load={workspace.push} loans={list} branch={branch} revision={deviceRevision} />
            </Suspense>
          ) : (
            <section className="panel">
              <h2>Push diagnostics</h2>
              <p>FCM push delivery logs require hosted Supabase and Firebase configuration. Device commands and simulated ACKs are ready in <strong>Device financing</strong> or directly inside any opened sale.</p>
              <button type="button" className="primary" onClick={() => go(8)}>Open Device financing</button>
            </section>
          ))}
          {page === 12 && !clerk && (workspace.shift ? (
            <Shifts revision={cashRevision} key={"shift-"+shop} owner={owner} branches={branches} api={workspace.shift} />
          ) : (
            <section className="panel">
              <h2>Cash management</h2>
              <p>Shift handover and cash close ledgers run on hosted Supabase. In local simulation mode, review live collections under <strong>Reports</strong>.</p>
              <button type="button" className="primary" onClick={() => go(6)}>Open Reports</button>
            </section>
          ))}
          {[6,12].includes(page) && !clerk && workspace.cashClose && (
            <CashClose revision={cashRevision} key={shop} api={workspace.cashClose} />
          )}
          {page === 15 && (workspace.returns ? (
            <Suspense fallback={<p role="status">Loading returns…</p>}>
              <Returns key={branch} shopName={workspace.name} owner={owner} api={workspace.returns} loans={list} stock={stock} revision={deviceRevision} reload={async()=>refresh(await snapshot())}/>
            </Suspense>
          ) : (
            <section className="panel">
              <h2>Returns &amp; refunds</h2>
              <p>Full return &amp; refund workflows require hosted Supabase. In local simulation mode, manage agreements and dispute holds directly in <strong>Sales</strong> or <strong>Disputes</strong>.</p>
              <button type="button" className="primary" onClick={() => go(3)}>Open Sales</button>
            </section>
          ))}
          {page === 6 && (
            <section className="panel">
              <h2>Portfolio summary · {branch || "All branches"}</h2>
              {[
                ["Sale value", sum(list, "price")],
                ["Down payments", sum(list, "deposit")],
                [
                  "Financed principal",
                  sum(list, "price") - sum(list, "deposit"),
                ],
                [
                  "Interest",
                  sum(list, "total") -
                    sum(list, "price") +
                    sum(list, "deposit") -
                    sum(list, "fee"),
                ],
                ["Fees", sum(list, "fee")],
                ["Net EMI collections", sum(ledger)],
                ["Outstanding", sum(list, "balance")],
                ["Overdue", sum(list, "late")],
              ].map(([k, v]) => (
                <p key={k} className="row">
                  {k}
                  <b>{money(+v)}</b>
                </p>
              ))}
              <button
                className="outline"
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(
                    new Blob(
                      [
                        [
                          "Date,Entry ID,Amount (paise)",
                          ...ledger.map((e) =>
                            [csvCell(e.day), csvCell(e.id), csvCell(e.amount)].join(","),
                          ),
                        ].join("\n"),
                      ],
                      { type: "text/csv" },
                    ),
                  );
                  a.download = "cash-ledger.csv";
                  a.click();
                  URL.revokeObjectURL(a.href);
                }}
              >
                <Download />
                Export ledger
              </button>
            </section>
          )}
          {page === 7 && (workspace.staff || workspace.branchAdmin || workspace.integrations) && (
            <div className="ds-tabs ds-tabs-segmented sale-view-tabs settings-tabs" role="tablist" aria-label="Settings sections">
              <button type="button" role="tab" aria-selected={settingsTab === "general"} className={settingsTab === "general" ? "ds-tab is-active" : "ds-tab"} onClick={() => setSettingsTab("general")}>
                Shop &amp; Theme
              </button>
              {workspace.staff && (
                <button type="button" role="tab" aria-selected={settingsTab === "staff"} className={settingsTab === "staff" ? "ds-tab is-active" : "ds-tab"} onClick={() => setSettingsTab("staff")}>
                  Staff
                </button>
              )}
              {workspace.branchAdmin && (
                <button type="button" role="tab" aria-selected={settingsTab === "branches"} className={settingsTab === "branches" ? "ds-tab is-active" : "ds-tab"} onClick={() => setSettingsTab("branches")}>
                  Branches
                </button>
              )}
              {workspace.integrations && (
                <button type="button" role="tab" aria-selected={settingsTab === "integrations"} className={settingsTab === "integrations" ? "ds-tab is-active" : "ds-tab"} onClick={() => setSettingsTab("integrations")}>
                  Integrations
                </button>
              )}
              {owner && (
                <button type="button" role="tab" aria-selected={settingsTab === "data"} className={settingsTab === "data" ? "ds-tab is-active" : "ds-tab"} onClick={() => setSettingsTab("data")}>
                  Data management
                </button>
              )}
            </div>
          )}
          {page === 7 && settingsTab === "data" && owner && (
            <DataManagement
              workspace={workspace}
              customers={data.customers}
              devices={data.devices}
              loans={data.loans}
              inventoryIntegrationEnabled={inventoryIntegrationEnabled}
              onToggleInventoryIntegration={async (enabled) => {
                if (workspace.dataManagement) {
                  const saved = await workspace.dataManagement.setInventoryIntegration(enabled);
                  writeInventoryIntegrationSetting(saved);
                  setInventoryIntegrationEnabled(saved);
                  refresh(await snapshot());
                } else {
                  writeInventoryIntegrationSetting(enabled);
                  setInventoryIntegrationEnabled(enabled);
                }
              }}
              onOpenAgreement={(loan) => open(loan)}
              onReload={async () => refresh(await snapshot())}
            />
          )}
          {page === 7 && settingsTab === "integrations" && workspace.integrations && <Integrations key={shop} api={workspace.integrations}/>}
          {page === 7 && settingsTab === "branches" && workspace.branchAdmin && <BranchAdmin api={workspace.branchAdmin} branches={branches} revision={staffRevision} />}
          {page === 7 && settingsTab === "staff" && workspace.staff && <Staff key={shop+"-"+branch} revision={staffRevision} workspace={workspace} loans={list} reload={async()=>refresh(await snapshot())} inventory={()=>{find("");setPage(2)}} />}
          {page === 7 && settingsTab === "general" && <ComplianceSettings workspace={workspace} />}
          {page === 8 && !clerk && (
            <DeviceFinancing revision={deviceRevision}
              workspace={workspace}
              loans={rows}
              today={today}
              branch={branch}
              search={search}
              onOpenAgreement={(loan) => open(loan)}
            />
          )}
          {page === 9 && !clerk && (
            <Guarantors
              workspace={workspace}
              loans={list}
              search={search}
              onOpenAgreement={(loan) => open(loan)}
            />
          )}
          {page === 10 && !clerk && (
            <DeviceCompatibility workspace={workspace} />
          )}
          {page === 11 && (
            <Suspense fallback={<div className="loading">Loading Learning Center…</div>}>
              <LearningCenter
                onLaunchTour={() => setTourOpen(true)}
                onNavigate={(idx) => go(idx)}
              />
            </Suspense>
          )}
          {page === 16 && (
            <Suspense fallback={<div className="loading">Loading design system…</div>}>
              <DesignSystemPreview />
            </Suspense>
          )}
          {page === 7 && settingsTab === "general" && (
            <section className="panel u-stack-md">
              <h2>{workspace.name}</h2>
              <p>
                {workspace.user} · {role}
              </p>
              {signOut ? (
                <p>Connected to Supabase staging.</p>
              ) : (
                <p>
                  Local simulation only. Use fictional information. Records stay
                  in this browser.
                </p>
              )}
              {workspace.changeShop && (
                <button className="outline" onClick={workspace.changeShop}>
                  Switch shop
                </button>
              )}
              <div className="settings-grid">
                <label>
                  Appearance theme
                  <select
                    aria-label="Appearance theme"
                    value={themeMode}
                    onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
                  >
                    <option value="system">System default</option>
                    <option value="light">Light theme</option>
                    <option value="dark">Dark theme</option>
                  </select>
                </label>
                <label>
                  Display density
                  <select
                    aria-label="Display density"
                    value={density}
                    onChange={(e) => setDensity(e.target.value as DensityMode)}
                  >
                    <option value="compact">Compact (default)</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={dark}
                  onChange={toggleTheme}
                />
                Dark theme
              </label>
            </section>
          )}
          {page === 7 && owner && (() => {
            const sb = connectHosted();
            if (!sb) return null;
            return (
              <Suspense fallback={<p className="empty">Loading SaaS modules…</p>}>
                <section className="panel" style={{ marginTop: 12 }}>
                  <h2>Corporate Workspace</h2>
                  <div className="pills" style={{ marginTop: 8, marginBottom: 14 }}>
                    {([
                      ["branding", "Branding"],
                      ["setup", "Company Setup"],
                      ["team", "Team & Org"],
                      ["reports", "Compliance Reports"],
                      ["support", "Support Cases"],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={corpTab === key ? "primary" : "outline"}
                        onClick={() => setCorpTab(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {corpTab === "branding" && <CorporateBrandingLazy client={sb} company={workspace.shop} canManage={owner} />}
                  {corpTab === "setup" && <CorporateSetupLazy client={sb} company={workspace.shop} revision={0} canManage={owner} />}
                  {corpTab === "team" && <CorporateManagementLazy client={sb} company={workspace.shop} />}
                  {corpTab === "reports" && <CorporateComplianceReportLazy client={sb} company={workspace.shop} revision={0} />}
                  {corpTab === "support" && <CorporateSupportCasesLazy client={sb} company={workspace.shop} platform={false} />}
                </section>
              </Suspense>
            );
          })()}
          {page === 17 && platformAdminChecked && isPlatformAdmin && (() => {
            const sb = connectHosted();
            if (!sb) {
              return (
                <section className="panel" role="alert">
                  Platform administration is unavailable while offline.
                </section>
              );
            }
            const platformTabs = [
              { key: "overview" as const, label: "Overview & Keys" },
              { key: "applications" as const, label: "Company Applications" },
            ];
            return (
              <Suspense fallback={<p className="empty">Loading platform administration…</p>}>
                <section className="panel platform-admin-route">
                  <div className="platform-admin-heading">
                    <div>
                      <span className="dashboard-eyebrow">PLATFORM ACCESS</span>
                      <h2>Super Admin</h2>
                      <p>Manage company access and review applications.</p>
                    </div>
                    <button type="button" className="outline" onClick={() => go(7)}>
                      Corporate workspace
                    </button>
                  </div>
                  <Tabs
                    id="platform-admin-sections"
                    label="Platform administration sections"
                    active={platformTab}
                    onChange={setPlatformTab}
                    className="platform-admin-tabs"
                    items={platformTabs}
                  />
                  <div
                    id={`platform-admin-sections-panel-${encodeURIComponent(platformTab)}`}
                    role="tabpanel"
                    aria-labelledby={`platform-admin-sections-tab-${encodeURIComponent(platformTab)}`}
                    tabIndex={0}
                    className="platform-admin-panel"
                  >
                    {platformTab === "overview" && (
                      <CorporatePlatformLazy client={sb} revision="0" />
                    )}
                    {platformTab === "applications" && (
                      <CorporateApplicationsLazy review={true} workspace={false} />
                    )}
                  </div>
                </section>
              </Suspense>
            );
          })()}
        </article>
      </main>
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        {[
          { idx: 0, label: "Home", Icon: LayoutDashboard },
          { idx: 1, label: "Workers", Icon: Users },
          { idx: 3, label: "Assets", Icon: Files },
          { idx: 8, label: "Devices", Icon: Shield },
          { idx: 7, label: "Settings", Icon: Settings },
        ].map(({ idx, label, Icon }) => (
          <button
            key={idx}
            type="button"
            className={page === idx ? "mobile-nav-item is-active" : "mobile-nav-item"}
            onClick={() => {
              if (window.location.hash === PLATFORM_ADMIN_HASH) {
                window.history.replaceState(
                  null,
                  "",
                  window.location.pathname + window.location.search,
                );
              }
              setPage(idx);
              toggle(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <GuidedTour
        title={ADMIN_GUIDED_TOURS.overview.label}
        steps={ADMIN_GUIDED_TOURS.overview.steps}
        active={tourOpen}
        onClose={() => setTourOpen(false)}
      />
      <dialog
        ref={dialog}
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
          if (working) { event.preventDefault(); return; }
          setIssuedToken("");
          setEnrollmentEdit(false);
          setVoidOpen(false);
          setVoidReason("");
          setRegistrationPrefill(undefined);
          if (window.location.hash.startsWith("#/agreement/")) {
            window.history.replaceState(null, "", window.location.pathname + window.location.search);
          }
          show("");
        }}
      >
        <div className="row">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {modal === "Agreement details" && (
              <button
                type="button"
                className="outline"
                disabled={working}
                onClick={() => {
                  setIssuedToken("");
                  setEnrollmentEdit(false);
                  setVoidOpen(false);
                  setVoidReason("");
                  setRegistrationPrefill(undefined);
                  if (window.location.hash.startsWith("#/agreement/")) {
                    window.history.replaceState(null, "", window.location.pathname + window.location.search);
                  }
                  show("");
                }}
              >
                ← Back
              </button>
            )}
            <h2 id="heading">{modal}</h2>
          </div>
          <button
            aria-label="Close"
            disabled={working}
            onClick={() => {
              setIssuedToken("");
              setEnrollmentEdit(false);
              setVoidOpen(false);
              setVoidReason("");
              setRegistrationPrefill(undefined);
              if (window.location.hash.startsWith("#/agreement/")) {
                window.history.replaceState(null, "", window.location.pathname + window.location.search);
              }
              show("");
            }}
          >
            <X />
          </button>
        </div>
        <small>
          {workspace.name}{signOut ? "" : " · Local simulation"}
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
              const latest = await snapshot();
              refresh(latest);
              setRegistrationPrefill(undefined);
              if (res.enrollmentToken) {
                setIssuedToken(res.enrollmentToken);
              } else {
                setIssuedToken("");
                setLinkNotice("Sale saved. Issue an enrollment credential from the Device tab when ready.");
              }
              setEnrollmentEdit(false);
              setShowSaleDevice(true);
              setSaleTab("device");
              pick(res.agreementId);
              show("Agreement details");
            }}
          />
        ) : modal === "Return or replace device" && current && workspace.returns ? (
          <Suspense fallback={<p role="status">Loading return intake…</p>}>
            <Returns key={current.id} saleId={current.id} shopName={workspace.name} owner={owner}
              api={workspace.returns} loans={[current]} stock={stock} revision={deviceRevision}
              reload={async () => refresh(await snapshot())} />
          </Suspense>
        ) : (
        <form key={modal} onSubmit={submit}>
          {modal === "Remove customer access" && workspace.unlinkCustomer && (
            <>
              <p>
                Remove online statement access for{" "}
                {customers.find((customer) => customer.id === id)?.name}.
              </p>
              {confirm("I confirm removal of this customer's online access")}
              {button("Remove access")}
            </>
          )}
          {modal === "Link customer account" && workspace.linkCustomer && (
            <>
              <p>
                Enable access for {customers.find((customer) => customer.id === id)?.name}.
                The customer must verify this email and sign in within 24 hours.
              </p>
              {field("Verified email", "email", "", "email")}
              {confirm("I verified that this account belongs to this customer")}
              {button("Save invitation")}
            </>
          )}
          {modal === "Private documents" && owner && workspace.documents && (
            <KycFiles key={id} customer={id} api={workspace.documents} />
          )}
          {modal === "Add customer" && (
            <>
              {field("Full name", "name")}
              {field("Mobile number", "phone", "", "tel", {
                pattern: "[0-9]{10}",
                maxLength: 10,
              })}
              {confirm("Customer consented to contact data storage")}
              {button("Save customer")}
            </>
          )}
          {modal === "Add device" && (
            <>
              <div className="fields">
                {workspace.compliance && (
                  <label>
                    Brand (optional)
                    <input name="brand" maxLength={60} placeholder="e.g. Samsung" />
                  </label>
                )}
                {field("Model", "model")}
                {field("Serial number", "serial", "", "text", { minLength: 5 })}
                {workspace.compliance && (
                  <>
                    <label>
                      IMEI-1 (15 digits, optional)
                      <input name="imei1" pattern="[0-9]{15}" maxLength={15} inputMode="numeric" />
                    </label>
                    <label>
                      IMEI-2 (15 digits, optional)
                      <input name="imei2" pattern="[0-9]{15}" maxLength={15} inputMode="numeric" />
                    </label>
                    <label>
                      Purchase price (optional)
                      <input name="purchasePrice" type="number" min="0" step="0.01" />
                    </label>
                    <label>
                      Default down payment (optional)
                      <input name="downPayment" type="number" min="0" step="0.01" />
                    </label>
                  </>
                )}
                <label>
                  Branch
                  <select name="branch" defaultValue={branch || branches[0]}>
                    {branches.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
              </div>
              {button("Add to inventory")}
            </>
          )}
          {modal === "Open Android registration" && owner && workspace.lookupEnrollment && (
            <>
              <EnrollmentScan busy={busy} />
              {button("Open registration")}
            </>
          )}
          {modal === "Collection alerts" &&
            alerts.map((l) => (
              <button
                type="button"
                className="row"
                key={l.id}
                onClick={() => open(l)}
              >
                {l.name}
                <b>
                  {l.status} · {money(l.late + l.due)}
                </b>
              </button>
            ))}
          {modal === "Record payment" && (
            <>
              <label>
                Agreement
                <select
                  required
                  value={id}
                  onChange={(e) => pick(e.target.value)}
                >
                  <option value="">Select customer</option>
                  {list
                    .filter((l) => l.balance && !l.onHold)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} · {l.model} · {money(l.balance)}
                      </option>
                    ))}
                </select>
              </label>
              {current && (
                <div key={id}>
                  {cash(
                    "Cash received",
                    "amount",
                    String(current.next.remaining / 100),
                    0.01,
                    current.balance / 100,
                  )}
                </div>
              )}
              {workspace.compliance && (
                <label>
                  Payment mode
                  <select name="paymentMode" defaultValue="cash">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank transfer</option>
                  </select>
                </label>
              )}
              {field("Unique payment reference", "ref")}
              {confirm("I confirm receipt of this payment")}
              {button("Post payment")}
            </>
          )}
          {modal === "Cash receipt" && entry && current && (
            <>
              <b>
                {current.name} · {current.model}
              </b>
              <div>
                {entry.ref} · {date(entry.day, true)}
              </div>
              <strong>{money(entry.amount)}</strong>
              {entry.reason}
              {owner && workspace.compliance && (
                <div className="financing-hero-actions">
                  <button
                    type="button"
                    className="outline"
                    onClick={() => show("Signed handover")}
                  >
                    Record signed handover
                  </button>
                  {current.balance === 0 && (
                    <button
                      type="button"
                      className="outline"
                      onClick={() => workspace.returns ? go(15) : show("Record device return")}
                    >
                      Record device return
                    </button>
                  )}
                </div>
              )}
              {print}
              {workspace.documents && (
                <FinancialCopy
                  api={workspace.documents}
                  kind={entry.undo ? "reversal" : "receipt"}
                  source={entry.id}
                />
              )}
              {owner &&
                !entry.undo &&
                (payments.some((e) => e.undo === receipt) ? (
                  "Reversed"
                ) : (
                  <button type="button" onClick={() => show("Reverse payment")}>
                    Reverse payment
                  </button>
                ))}
            </>
          )}
          {["Reverse payment", "Open dispute", "Resolve dispute"].includes(
            modal,
          ) && (
            <>
              {modal === "Reverse payment" && entry && (
                <b>
                  {entry.ref} · {money(entry.amount)}
                </b>
              )}
              {field(
                modal === "Resolve dispute" ? "Resolution" : "Reason",
                "reason",
              )}
              {confirm("Confirm this action")}
              {button(modal)}
            </>
          )}
          {modal === "Signed handover" && current && workspace.compliance && (
            <>
              <b>
                {current.name} · {current.model}
              </b>
              {confirm("Box seal verified intact at handover")}
              {confirm("Device IMEI-1/IMEI-2 matched box label")}
              {confirm("KFS, EMI schedule, and GRO details explained to customer")}
              {confirm("RBI-2026 Device Owner restriction & 1-hr unlock SLA disclosed")}
              {field("Customer signer name", "signer", current.name)}
              {button("Save handover checklist")}
            </>
          )}
          {modal === "Record device return" && current && workspace.compliance && (
            <>
              <b>
                {current.model} · {mask(current.serial)}
              </b>
              {field("Return reason", "reason")}
              {confirm("I confirm the device has zero remaining unpaid balance")}
              {button("Confirm return")}
            </>
          )}
          {modal === "Agreement details" && current && (() => {
            const breakdown = computeFinancialBreakdown(current);
            const lifecycle = deriveEnrollmentLifecycle({
              enrollmentStatus: current.enrollment_status,
              hasActiveToken: Boolean(current.has_active_token),
              tokenExpiresAt: current.enrollment_token_expires_at,
              hasHeartbeat: current.enrollment_status === "verified" ? undefined : false,
            });
            const exportStatement = () => {
              const statement = {
                format: "EMIGuard-demo-1",
                asOf: today,
                model: current.model,
                agreement: current.id.slice(0, 8),
                price: current.price,
                deposit: current.deposit,
                fee: current.fee,
                rate: current.bps / 100 + "% " + current.method,
                schedule: current.plan.map(
                  ({ day, amount, paid }: Row) => ({ day, amount, paid }),
                ),
                receipts: current.entries.map(
                  ({ day, amount, id }: Row) => ({
                    day,
                    amount,
                    number: id.slice(0, 8),
                  }),
                ),
              };
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob([JSON.stringify(statement)], {
                  type: "application/json",
                }),
              );
              link.download = "EMIGuard-" + statement.agreement + ".json";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            };
            const shareAgreementUrl = () => {
              const shareUrl = `${location.origin}${location.pathname}?sale=${current.id}&tab=${saleTab}`;
              void navigator.clipboard?.writeText(shareUrl)
                .then(() => setLinkNotice("Agreement link copied."))
                .catch(() => setLinkNotice("Copy failed — copy the address bar URL."));
            };
            const persistedRef = String(current.enrollment_reference || current.id.slice(0, 8));
            const activationCode = issuedToken ? `${current.id}:${issuedToken}` : "";
            const provPayload =
              issuedToken && shopProv.apkDownloadUrl && shopProv.apkSha256
                ? buildProvisioningPayload({
                    ...shopProv,
                    loanId: current.id,
                    enrollmentToken: issuedToken,
                    enrollmentReference: persistedRef,
                  })
                : null;
            const primaryQrValue = provPayload ? JSON.stringify(provPayload) : activationCode;
            const isAlreadyEnrolled =
              lifecycle.key === "verified" || lifecycle.key === "released";

            return (
            <div className="agreement-modal">
              <div className="agreement-hero">
                <div className="row">
                  <div>
                    <p className="agreement-kicker u-m-0">
                      {current.name} · {mask(current.phone)} · {current.branch}
                    </p>
                    <div className="agreement-device">
                      {current.model} · {mask(current.serial)} · #{current.id.slice(0, 8)}
                    </div>
                  </div>
                  <span
                    className={`financing-state-pill ${
                      current.onHold
                        ? "st-reminder"
                        : current.status === "Completed"
                          ? "st-released"
                          : current.status === "Overdue"
                            ? "st-restricted"
                            : current.status === "Due today"
                              ? "st-reminder"
                              : "st-active"
                    }`}
                  >
                    {current.onHold ? "Hold" : current.status}
                  </span>
                </div>

                <div className="agreement-balance-row">
                  <div className="agreement-balance-wrap">
                    <span className="agreement-hero-label">Outstanding</span>
                    <span className="agreement-balance">{money(breakdown.outstanding)}</span>
                  </div>
                  <div className="agreement-progress-meta">
                    <span>
                      Paid {money(breakdown.paidTotal)} of {money(breakdown.totalRepayment)} ({breakdown.progressPct}%)
                    </span>
                  </div>
                </div>
                <div className="progress-mini lg">
                  <div style={{ width: `${breakdown.progressPct}%` }} />
                </div>

                <div className="agreement-hero-stats">
                  <div>
                    <span>Financial</span>
                    <strong>{FINANCIAL_STATE_LABELS[deriveFinancialState(current)]}</strong>
                    <small>{paymentGuidance({ ...current, plan: current.plan.map((row: Row) => ({
                      day: row.day, amount: row.amount, remaining: row.remaining,
                    })) }, today)}</small>
                  </div>
                  <div>
                    <span>Enrollment</span>
                    <strong>{lifecycle.label}</strong>
                  </div>
                  <div>
                    <span>Release</span>
                    <strong>{RELEASE_STATE_LABELS[(current.release_status as DeviceReleaseState) || "not_requested"] ?? "Not requested"}</strong>
                  </div>
                  <div>
                    <span>Next due</span>
                    <strong>{current.next ? date(current.next.day, true) : "Paid in full"}</strong>
                  </div>
                  <div>
                    <span>Next amount</span>
                    <strong>{current.next ? money(current.next.remaining) : "₹0"}</strong>
                  </div>
                  <div>
                    <span>Inventory</span>
                    <strong>{inventoryIntegrationEnabled ? (current.device_source === "ad_hoc_sale" ? "Manual" : "Linked") : "Independent"}</strong>
                  </div>
                </div>
              </div>

              {current.balance > 0 && !current.onHold && saleTab !== "payments" && !releaseWizardOpen && (
                <div className="agreement-sticky-pay">
                  <span>
                    {current.next
                      ? `Next: ${money(current.next.remaining)} due ${date(current.next.day, true)}`
                      : `Balance: ${money(current.balance)}`}
                  </span>
                  <button type="button" className="primary" onClick={() => show("Record payment")}>
                    Collect payment
                  </button>
                </div>
              )}

              <nav className="ds-tabs ds-tabs-pills sale-workspace-tabs" role="tablist" aria-label="Agreement sections">
                {([
                  ["overview", "Overview"],
                  ["payments", "Payments"],
                  ["device", "Device"],
                  ["customer", "Customer"],
                  ["actions", "Actions"],
                  ["activity", "Activity"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={saleTab === key}
                    className={saleTab === key ? "ds-tab is-active" : "ds-tab"}
                    onClick={() => {
                      setSaleTab(key);
                      setReleaseWizardOpen(false);
                      if (key === "device") setShowSaleDevice(true);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              {linkNotice && (
                <p role="status" className="settings-alert ok u-m-0">
                  {linkNotice}
                </p>
              )}

              {releaseWizardOpen ? (
                <ReleaseWizard
                  loan={current}
                  workspace={workspace}
                  shopName={workspace.name}
                  pendingRelease={current.release_status === "pending"}
                  onClose={() => setReleaseWizardOpen(false)}
                  onCompleted={async () => {
                    refresh(await snapshot());
                    deviceChanged((v) => v + 1);
                  }}
                />
              ) : voidWizardOpen ? (
                <VoidWizard
                  loan={current}
                  workspace={workspace}
                  inventoryIntegrationEnabled={inventoryIntegrationEnabled}
                  onClose={() => setVoidWizardOpen(false)}
                  onVoided={async () => {
                    refresh(await snapshot());
                    deviceChanged((v) => v + 1);
                  }}
                />
              ) : (
                <>
                  {/* 1. OVERVIEW — Clean financial summary + status snapshot, no duplicate buttons */}
                  {saleTab === "overview" && (
                    <div className="sale-module-stack">
                      <div id="sale-terms" className="terms-grid sale-section-block">
                        <div><small>Sale price</small><span>{money(breakdown.salePrice)}</span></div>
                        <div><small>Down payment</small><span>{money(breakdown.downPayment)}</span></div>
                        <div><small>Financed principal</small><span>{money(breakdown.financedPrincipal)}</span></div>
                        <div><small>Interest ({current.method} {current.bps / 100}%)</small><span>{money(breakdown.interestTotal)}</span></div>
                        <div><small>Disclosed fees</small><span>{money(breakdown.processingFee)}</span></div>
                        <div><small>Total repayment</small><span>{money(breakdown.totalRepayment)}</span></div>
                      </div>

                      <div className="agreement-enroll-bar">
                        <div className="row">
                          <div>
                            <span className="agreement-hero-label">Enrollment status</span>
                            <span className={`lifecycle-pill tone-${lifecycle.tone}`}>
                              {lifecycle.label}
                            </span>
                          </div>
                          <button type="button" className="outline" onClick={() => setSaleTab("device")}>
                            Open device
                          </button>
                        </div>
                        <p className="location-empty-note u-m-0">{lifecycle.summary}</p>
                        <div className="wizard-steps wizard-steps-3" aria-label="Enrollment progress">
                          {["Sale created", "Invitation", "Verified"].map((label, idx) => {
                            const activeStep = Math.min(3, lifecycle.step);
                            return (
                              <div
                                key={label}
                                className={
                                  idx + 1 < activeStep
                                    ? "wizard-step done"
                                    : idx + 1 === activeStep
                                      ? "wizard-step active"
                                      : "wizard-step"
                                }
                              >
                                <span className="wizard-step-num">{idx + 1}</span>
                                <span>{label}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {(breakdown.overdueAmount > 0 || current.onHold) && (
                        <div className="financing-alert">
                          <div>
                            <strong>
                              {current.onHold
                                ? "Dispute hold active"
                                : `Overdue: ${money(breakdown.overdueAmount)}`}
                            </strong>
                            <p className="location-empty-note u-m-0">
                              {current.onHold
                                ? "Enforcement is paused while the open dispute is reviewed."
                                : "Check Payments for overdue instalments or open Actions to log a notice."}
                            </p>
                          </div>
                        </div>
                      )}

                      <p className="location-empty-note u-m-0">
                        Signed by {current.signer} · {new Date(current.accepted_at).toLocaleDateString("en-IN")}
                        {current.imei1_tail ? ` · IMEI-1 •••• ${current.imei1_tail}` : ""}
                        {current.imei2_tail ? ` · IMEI-2 •••• ${current.imei2_tail}` : ""}
                        {" · "}
                        {current.device_source === "ad_hoc_sale" ? "Ad-hoc sale" : "Inventory"}
                      </p>
                    </div>
                  )}

                  {/* 2. PAYMENTS — Combined Schedule & Payment History */}
                  {saleTab === "payments" && (
                    <div id="sale-payments" className="sale-module-stack">
                      <div className="u-flex-between">
                        <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Payments view">
                          <button
                            type="button"
                            className={paymentsView === "schedule" ? "ds-tab is-active" : "ds-tab"}
                            onClick={() => setPaymentsView("schedule")}
                          >
                            Schedule ({current.plan.length})
                          </button>
                          <button
                            type="button"
                            className={paymentsView === "history" ? "ds-tab is-active" : "ds-tab"}
                            onClick={() => setPaymentsView("history")}
                          >
                            History ({current.entries.length})
                          </button>
                        </div>
                        {current.balance > 0 && !current.onHold && (
                          <button type="button" className="primary" onClick={() => show("Record payment")}>
                            Collect payment
                          </button>
                        )}
                      </div>

                      {paymentsView === "schedule" ? (
                        <div id="sale-schedule" className="agreement-schedule">
                          {plan(current.plan)}
                        </div>
                      ) : current.entries.length === 0 ? (
                        <div className="sale-empty-card">
                          <ReceiptText size={24} aria-hidden="true" />
                          <strong>No payments yet</strong>
                          <p className="location-empty-note u-m-0">
                            Cash, UPI, and bank receipts appear here automatically.
                          </p>
                        </div>
                      ) : (
                        <Grid<Row & { id: string }>
                          name="Sale payments"
                          allowExport={owner}
                          items={(current.entries as Row[]).map((e) => ({ ...e, id: e.id }))}
                          columns={[
                            { label: "Reference", value: (e) => e.ref, priority: 1 },
                            { label: "Date", value: (e) => e.day, render: (e) => date(e.day, true), priority: 1 },
                            { label: "Amount", value: (e) => Number(e.amount), render: (e) => money(e.amount), numeric: true, priority: 1 },
                            { label: "Type", value: (e) => e.undo ? "Reversal" : "Payment", render: (e) => <StatusBadge status={e.undo ? "Rejected" : "Paid"} label={e.undo ? "Reversal" : "Recorded"} />, priority: 2 },
                            { label: "Actions", action: true, value: () => "", render: (e) => (
                              <div className="sale-row-actions">
                                <button type="button" className="link" onClick={() => { pick(e.loan); setReceipt(e.id); show("Cash receipt"); }}>
                                  Receipt
                                </button>
                                {owner && !e.undo && !payments.some((p) => p.undo === e.id) && (
                                  <button type="button" className="link" onClick={() => { pick(e.loan); setReceipt(e.id); show("Reverse payment"); }}>
                                    Reverse
                                  </button>
                                )}
                              </div>
                            ) },
                          ]}
                        />
                      )}
                    </div>
                  )}

                  {/* 3. DEVICE — Controls, connection, single Enrollment Lifecycle panel, Release Wizard launcher */}
                  {saleTab === "device" && (
                    <div className="sale-module-stack">
                      {!clerk && showSaleDevice && (
                        <div id="sale-device">
                          <DeviceFinancing
                            key={current.id}
                            embedded
                            initialLoan={current.id}
                            workspace={workspace}
                            loans={[current]}
                            revision={deviceRevision}
                            focusRelease={releaseShortcut}
                            today={today}
                            branch=""
                            search=""
                            onOpenAgreement={open}
                            onOpenReleaseWizard={() => setReleaseWizardOpen(true)}
                          />
                        </div>
                      )}

                      <div id="sale-enrollment" className="agreement-enroll-bar">
                        <div className="row">
                          <div>
                            <span className="agreement-hero-label">Enrollment</span>
                            <div className="wizard-btn-row">
                              <span className={`lifecycle-pill tone-${lifecycle.tone}`}>
                                {lifecycle.label}
                              </span>
                              {current.has_active_token && current.enrollment_token_expires_at && (
                                <span className="location-empty-note">
                                  Expires {new Date(current.enrollment_token_expires_at).toLocaleDateString("en-IN")}
                                </span>
                              )}
                            </div>
                            <p className="location-empty-note u-m-0">
                              {current.enrollment_note || lifecycle.summary}
                            </p>
                          </div>
                          {owner && workspace.sales?.updateEnrollmentStatus && lifecycle.key !== "released" && (
                            <button
                              type="button"
                              className="outline"
                              onClick={() => {
                                const safeInitial =
                                  current.enrollment_status === "verified"
                                    ? "device_enrolled"
                                    : ((current.enrollment_status as Exclude<EnrollmentStatus, "verified">) || "qr_generated");
                                setEnrollmentStatusEdit(safeInitial);
                                setEnrollmentNoteEdit(String(current.enrollment_note || ""));
                                setEnrollmentEdit((v) => !v);
                              }}
                            >
                              {enrollmentEdit ? "Cancel" : "Log status"}
                            </button>
                          )}
                        </div>

                        {enrollmentEdit && owner && workspace.sales?.updateEnrollmentStatus && (
                          <div className="agreement-enroll-edit">
                            <select
                              aria-label="Enrollment status"
                              value={enrollmentStatusEdit}
                              onChange={(e) =>
                                setEnrollmentStatusEdit(e.target.value as EnrollmentStatus)
                              }
                            >
                              {MANUAL_ENROLLMENT_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <input
                              placeholder="Reason or note (required if failed/skipped)"
                              value={enrollmentNoteEdit}
                              onChange={(e) => setEnrollmentNoteEdit(e.target.value)}
                              maxLength={500}
                            />
                            <button
                              type="button"
                              className="primary"
                              disabled={enrollmentBusy}
                              onClick={async () => {
                                setEnrollmentBusy(true);
                                fail("");
                                try {
                                  await workspace.sales!.updateEnrollmentStatus!(
                                    current.id,
                                    enrollmentStatusEdit,
                                    enrollmentNoteEdit.trim(),
                                  );
                                  refresh(await snapshot());
                                  setEnrollmentEdit(false);
                                } catch (err) {
                                  fail(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not update enrollment status.",
                                  );
                                } finally {
                                  setEnrollmentBusy(false);
                                }
                              }}
                            >
                              {enrollmentBusy ? "Saving…" : "Save"}
                            </button>
                          </div>
                        )}

                        {lifecycle.key !== "released" && (
                          <details
                            className="enrollment-tools"
                            open={Boolean(issuedToken) || !isAlreadyEnrolled || undefined}
                          >
                            <summary>
                              {isAlreadyEnrolled ? "Re-pair or share link" : "Enrollment QR & pairing"}
                            </summary>
                            <div className="qr-layout">
                              {primaryQrValue ? (
                                <div className="qr-box">
                                  <QrCodeSvg
                                    value={primaryQrValue}
                                    size={provPayload ? 200 : 188}
                                    label={
                                      provPayload
                                        ? "Android Enterprise provisioning QR code"
                                        : "EMIGuard Android app activation QR code"
                                    }
                                  />
                                  <span className="location-empty-note">
                                    {provPayload ? "Device Owner QR" : "App activation QR"}
                                  </span>
                                </div>
                              ) : (
                                <div className="qr-box">
                                  <p className="u-m-0">
                                    <b>
                                      {current.has_active_token
                                        ? "Invitation active"
                                        : "Enrollment not started"}
                                    </b>
                                  </p>
                                  <p className="location-empty-note u-m-0">
                                    {current.has_active_token && current.enrollment_token_expires_at
                                      ? `Expires ${new Date(current.enrollment_token_expires_at).toLocaleDateString("en-IN")}.`
                                      : "Generate a one-time QR to pair the phone."}
                                  </p>
                                  {owner && (
                                    <button
                                      type="button"
                                      className="primary"
                                      disabled={enrollmentBusy}
                                      onClick={async () => {
                                        setEnrollmentBusy(true);
                                        fail("");
                                        try {
                                          if (!workspace.deviceFinancing) {
                                            throw new Error("Device enrollment backend is unavailable in this environment.");
                                          }
                                          const tok = await workspace.deviceFinancing.issueEnrollmentToken(current.id);
                                          setIssuedToken(tok);
                                          setRevealToken(false);
                                          refresh(await snapshot());
                                        } catch (err) {
                                          fail(
                                            err instanceof Error
                                              ? err.message
                                              : "Could not issue enrollment token.",
                                          );
                                        } finally {
                                          setEnrollmentBusy(false);
                                        }
                                      }}
                                    >
                                      {current.has_active_token ? "Regenerate QR" : "Generate QR"}
                                    </button>
                                  )}
                                  {owner && current.has_active_token && (
                                    <p className="location-empty-note u-m-0">
                                      Once credential-lifecycle migration 20261223001900 is deployed, regenerating an unused pairing QR revokes obsolete unused invitations while keeping an active enrolled-device credential valid until replaced. On pre-migration backends, regenerating replaces the stored token immediately.
                                    </p>
                                  )}
                                </div>
                              )}
                              <div className="qr-instructions">
                                {issuedToken && (
                                  <div className="agreement-token-box">
                                    <b>Activation credential (masked)</b>
                                    <code className="token-inline">
                                      {revealToken ? activationCode : `${current.id.slice(0, 8)}:${maskCredential(issuedToken, 4)}`}
                                    </code>
                                    <div className="wizard-btn-row">
                                      <button
                                        type="button"
                                        className="outline"
                                        onClick={() => setRevealToken((v) => !v)}
                                      >
                                        {revealToken ? "Hide" : "Reveal"}
                                      </button>
                                      <button
                                        type="button"
                                        className="outline"
                                        onClick={async () => {
                                          try {
                                            await navigator.clipboard.writeText(activationCode);
                                            setLinkNotice("Activation code copied.");
                                          } catch {
                                            setLinkNotice("Reveal and copy manually.");
                                          }
                                        }}
                                      >
                                        Copy code
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {owner && (workspace.manageBorrowerLink || workspace.deviceRegistry?.issueQrSession) && (
                                  <details className="sale-sub-group">
                                    <summary>Customer QR and statement link</summary>
                                    {workspace.deviceRegistry?.issueQrSession && (
                                      <div className="u-stack-sm u-mt-2">
                                        <button type="button" className="outline" disabled={enrollmentBusy}
                                          onClick={async () => {
                                            setEnrollmentBusy(true);
                                            setCustomerQr(null);
                                            fail("");
                                            try {
                                              const qr = await workspace.deviceRegistry!.issueQrSession!(current.id, "customer_link", 15);
                                              if (qr.qr_kind !== "customer_link" || !(Date.parse(qr.expires_at) > Date.now())) {
                                                throw new Error("Invalid invitation response");
                                              }
                                              customerInvitationPayload(qr.code);
                                              setCustomerQr({ loan: current.id, code: qr.code, expires: qr.expires_at });
                                            } catch {
                                              fail("Could not create the app agreement QR.");
                                            } finally {
                                              setEnrollmentBusy(false);
                                            }
                                          }}>Create app agreement QR</button>
                                        {customerQr && customerQr.loan === current.id && (
                                          <div className="agreement-token-box">
                                            <small>Sign in to the customer app using the verified identity for this agreement. Choose Scan agreement QR. A statement link or device activation code will not work.</small>
                                            <QrCodeSvg value={customerInvitationPayload(customerQr.code)} size={220} label="In-app customer agreement QR" />
                                            <details><summary>Show code for manual entry</summary>
                                              <input readOnly aria-label="Customer agreement code" value={customerQr.code} onFocus={(event) => event.target.select()} />
                                            </details>
                                            <small>Single use. Expires {new Date(customerQr.expires).toLocaleString()}.</small>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    <div className="u-stack-sm u-mt-2">
                                      <div className="sale-btn-grid">
                                        {workspace.manageBorrowerLink && [false, true].map((revoke) => (
                                          <button
                                            type="button"
                                            className="outline"
                                            key={String(revoke)}
                                            disabled={enrollmentBusy}
                                            onClick={async () => {
                                              setEnrollmentBusy(true); fail(""); setLinkNotice(""); setPortalLink("");
                                              try {
                                                const code = await workspace.manageBorrowerLink!(current.id, revoke);
                                                if (code) setPortalLink(buildCustomerLinkUrl(location.origin, import.meta.env.BASE_URL, current.id, code));
                                                setLinkNotice(revoke ? "Link revoked." : "24h link ready.");
                                              } catch { fail("Could not update link. Retry."); }
                                              finally { setEnrollmentBusy(false); }
                                            }}
                                          >
                                            {revoke ? "Revoke link" : "Create 24h link"}
                                          </button>
                                        ))}
                                      </div>
                                      {portalLink && (
                                        <div className="agreement-token-box">
                                          <QrCodeSvg value={portalLink} size={156} label="Read-only borrower link" />
                                          <input readOnly aria-label="Read-only borrower link" value={portalLink} onFocus={(e) => e.target.select()} />
                                        </div>
                                      )}
                                    </div>
                                  </details>
                                )}

                                <details className="u-mt-2">
                                  <summary className="wizard-hint">Advanced details</summary>
                                  <div className="u-stack-sm u-mt-2">
                                    <p className="location-empty-note u-m-0">
                                      Sale ref: <code>{persistedRef}</code>
                                    </p>
                                    <p className="location-empty-note u-m-0">
                                      Internal code: <code>{maskCredential(buildEnrollmentReferenceCode(persistedRef), 6)}</code>
                                    </p>
                                    <p className="location-empty-note u-m-0">
                                      For authorized staff diagnostics only.
                                    </p>
                                  </div>
                                </details>
                              </div>
                            </div>
                          </details>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 4. CUSTOMER — Profile, documents, signed agreement & KYC */}
                  {saleTab === "customer" && (
                    <div className="sale-module-stack">
                      <div className="agreement-enroll-bar">
                        <h3>Customer &amp; verification</h3>
                        <div className="terms-grid">
                          <div><small>Name</small><span>{current.name}</span></div>
                          <div><small>Mobile</small><span>{mask(current.phone)}</span></div>
                          <div><small>Branch</small><span>{current.branch}</span></div>
                          <div><small>Signed by</small><span>{current.signer}</span></div>
                        </div>
                        {!clerk && (
                          <button type="button" className="outline" onClick={() => go(9)}>
                            Manage guarantor
                          </button>
                        )}
                      </div>

                      {workspace.documents && (
                        <div className="agreement-enroll-bar">
                          <h3>Agreement copy</h3>
                          <FinancialCopy
                            api={workspace.documents}
                            kind="agreement"
                            source={current.id}
                          />
                        </div>
                      )}

                      {owner && workspace.documents && (
                        <div className="agreement-enroll-bar">
                          <h3>KYC documents</h3>
                          <KycFiles key={current.customer} customer={current.customer} api={workspace.documents} />
                        </div>
                      )}
                    </div>
                  )}

                  {/* 5. ACTIONS — Centralized Action centre (zero duplicate buttons scattered across tabs) */}
                  {saleTab === "actions" && (
                    <div className="sale-module-stack action-centre">
                      <div className="action-centre-group">
                        <h3>Financial operations</h3>
                        <div className="action-centre-grid">
                          <button
                            type="button"
                            className="action-centre-item is-primary"
                            disabled={current.balance <= 0 || Boolean(current.onHold)}
                            onClick={() => show("Record payment")}
                          >
                            <strong>Collect payment</strong>
                            <span>
                              {current.balance <= 0
                                ? "Paid in full"
                                : current.onHold
                                  ? "Paused by dispute hold"
                                  : `Balance ${money(current.balance)}`}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="action-centre-item"
                            onClick={() => { setSaleTab("payments"); setPaymentsView("history"); }}
                          >
                            <strong>Payment history</strong>
                            <span>{current.entries.length} receipts recorded</span>
                          </button>
                          <div className="action-centre-item action-centre-print">
                            {print}
                            <span>Download or print agreement</span>
                          </div>
                          {!signOut && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={exportStatement}
                            >
                              <strong>Export statement</strong>
                              <span>Download JSON ledger copy</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="action-centre-item"
                            onClick={shareAgreementUrl}
                          >
                            <strong>Share agreement link</strong>
                            <span>Copy direct staff URL</span>
                          </button>
                        </div>
                      </div>

                      <div className="action-centre-group">
                        <h3>Device operations</h3>
                        <div className="action-centre-grid">
                          <button
                            type="button"
                            className="action-centre-item"
                            onClick={() => setSaleTab("device")}
                          >
                            <strong>Enrollment &amp; QR</strong>
                            <span>Status: {lifecycle.label}</span>
                          </button>
                          <button
                            type="button"
                            className="action-centre-item"
                            onClick={() => setSaleTab("device")}
                          >
                            <strong>Connection &amp; support</strong>
                            <span>Ring, locate, lock, or unlock</span>
                          </button>
                          {owner && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => setReleaseWizardOpen(true)}
                            >
                              <strong>Release device</strong>
                              <span>6-stage guided release wizard</span>
                            </button>
                          )}
                          {workspace.returns && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => show("Return or replace device")}
                            >
                              <strong>Return or replace</strong>
                              <span>Exchange or close handset</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="action-centre-group">
                        <h3>Customer operations</h3>
                        <div className="action-centre-grid">
                          {!clerk && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => go(9)}
                            >
                              <strong>Manage guarantor</strong>
                              <span>Link or review co-signer</span>
                            </button>
                          )}
                          {owner && workspace.compliance && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => show("Signed handover")}
                            >
                              <strong>Record signed handover</strong>
                              <span>Verify IMEI, box seal &amp; consent</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="action-centre-item"
                            onClick={() => setSaleTab("customer")}
                          >
                            <strong>Manage documents</strong>
                            <span>Agreement copy &amp; KYC files</span>
                          </button>
                          {owner && (
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => show("Open dispute")}
                            >
                              <strong>Open dispute</strong>
                              <span>Pause enforcement for review</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {owner && (
                        <div className="action-centre-group">
                          <h3>Administrative operations</h3>
                          <div className="action-centre-grid">
                            <button
                              type="button"
                              className="action-centre-item"
                              onClick={() => setSaleTab("activity")}
                            >
                              <strong>Review audit records</strong>
                              <span>Timeline, notices &amp; commands</span>
                            </button>
                            {owner && workspace.compliance && current.balance === 0 && (
                              <button
                                type="button"
                                className="action-centre-item"
                                onClick={() => show("Record device return")}
                              >
                                <strong>Record device return</strong>
                                <span>Requires ₹0 balance</span>
                              </button>
                            )}
                          </div>

                          {!current.return_closed_at && (
                            <div className="agreement-void-panel u-mt-2" aria-label="Administrative danger zone">
                              <div className="agreement-danger-head">
                                <span className="agreement-hero-label">Administrative danger zone</span>
                                <p className="location-empty-note u-m-0">
                                  All actions preserve financial ledgers and audit history. Voiding an
                                  enrolled device automatically queues a release command so the phone is not orphaned.
                                </p>
                              </div>
                              <div className="sale-btn-grid u-mt-2">
                                <button
                                  type="button"
                                  className="outline"
                                  onClick={() => setReleaseWizardOpen(true)}
                                >
                                  Release device
                                </button>
                                <button
                                  type="button"
                                  className="outline"
                                  disabled={Boolean(current.cancelled_at) || Boolean(current.voided_at) || busy}
                                  onClick={() => {
                                    setCancelOpen((v) => !v);
                                    setCancelReason("");
                                  }}
                                >
                                  {current.cancelled_at ? "Cancelled" : "Cancel agreement"}
                                </button>
                                {cancelOpen && !current.cancelled_at && !current.voided_at && (
                                  <div className="release-notice-box" role="region" aria-label="Cancel agreement">
                                    <label className="release-field">
                                      Cancellation reason (min 5 characters)
                                      <input
                                        type="text"
                                        maxLength={500}
                                        value={cancelReason}
                                        onChange={(e) => setCancelReason(e.target.value)}
                                        placeholder="Authorized contract cancellation reason"
                                      />
                                    </label>
                                    <div className="sale-btn-grid">
                                      <button
                                        type="button"
                                        className="primary"
                                        disabled={busy || cancelReason.trim().length < 5}
                                        onClick={async () => {
                                          if (!workspace.sales?.cancelAgreement) {
                                            setLinkNotice("Cancellation backend is unavailable until migration 20261223001200+ is applied.");
                                            setCancelOpen(false);
                                            return;
                                          }
                                          setBusy(true);
                                          try {
                                            const res = await workspace.sales.cancelAgreement(current.id, cancelReason.trim());
                                            setCancelOpen(false);
                                            setCancelReason("");
                                            refresh(await snapshot());
                                            setLinkNotice(
                                              res.release_status === "pending"
                                                ? "Agreement cancelled. Device release is now pending confirmation."
                                                : "Agreement cancelled safely with audit record.",
                                            );
                                          } catch (err) {
                                            fail(err instanceof Error ? err.message : "Could not cancel agreement.");
                                          } finally {
                                            setBusy(false);
                                          }
                                        }}
                                      >
                                        Confirm cancellation
                                      </button>
                                      <button type="button" className="outline" onClick={() => setCancelOpen(false)}>
                                        Dismiss
                                      </button>
                                    </div>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  className="outline agreement-danger-btn"
                                  disabled={Boolean(current.voided_at)}
                                  onClick={() => setVoidWizardOpen(true)}
                                >
                                  {current.voided_at ? "Voided" : "Void agreement"}
                                </button>
                                <button
                                  type="button"
                                  className="outline"
                                  onClick={() => {
                                    setSettingsTab("data");
                                    go(7);
                                  }}
                                >
                                  Data management
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 6. ACTIVITY — Unified timeline, disputes & security incidents */}
                  {saleTab === "activity" && (
                    <div className="sale-module-stack">
                      {current.cases.length > 0 && (
                        <div className="agreement-cases">
                          <div className="agreement-subhead">Disputes ({current.cases.length})</div>
                          {current.cases.map((c: Row) => (
                            <div key={c.id} className="agreement-case-row">
                              <span>{c.reason}</span>
                              {c.resolution ? (
                                <span className="financing-state-pill st-released">{c.resolution}</span>
                              ) : !owner ? (
                                <span className="financing-state-pill st-reminder">Review hold</span>
                              ) : (
                                <button
                                  className="link"
                                  type="button"
                                  onClick={() => {
                                    setReceipt(c.id);
                                    show("Resolve dispute");
                                  }}
                                >
                                  Resolve
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {workspace.securityIncidents && (
                        <SaleSecurityIncidents key={current.id} loan={current.id} api={workspace.securityIncidents} />
                      )}

                      <div className="agreement-enroll-bar">
                        <h3>Activity timeline</h3>
                        <ul className="sale-timeline">
                          {buildSaleTimeline(current).map((ev) => (
                            <li key={ev.id}>
                              <span className="sale-timeline-dot" aria-hidden="true" />
                              <div className="sale-timeline-body">
                                <strong>{ev.title}</strong>
                                <small>
                                  {ev.at ? new Date(ev.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—"} · {ev.actor}
                                  {ev.reference ? ` · Ref ${ev.reference}` : ""}
                                </small>
                                <p>{ev.detail}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            );
          })()}
          {error && <div role="alert">{error}</div>}
        </form>
        )}
      </dialog>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
const hasSupabaseConfig =
  Boolean(import.meta.env.VITE_SUPABASE_URL) &&
  Boolean(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"));
const useDemo = import.meta.env.MODE === "demo";
if (import.meta.env.PROD && !useDemo && hasSupabaseConfig && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(() => {});
  });
}
root.render(
  <div className="loading">
    <ShieldCheck />
    Opening EMIGuard…
  </div>,
);
if (window.location.hash === "#/apply" && hasSupabaseConfig) {
  root.render(
    <DesignSystemProvider>
      <Suspense fallback={<div className="loading"><ShieldCheck /> Loading application…</div>}>
        <CorporateApplicationsLazy review={false} workspace={false} />
      </Suspense>
    </DesignSystemProvider>,
  );
} else if (useDemo) {
  import("./src/modules/data/lib/db")
    .then(async ({ demoWorkspace }) => {
      const workspace = await demoWorkspace();
      root.render(
        <DesignSystemProvider>
          <App initial={await workspace.snapshot()} workspace={workspace} />
        </DesignSystemProvider>,
      );
    })
    .catch(() =>
      root.render(
        <p>Unable to open demo storage. Close other demo tabs and reload.</p>,
      ),
    );
} else if (!hasSupabaseConfig) {
  root.render(
    <main className="panel" role="alert">
      <h1><ShieldCheck /> Supabase setup required</h1>
      <p>
        This EMIGuard build requires a valid HTTPS <code>VITE_SUPABASE_URL</code> and{" "}
        <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (<code>sb_publishable_*</code>). Demo mode is
        disabled outside explicit <code>--mode demo</code> builds.
      </p>
    </main>,
  );
} else {
  import("./src/modules/auth/pages/auth")
    .then(({ Auth }) =>
      root.render(
        <DesignSystemProvider>
          <Auth Dashboard={App} />
        </DesignSystemProvider>,
      ),
    )
    .catch(() => root.render(<p>Unable to load sign-in. Reload the page.</p>));
}
