import { Smartphone } from "lucide-react";
import { Badge, Button, type Tone } from "../../../design-system";
import {
  MANUAL_ENROLLMENT_STATUS_OPTIONS,
  type EnrollmentStatus,
  type deriveEnrollmentLifecycle,
} from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";
import { DeviceFinancing } from "../../devices/pages/device-financing";
import { AgreementQrPairing } from "./AgreementQrPairing";

type SaleTab =
  | "overview"
  | "payments"
  | "device"
  | "enrollment"
  | "guarantors"
  | "customer"
  | "documents"
  | "actions"
  | "activity";

interface AgreementDeviceTabProps {
  mode: "device" | "enrollment";
  current: Row;
  clerk: boolean;
  owner: boolean;
  showSaleDevice: boolean;
  workspace: Workspace;
  deviceRevision: number;
  releaseShortcut: boolean;
  today: string;
  lifecycle: ReturnType<typeof deriveEnrollmentLifecycle>;
  enrollmentEdit: boolean;
  setEnrollmentEdit: (updater: (v: boolean) => boolean) => void;
  enrollmentStatusEdit: EnrollmentStatus;
  setEnrollmentStatusEdit: (st: EnrollmentStatus) => void;
  enrollmentNoteEdit: string;
  setEnrollmentNoteEdit: (note: string) => void;
  enrollmentBusy: boolean;
  setEnrollmentBusy: (v: boolean) => void;
  primaryQrValue: string;
  provPayload: unknown;
  issuedToken: string;
  activationCode: string;
  persistedRef: string;
  isAlreadyEnrolled: boolean;
  revealToken: boolean;
  setRevealToken: (updater: (v: boolean) => boolean) => void;
  customerQr: { loan: string; code: string; expires: string } | null;
  setCustomerQr: (
    qr: { loan: string; code: string; expires: string } | null,
  ) => void;
  portalLink: string;
  setPortalLink: (link: string) => void;
  setIssuedToken: (tok: string) => void;
  setLinkNotice: (msg: string) => void;
  fail: (msg: string) => void;
  onReload: () => Promise<void>;
  onOpenAgreement: (loan: Row, modal?: string, tab?: SaleTab) => void;
  onOpenReleaseWizard: () => void;
}

function mapLifecycleTone(tone: string): Tone {
  if (tone === "ok" || tone === "success" || tone === "green") return "success";
  if (tone === "warn" || tone === "warning" || tone === "amber" || tone === "orange") return "warning";
  if (tone === "bad" || tone === "danger" || tone === "error" || tone === "red") return "danger";
  if (tone === "info" || tone === "blue") return "info";
  return "neutral";
}

