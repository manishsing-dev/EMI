import type { ComponentType } from "react";
import {
  ChevronRight,
  CircleCheck,
  HandCoins,
  Layers,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { Tabs } from "../../../design-system";
import { money } from "../../../shared/components/charts";
import type { Row, Workspace } from "../../../shared/types/model";
import type { DashboardSection } from "../../../shell/constants";
import { DeviceFinancing } from "../../devices/pages/device-financing";
import { TeamPerformance, UpcomingEmis } from "../components/dashboard-widgets";
import { Operations } from "../components/operations";
import { PortfolioPulse } from "../components/portfolio-pulse";

type DashboardMetric = readonly [
  label: string,
  value: number,
  Icon: ComponentType,
  color: string,
  sub: string,
  pageIndex: number,
  filter: string,
];

interface DashboardPageProps {
  metrics: readonly DashboardMetric[];
  owner: boolean;
  workspace: Workspace;
  dashboardTab: DashboardSection;
  changeDashboardTab: (tab: DashboardSection) => void;
  list: Row[];
  rows: Row[];
  ledger: Row[];
  today: string;
  customersCount: number;
  branch: string;
  branches: string[];
  setBranch: (branch: string) => void;
  portfolioDate: string;
  setPortfolioDate: (date: string) => void;
  insightsPeriod: 7 | 30 | 90;
  setInsightsPeriod: (days: 7 | 30 | 90) => void;
  deviceRevision: number;
  cashRevision: number;
  go: (i: number, f?: string, monthly?: boolean) => void;
  open: (
    l: Row,
    m?: string,
    tab?: "overview" | "payments" | "device" | "customer" | "actions" | "activity",
  ) => void;
  onManageStaff: () => void;
  onOpenPaymentHistory: () => void;
}

export function DashboardPage({
  metrics,
  owner,
  workspace,
  dashboardTab,
  changeDashboardTab,
  list,
  rows,
  ledger,
  today,
  customersCount,
  branch,
  branches,
  setBranch,
  portfolioDate,
  setPortfolioDate,
  insightsPeriod,
  setInsightsPeriod,
  deviceRevision,
  cashRevision,
  go,
  open,
  onManageStaff,
  onOpenPaymentHistory,
}: DashboardPageProps) {
  const collected = metrics.find(([label]) => label === "Collected this month") ?? metrics[0];
  const dueToday = metrics.find(([label]) => label === "Due today") ?? metrics[1];
  const overdue = metrics.find(([label]) => label === "Overdue") ?? metrics[2];
  const leftToCollect = metrics.find(([label]) => label === "Left to collect") ?? metrics[3];

  const heroSub =
    (leftToCollect?.[1] ?? 0) > 0
      ? leftToCollect[4]
      : "All plans are settled";

  const quickActions = [
    {
      label: "Collect payment",
      sub: "Due & cash",
      Icon: CircleCheck,
      tone: "success",
      onClick: () => go(4, "Due today"),
    },
    {
      label: "Allocations",
      sub: "Active plans",
      Icon: Layers,
      tone: "brand",
      onClick: () => go(3),
    },
    {
      label: "Device Users",
      sub: "Profiles & KYC",
      Icon: Users,
      tone: "info",
      onClick: () => go(1),
    },
    owner
      ? {
          label: "Device status",
          sub: "Locks & sync",
          Icon: ShieldCheck,
          tone: "warning",
          onClick: () => go(8),
        }
      : {
          label: "Inventory",
          sub: "Phones in stock",
          Icon: Smartphone,
          tone: "warning",
          onClick: () => go(2),
        },
  ];

  return (
    <>
      <section className="hero-balance-card" aria-label="Portfolio balance summary">
        <div className="hero-balance-top">
          <div className="hero-balance-headline">
            <span className="hero-balance-eyebrow">Left to collect</span>
            <strong className="hero-balance-amount ds-numeric">
              {money(leftToCollect?.[1] ?? 0)}
            </strong>
            <span className="hero-balance-sub">{heroSub}</span>
            {leftToCollect[1] > 0 && overdue[1] > 0 && (
              <label className="portfolio-risk">
                <progress value={overdue[1]} max={leftToCollect[1]} />
                {Math.round((overdue[1] / leftToCollect[1]) * 100)}% of outstanding overdue
              </label>
            )}
          </div>
          <button
            type="button"
            className="hero-balance-collected"
            onClick={() => go(collected[5], collected[6], true)}
          >
            <span className="hero-balance-collected-label">
              <HandCoins size={14} aria-hidden="true" />
              This month
            </span>
            <strong className="ds-numeric">{money(collected?.[1] ?? 0)}</strong>
            <small>{collected?.[4]}</small>
          </button>
        </div>

        <div className="hero-balance-split">
          <button
            type="button"
            className="hero-split-cell"
            data-tone="warning"
            onClick={() => go(dueToday[5], dueToday[6])}
          >
            <span className="hero-split-label">Due today</span>
            <strong className="ds-numeric">{money(dueToday?.[1] ?? 0)}</strong>
            <small>{dueToday?.[4]}</small>
          </button>
          <span className="hero-split-divider" aria-hidden="true" />
          <button
            type="button"
            className="hero-split-cell"
            data-tone={(overdue?.[1] ?? 0) > 0 ? "danger" : "success"}
            onClick={() => go(overdue[5], overdue[6])}
          >
            <span className="hero-split-label">Overdue</span>
            <strong className="ds-numeric">{money(overdue?.[1] ?? 0)}</strong>
            <small>{overdue?.[4]}</small>
          </button>
        </div>

        <button
          type="button"
          className="hero-balance-footer"
          onClick={onOpenPaymentHistory}
        >
          <span>Payment history</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </section>

      <div className="quick-action-grid" role="group" aria-label="Quick actions">
        {quickActions.map(({ label, sub, Icon, tone, onClick }) => (
          <button
            key={label}
            type="button"
            className="quick-action-tile"
            data-tone={tone}
            onClick={onClick}
          >
            <span className="quick-action-icon" aria-hidden="true">
              <Icon size={18} strokeWidth={2} />
            </span>
            <span className="quick-action-copy">
              <strong>{label}</strong>
              <small>{sub}</small>
            </span>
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
              customers={customersCount}
              go={go}
              branch={branch}
              branches={branches}
              onBranchChange={setBranch}
              dateValue={portfolioDate}
              onDateChange={setPortfolioDate}
              periodDays={insightsPeriod}
              onPeriodChange={setInsightsPeriod}
              compactSummary
              onOpenInsights={() => changeDashboardTab("insights")}
            />
            {owner && workspace.summary && (
              <section className="dashboard-widget dashboard-operations">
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
            onManage={onManageStaff}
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
            customers={customersCount}
            go={go}
            branch={branch}
            branches={branches}
            onBranchChange={setBranch}
            dateValue={portfolioDate}
            onDateChange={setPortfolioDate}
            periodDays={insightsPeriod}
            onPeriodChange={setInsightsPeriod}
            showSummary
            showInsights
          />
        )}
      </div>
    </>
  );
}
