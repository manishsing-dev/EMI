import type { ComponentType } from "react";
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
}: DashboardPageProps) {
  return (
    <>
      <div className="metrics dashboard-metrics">
        {metrics.map(([label, value, Icon, color, sub, i, f]) => (
          <button
            key={label}
            type="button"
            className="kpi-card-friendly"
            data-tone={color}
            onClick={() => go(i, f, label === "Collected this month")}
          >
            <div className="kpi-card-top">
              <em className={`kpi-icon-badge ${color}`} aria-hidden="true">
                <Icon />
              </em>
              <span className="kpi-tap-hint" aria-hidden="true">→</span>
            </div>
            <span className="kpi-card-label">{label}</span>
            <strong className="kpi-card-value ds-numeric">{money(value)}</strong>
            <small className="kpi-card-sub">{sub}</small>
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
            showSummary={false}
            showInsights
          />
        )}
      </div>
    </>
  );
}