export function AgreementDeviceTab({
  mode,
  current,
  clerk,
  owner,
  showSaleDevice,
  workspace,
  deviceRevision,
  releaseShortcut,
  today,
  lifecycle,
  enrollmentEdit,
  setEnrollmentEdit,
  enrollmentStatusEdit,
  setEnrollmentStatusEdit,
  enrollmentNoteEdit,
  setEnrollmentNoteEdit,
  enrollmentBusy,
  setEnrollmentBusy,
  primaryQrValue,
  provPayload,
  issuedToken,
  activationCode,
  persistedRef,
  isAlreadyEnrolled,
  revealToken,
  setRevealToken,
  customerQr,
  setCustomerQr,
  portalLink,
  setPortalLink,
  setIssuedToken,
  setLinkNotice,
  fail,
  onReload,
  onOpenAgreement,
  onOpenReleaseWizard,
}: AgreementDeviceTabProps) {
  if (current.sale_type === "cash") {
    return (
      <div className="sale-module-stack">
        <section className="agreement-card" aria-label="Sold smartphone">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <Smartphone size={16} aria-hidden="true" /> Sold smartphone
              </h3>
              <p className="ds-caption">
                Cash sales never require EMI device management or enrollment QR codes.
              </p>
            </div>
          </div>

          <div className="terms-grid">
            <div>
              <small>Brand / Model</small>
              <span>
                {[current.brand, current.model].filter(Boolean).join(" ") ||
                  current.model}
              </span>
            </div>
            <div>
              <small>Serial</small>
              <span className="ds-mono">{mask(String(current.serial || ""))}</span>
            </div>
            <div>
              <small>Branch</small>
              <span>{current.branch}</span>
            </div>
            <div>
              <small>Source</small>
              <span>
                {current.device_source === "ad_hoc_sale"
                  ? "Direct entry"
                  : "Inventory stock"}
              </span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={mode === "device" ? "sale-module-stack agreement-device-actions" : "sale-module-stack agreement-enrollment-workspace"}>
      {mode === "device" && clerk && (
        <section className="agreement-card" aria-label="Device controls">
          <h3>Device controls</h3>
          <p className="ds-caption">Device operations require authorized staff access.</p>
        </section>
      )}
      {mode === "device" && !clerk && showSaleDevice && (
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
            onOpenAgreement={onOpenAgreement}
            onOpenReleaseWizard={onOpenReleaseWizard}
          />
        </div>
      )}

      {mode === "enrollment" && (
      <section id="sale-enrollment" className="agreement-card" aria-label="Device enrollment">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>
              Enrollment status
              <Badge tone={mapLifecycleTone(lifecycle.tone)} dot>
                {lifecycle.label}
              </Badge>
            </h3>
            <p className="ds-caption">
              {current.enrollment_note || lifecycle.summary}
              {current.has_active_token && current.enrollment_token_expires_at
                ? ` · Active invite expires ${new Date(current.enrollment_token_expires_at).toLocaleDateString("en-IN")}`
                : ""}
            </p>
          </div>

          {owner &&
            workspace.sales?.updateEnrollmentStatus &&
            lifecycle.key !== "released" && (
              <div className="agreement-card-actions">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const safeInitial =
                      current.enrollment_status === "verified"
                        ? "device_enrolled"
                        : ((current.enrollment_status as Exclude<
                          EnrollmentStatus,
                          "verified"
                        >) || "qr_generated");
                    setEnrollmentStatusEdit(safeInitial);
                    setEnrollmentNoteEdit(String(current.enrollment_note || ""));
                    setEnrollmentEdit((v) => !v);
                  }}
                >
                  {enrollmentEdit ? "Cancel" : "Log status"}
                </Button>
              </div>
            )}
        </div>

        {enrollmentEdit && owner && workspace.sales?.updateEnrollmentStatus && (
          <div className="agreement-enroll-edit">
            <select
              className="ds-select"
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
              className="ds-input"
              placeholder="Reason or note (required if failed/skipped)"
              value={enrollmentNoteEdit}
              onChange={(e) => setEnrollmentNoteEdit(e.target.value)}
              maxLength={500}
            />
            <Button
              variant="primary"
              size="sm"
              loading={enrollmentBusy}
              onClick={async () => {
                setEnrollmentBusy(true);
                fail("");
                try {
                  await workspace.sales!.updateEnrollmentStatus!(
                    current.id,
                    enrollmentStatusEdit,
                    enrollmentNoteEdit.trim(),
                  );
                  await onReload();
                  setEnrollmentEdit(() => false);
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
              Save status
            </Button>
          </div>
        )}

        {lifecycle.key !== "released" && (
          <AgreementQrPairing
            current={current}
            owner={owner}
            workspace={workspace}
            primaryQrValue={primaryQrValue}
            provPayload={provPayload}
            issuedToken={issuedToken}
            activationCode={activationCode}
            persistedRef={persistedRef}
            isAlreadyEnrolled={isAlreadyEnrolled}
            revealToken={revealToken}
            setRevealToken={setRevealToken}
            enrollmentBusy={enrollmentBusy}
            setEnrollmentBusy={setEnrollmentBusy}
            customerQr={customerQr}
            setCustomerQr={setCustomerQr}
            portalLink={portalLink}
            setPortalLink={setPortalLink}
            setIssuedToken={setIssuedToken}
            setLinkNotice={setLinkNotice}
            fail={fail}
            onReload={onReload}
          />
        )}
      </section>
      )}
    </div>
  );
}