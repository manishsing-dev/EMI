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
  | "guarantors"
  | "customer"
  | "documents"
  | "actions"
  | "activity";

interface AgreementDeviceTabProps {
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
  setCustomerQr: (qr: { loan: string; code: string; expires: string } | null) => void;
  portalLink: string;
  setPortalLink: (link: string) => void;
  setIssuedToken: (tok: string) => void;
  setLinkNotice: (msg: string) => void;
  fail: (msg: string) => void;
  onReload: () => Promise<void>;
  onOpenAgreement: (loan: Row, modal?: string, tab?: SaleTab) => void;
  onOpenReleaseWizard: () => void;
}

export function AgreementDeviceTab({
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
        <div className="agreement-enroll-bar">
          <h3>Sold smartphone</h3>
          <div className="terms-grid">
            <div>
              <small>Brand / Model</small>
              <span>{[current.brand, current.model].filter(Boolean).join(" ") || current.model}</span>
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
              <span>{current.device_source === "ad_hoc_sale" ? "Direct entry" : "Inventory stock"}</span>
            </div>
          </div>
          <p className="location-empty-note u-m-0">
            Cash sales never require EMI device management or enrollment QR codes.
          </p>
        </div>
      </div>
    );
  }
  return (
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
            onOpenAgreement={onOpenAgreement}
            onOpenReleaseWizard={onOpenReleaseWizard}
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
                    : ((current.enrollment_status as Exclude<EnrollmentStatus, "verified">) ||
                      "qr_generated");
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
              onChange={(e) => setEnrollmentStatusEdit(e.target.value as EnrollmentStatus)}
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
              {enrollmentBusy ? "Saving…" : "Save"}
            </button>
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
      </div>
    </div>
  );
}
