import { lazy, Suspense } from "react";
import type { Row, Workspace } from "../../../shared/types/model";
import { SecurityIncidentIndex } from "../../devices/components/security-incidents";
import { DeviceCompatibility } from "../../devices/pages/compatibility";
import { DeviceFinancing } from "../../devices/pages/device-financing";
import { CashClose } from "../../finance/pages/cash-close";
import { OwnerPayments } from "../../finance/pages/owner-qr";
import { Shifts } from "../../finance/pages/shifts";

const Returns = lazy(() =>
  import("../../finance/pages/returns").then((m) => ({ default: m.Returns })),
);
const PushConsole = lazy(() =>
  import("../../devices/components/push-console").then((m) => ({ default: m.PushConsole })),
);
const LearningCenter = lazy(() => import("../../learning/pages/learning-center"));
const DesignSystemPreview = lazy(() =>
  import("../../design-system/pages/design-system-preview"),
);

interface SecondaryRoutePanelsProps {
  page: number;
  saleView: "sales" | "incidents" | "returns";
  workspace: Workspace;
  shop: string;
  owner: boolean;
  clerk: boolean;
  branch: string;
  branches: string[];
  search: string;
  today: string;
  list: Row[];
  rows: Row[];
  stock: Row[];
  deviceRevision: number;
  cashRevision: number;
  go: (i: number) => void;
  setPage: (i: number) => void;
  open: (
    loan: Row,
    modal?: string,
    tab?: "overview" | "payments" | "device" | "guarantors" | "customer" | "documents" | "actions" | "activity",
  ) => void;
  onReload: () => Promise<void>;
  onLaunchTour: () => void;
}

export function SecondaryRoutePanels({
  page,
  saleView,
  workspace,
  shop,
  owner,
  clerk,
  branch,
  branches,
  search,
  today,
  list,
  rows,
  stock,
  deviceRevision,
  cashRevision,
  go,
  setPage,
  open,
  onReload,
  onLaunchTour,
}: SecondaryRoutePanelsProps) {
  return (
    <>
      {page === 3 && saleView === "incidents" && workspace.securityIncidentIndex && (
        <SecurityIncidentIndex
          api={workspace.securityIncidentIndex}
          loans={list}
          revision={deviceRevision}
          openSale={open}
        />
      )}
      {page === 3 && saleView === "returns" && workspace.returns && (
        <Suspense fallback={<p role="status">Loading returns…</p>}>
          <Returns
            key={branch}
            shopName={workspace.name}
            owner={owner}
            api={workspace.returns}
            loans={list}
            stock={stock}
            revision={deviceRevision}
            reload={onReload}
          />
        </Suspense>
      )}
      {page === 14 &&
        (owner && workspace.compliance ? (
          <OwnerPayments workspace={workspace} settings={() => setPage(7)} />
        ) : (
          <section className="panel">
            <h2>Payments &amp; UPI Verification</h2>
            <p>
              Hosted UPI verification is available when connected to Supabase staging. In local
              simulation mode, open any sale from <strong>Sales</strong> to record EMI payments and
              inspect receipts.
            </p>
            <button type="button" className="primary" onClick={() => go(3)}>
              Open Sales
            </button>
          </section>
        ))}
      {page === 13 &&
        (workspace.push ? (
          <Suspense fallback={<p role="status">Loading diagnostics…</p>}>
            <PushConsole
              load={workspace.push}
              loans={list}
              branch={branch}
              revision={deviceRevision}
            />
          </Suspense>
        ) : (
          <section className="panel">
            <h2>Push diagnostics</h2>
            <p>
              FCM push delivery logs require hosted Supabase and Firebase configuration. Device
              commands and simulated ACKs are ready in <strong>Device financing</strong> or directly
              inside any opened sale.
            </p>
            <button type="button" className="primary" onClick={() => go(8)}>
              Open Device financing
            </button>
          </section>
        ))}
      {page === 12 &&
        !clerk &&
        (workspace.shift ? (
          <Shifts
            revision={cashRevision}
            key={"shift-" + shop}
            owner={owner}
            branches={branches}
            api={workspace.shift}
          />
        ) : (
          <section className="panel">
            <h2>Cash management</h2>
            <p>
              Shift handover and cash close ledgers run on hosted Supabase. In local simulation
              mode, review live collections under <strong>Reports</strong>.
            </p>
            <button type="button" className="primary" onClick={() => go(6)}>
              Open Reports
            </button>
          </section>
        ))}
      {[6, 12].includes(page) && !clerk && workspace.cashClose && (
        <CashClose revision={cashRevision} key={shop} api={workspace.cashClose} />
      )}
      {page === 15 &&
        (workspace.returns ? (
          <Suspense fallback={<p role="status">Loading returns…</p>}>
            <Returns
              key={branch}
              shopName={workspace.name}
              owner={owner}
              api={workspace.returns}
              loans={list}
              stock={stock}
              revision={deviceRevision}
              reload={onReload}
            />
          </Suspense>
        ) : (
          <section className="panel">
            <h2>Returns &amp; refunds</h2>
            <p>
              Full return &amp; refund workflows require hosted Supabase. In local simulation mode,
              manage agreements and dispute holds directly in <strong>Sales</strong> or{" "}
              <strong>Disputes</strong>.
            </p>
            <button type="button" className="primary" onClick={() => go(3)}>
              Open Sales
            </button>
          </section>
        ))}
      {page === 8 && !clerk && (
        <DeviceFinancing
          revision={deviceRevision}
          workspace={workspace}
          loans={rows}
          today={today}
          branch={branch}
          search={search}
          onOpenAgreement={(loan) => open(loan)}
        />
      )}
      {page === 9 && !clerk && (
        <section className="panel u-stack-sm">
          <h2>Guarantors live inside Customers &amp; Sales</h2>
          <p className="location-empty-note u-m-0">
            Standalone guarantor accounts have been consolidated into canonical Customers. Open any
            sale to link or review a guarantor or reference contact under its Guarantors tab.
          </p>
          <div className="row">
            <button type="button" className="primary" onClick={() => go(3)}>
              Open Sales
            </button>
            <button type="button" className="outline" onClick={() => go(1)}>
              Open Customers
            </button>
          </div>
        </section>
      )}
      {page === 10 && !clerk && <DeviceCompatibility workspace={workspace} />}
      {page === 11 && (
        <Suspense fallback={<div className="loading">Loading Learning Center…</div>}>
          <LearningCenter onLaunchTour={onLaunchTour} onNavigate={(idx) => go(idx)} />
        </Suspense>
      )}
      {page === 16 && (
        <Suspense fallback={<div className="loading">Loading design system…</div>}>
          <DesignSystemPreview />
        </Suspense>
      )}
    </>
  );
}
