import type { EnrollmentStatus } from "../lib/sale-utils";

export type Row = Record<string, any>;
export type CustomerLookupResult = {
  found: boolean;
  invalid?: boolean;
  id?: string;
  name?: string;
  phone_tail?: string;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  total_loans?: number;
  active_loans?: number;
  last_agreement_date?: string | null;
};
export type DeviceCheckResult = {
  match: "none" | "available_inventory" | "duplicate_sold";
  device_id?: string;
  brand?: string | null;
  model?: string;
  serial_tail?: string;
  imei1_tail?: string | null;
  imei2_tail?: string | null;
  branch?: string;
  previously_voided?: boolean;
  prior_void_count?: number;
  last_void_reason?: string | null;
  last_voided_at?: string | null;
};
export type CompleteNewSalePayload = {
  customerId: string | null;
  customerMode: "existing" | "update_profile" | "new";
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerNotes: string;
  deviceSource: "inventory" | "ad_hoc_sale";
  deviceId: string | null;
  brand: string;
  model: string;
  serial: string;
  imei1: string;
  imei2: string;
  branch: string;
  imeiOverrideReason: string;
  price: number;
  deposit: number;
  fee: number;
  bps: number;
  months: number;
  method: "Flat" | "Reducing";
  firstDue: string;
  signer: string;
  enrollmentStatus: EnrollmentStatus;
  enrollmentNote: string;
  enrollmentReference?: string;
  issueToken: boolean;
};
export type QrKind =
  | "device_registration"
  | "customer_link"
  | "managed_test_enrollment"
  | "official_dlc_partner";
export type RegisteredDeviceOverviewRow = {
  device_id: string;
  brand: string | null;
  model: string;
  serial_tail: string;
  imei1_tail: string | null;
  branch: string;
  inventory_source: "inventory" | "ad_hoc_sale";
  sold: boolean;
  android_version: string;
  firmware_version: string;
  selected_provider: string;
  loan_id: string | null;
  enrollment_reference: string | null;
  enrollment_status: string;
  enrollment_note: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone_tail: string | null;
  requested_state: string;
  verified_device_state: string | null;
  verified_app_version: string | null;
  last_communication_at: string | null;
  compatibility_status: string | null;
  active_qr_sessions: number;
};
export type CompatibilityValidation = "untested" | "pass" | "fail" | "blocked";
export type CompatibilityRow = {
  id: string;
  manufacturer: string;
  model: string;
  android_version: string;
  firmware_version: string;
  app_version: string;
  capabilities: Row;
  authorization_status:
    | "simulated_only"
    | "unverified_not_authorized"
    | "authorized_test_only"
    | "authorized_pilot";
  enrollment_validation: CompatibilityValidation;
  emergency_access_validation: CompatibilityValidation;
  offline_recovery_validation: CompatibilityValidation;
  safe_restoration_validation: CompatibilityValidation;
  permanent_release_validation: CompatibilityValidation;
  overall_status:
    | "untested"
    | "partial"
    | "simulated_only"
    | "unsupported"
    | "fully_compatible";
  known_limitations: string;
  test_evidence: string;
  last_tested_at: string | null;
};
export type CompleteNewSaleResult = {
  agreement_id: string;
  customer_id: string;
  device_id: string;
  device_source: "inventory" | "ad_hoc_sale";
  enrollment_status: EnrollmentStatus;
  enrollment_reference?: string;
  enrollment_token: string | null;
  enrollment_token_expires_at?: string | null;
};
export type Raw = {
  customers: Row[];
  devices: Row[];
  loans: Row[];
  plan: Row[];
  payments: Row[];
  cases: Row[];
  today: string;
  sales?: Row[];
  sale_payments?: Row[];
  sale_guarantors?: Row[];
  inventory_movements?: Row[];
};
export type SaleGuarantorLink = {
  id: string;
  shop?: string;
  sale_id: string | null;
  loan_id: string | null;
  guarantor_customer_id: string;
  guarantor_name: string;
  guarantor_phone: string;
  relationship_type: string;
  role_kind: "reference" | "guarantor";
  accepted_at: string | null;
  acceptance_note: string | null;
  acceptance_document_id?: string | null;
  signature_path?: string | null;
  buyer_name?: string;
  sale_type?: string;
  sold_at?: string;
};
export type RetailSalePayload = {
  saleType: "cash" | "emi";
  customerId: string | null;
  customerMode: "existing" | "update_profile" | "new";
  customerName: string;
  customerPhone: string;
  customerAltPhone?: string;
  customerEmail: string;
  customerAddress: string;
  customerOccupation?: string;
  customerNotes: string;
  deviceSource: "inventory" | "ad_hoc_sale";
  deviceId: string | null;
  brand: string;
  model: string;
  serial: string;
  imei1: string;
  imei2: string;
  branch: string;
  ramGb?: number | null;
  storageGb?: number | null;
  color?: string;
  imeiOverrideReason: string;
  price: number;
  discount?: number;
  tax?: number;
  deposit: number;
  initialPayment?: number;
  initialPaymentMode?: "cash" | "upi" | "bank_transfer" | "card" | "other";
  initialPaymentRef?: string;
  fee: number;
  bps: number;
  months: number;
  method: "Flat" | "Reducing";
  firstDue: string;
  signer: string;
  enrollmentStatus: EnrollmentStatus;
  enrollmentNote: string;
  enrollmentReference?: string;
  issueToken: boolean;
  guarantor?: {
    customerId?: string | null;
    name?: string;
    phone?: string;
    relationshipType?: string;
    roleKind?: "reference" | "guarantor";
    accepted?: boolean;
    acceptanceNote?: string;
    signaturePath?: string;
  } | null;
};
export type Operation =
  | "customer"
  | "device"
  | "quote"
  | "sale"
  | "payment"
  | "reverse"
  | "dispute"
  | "resolve";
export type DeviceControlAction =
  | "request_partial_restriction"
  | "request_full_restriction"
  | "restore_access"
  | "release_permanently"
  | "ring_phone"
  | "stop_ring"
  | "locate_device";

export type DeviceLocation = {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  source: string;
  recorded_at: string;
};
export type DeviceNoticeType =
  | "reminder"
  | "partial_notice"
  | "full_advance_notice";
export type DeviceNoticeChannel = "sms" | "email" | "in_app" | "written";
export type DevicePolicyTier = "unrestricted" | "partial" | "full" | "released";
export type DeviceSlaEvent = {
  id: string;
  loan: string;
  customer_name: string;
  model: string;
  trigger_type: "payment" | "dispute" | "closure" | "manual_restore";
  payment_realised_at: string;
  unlock_queued_at: string;
  unlock_acked_at: string | null;
  elapsed_minutes: number;
  sla_breached: boolean;
  compensation_inr: number;
  principal_inr: number;
  compliance_state: string;
};
export type GuarantorLoan = {
  loan: string;
  customer_name: string;
  model: string;
  serial_tail: string;
  branch: string;
  total: number;
  paid: number;
  balance: number;
  dpd: number;
  on_hold: boolean;
  next_due: string | null;
  last_payment_date: string | null;
  status: "On track" | "Due today" | "Overdue" | "Completed";
};
export type GuarantorRow = {
  id: string;
  name: string;
  phone_tail: string;
  relation: string;
  consent_at: string;
  account_linked: boolean;
  invite_pending: boolean;
  loans: GuarantorLoan[];
  linked_count: number;
  overdue_count: number;
  completed_count: number;
  total_outstanding: number;
};
export type GuarantorDashboardShop = {
  shop_name: string;
  guarantor_name: string;
  relation: string;
  today: string;
  loans: GuarantorLoan[];
};
export type ComplianceAuditLog = {
  id: string;
  seq: number;
  loan: string | null;
  actor_role: string;
  event_type: string;
  from_state: string | null;
  to_state: string | null;
  details: Row;
  recorded_at: string;
};
export type DeviceFinancingRow = {
  loan: string;
  device: string;
  brand?: string | null;
  model: string;
  serial_tail: string;
  imei1_tail?: string | null;
  imei2_tail?: string | null;
  customer_name: string;
  branch: string;
  balance: number;
  dpd: number;
  overdue_amount: number;
  on_hold: boolean;
  active_tier: DevicePolicyTier;
  is_qa_fixture?: boolean;
  qa_simulated_dpd?: number;
  compliance_state?: string;
  handover_signed?: boolean;
  eligible_stage: "reminders" | "partial" | "full" | "hold" | "release" | "released";
  has_partial_notice: boolean;
  has_full_advance_notice: boolean;
  full_notice_ready_at: string | null;
  latest_heartbeat?: {
    applied_state: string;
    app_version: string;
    battery_pct: number | null;
    network_type: string;
    recorded_at: string;
  } | null;
  latest_location?: DeviceLocation | null;
  pending_command: {
    id: string;
    action: DeviceControlAction;
    reason: string;
    requested_at: string;
    sla_due_at: string | null;
  } | null;
  dpc_status: {
    enrollment_mode: "unmanaged" | "device_owner_dpc" | "released";
    applied_tier: DevicePolicyTier;
    app_version: string;
    last_checkin_at: string;
  } | null;
  notices: Array<{
    id: string;
    notice_type: DeviceNoticeType;
    channel: DeviceNoticeChannel;
    note: string;
    sent_at: string;
  }>;
  commands: Array<{
    id: string;
    action: DeviceControlAction;
    status: "pending" | "completed" | "cancelled";
    reason: string;
    requested_at: string;
    sla_due_at: string | null;
    completed_at: string | null;
  }>;
};
export type Workspace = {
  securityIncidentIndex?: import("../../modules/devices/components/security-incidents").IncidentIndexApi;
  securityIncidents?: import("../../modules/devices/components/security-incidents").IncidentApi;
  branchAdmin?: import("../../modules/branches/pages/branches").BranchAdminApi;
  returns?: import("../../modules/finance/pages/returns").ReturnApi;
  paymentsApi?: import("../../modules/finance/pages/payments").PaymentsApi;
  integrations?: import("../../modules/settings/pages/integrations").IntegrationApi;
  push?: import("../../modules/devices/components/push-console").PushApi;
  summary?: import("../../modules/dashboard/components/operations").LoadSummary;
  watch?: import("../lib/realtime").Watch;
  archive?: import("../../modules/data/pages/archive").ArchiveApi;
  manageBorrowerLink?: (loan:string,revoke:boolean)=>Promise<string|null>;
  shift?: import("../../modules/finance/pages/shifts").ShiftApi;
  cashClose?: import("../../modules/finance/pages/cash-close").CloseApi;
  shop: string;
  name: string;
  user: string;
  role: "owner" | "cashier" | "clerk";
  branches: string[];
  snapshot: () => Promise<ReturnType<typeof derive>>;
  execute: (op: Operation, params: any[]) => Promise<Row[]>;
  signOut?: () => void;
  /** Returns true only when the underlying Auth session is genuinely revoked/expired (never for RPC 403/42501). */
  isSessionRevoked?: () => Promise<boolean>;
  changeShop?: () => void;
  lookupEnrollment?: (reference: string) => Promise<{ customer: string; device: string } | null>;
  unlinkCustomer?: (customer: string) => Promise<void>;
  linkCustomer?: (
    customer: string,
    email: string,
  ) => Promise<void>;
  documents?: {
    list: (customer: string) => Promise<string[]>;
    upload: (customer: string, file: File, docType?: string) => Promise<void>;
    download: (customer: string, name: string) => Promise<Blob>;
    profilePhoto?: (customer: string) => Promise<Blob | null>;
    financial: (kind: string, id: string) => Promise<Row | null>;
    recordKycMeta?: (
      customer: string,
      path: string,
      docType: string,
      mimeType: string,
      sizeBytes: number,
      sha256Hex: string,
    ) => Promise<void>;
    listKycMeta?: (customer: string) => Promise<Row[]>;
    reviewKyc?: (docId: string, status: "verified" | "rejected", note: string) => Promise<void>;
  };
  staff?: {
    list: () => Promise<Row[]>;
    set: (id: string, role: string) => Promise<void>;
  };
  compliance?: {
    loadShop: () => Promise<{
      groName: string;
      groEmail: string;
      groPhone: string;
      upiVpa: string;
      lateFeeBps: number;
      apkDownloadUrl?: string;
      apkSha256?: string;
      apiBaseUrl?: string;
      shopAddress?: string;
      shopPhone?: string;
      shopMapsUrl?: string;
    }>;
    updateShop: (payload: {
      groName: string;
      groEmail: string;
      groPhone: string;
      upiVpa: string;
      lateFeeBps: number;
    }) => Promise<void>;
    updateProvisioning?: (payload: {
      apkDownloadUrl: string;
      apkSha256: string;
      apiBaseUrl: string;
    }) => Promise<void>;
    updateSupport?: (payload: {
      shopAddress: string;
      shopPhone: string;
      shopMapsUrl: string;
    }) => Promise<void>;
    registerDevice: (payload: {
      brand: string;
      model: string;
      serial: string;
      imei1: string;
      imei2: string;
      branch: string;
      purchasePrice: number | null;
      downPayment: number | null;
    }) => Promise<string>;
    recordHandover: (payload: {
      loan: string;
      boxSealed: boolean;
      imeiMatched: boolean;
      kfsExplained: boolean;
      dpcDisclosed: boolean;
      signerName: string;
    }) => Promise<string>;
    recordReturn: (device: string, reason: string) => Promise<void>;
    postPayment: (
      loan: string,
      amount: number,
      ref: string,
      mode: "cash" | "upi" | "bank_transfer",
    ) => Promise<string>;
  };
  guarantors?: {
    overview: () => Promise<GuarantorRow[]>;
    create: (payload: {
      name: string;
      phone: string;
      relation: string;
      consent: boolean;
    }) => Promise<string>;
    linkLoan: (loan: string, guarantor: string) => Promise<void>;
    unlinkLoan: (loan: string) => Promise<void>;
    invite: (guarantor: string, email: string) => Promise<void>;
    unlinkAccount: (guarantor: string) => Promise<void>;
  };
  sales?: {
    lookupCustomer?: (phone: string) => Promise<CustomerLookupResult>;
    checkDevice: (payload: {
      serial: string;
      imei1?: string;
      imei2?: string;
    }) => Promise<DeviceCheckResult>;
    completeNewSale?: (
      payload: CompleteNewSalePayload,
    ) => Promise<CompleteNewSaleResult>;
    updateEnrollmentStatus?: (
      loan: string,
      status: EnrollmentStatus,
      note?: string,
    ) => Promise<void>;
    voidWrongSale?: (loan: string, reason: string) => Promise<void>;
    cancelAgreement?: (loan: string, reason: string) => Promise<{ ok: boolean; release_status?: string; release_reference?: string }>;
    archiveAgreement?: (loan: string, archive: boolean, reason: string) => Promise<{ ok: boolean; archived: boolean }>;
  };
  retail?: {
    upsertCustomerProfile?: (payload: {
      customerId?: string | null;
      name?: string;
      phone?: string;
      altPhone?: string;
      email?: string;
      address?: string;
      occupation?: string;
      notes?: string;
      photoPath?: string;
      signaturePath?: string;
      status?: "active" | "inactive" | "archived";
    }) => Promise<Row>;
    upsertDeviceMaster?: (payload: {
      brand?: string;
      model: string;
      serial: string;
      imei1?: string;
      imei2?: string;
      branch: string;
      ramGb?: number | null;
      storageGb?: number | null;
      color?: string;
      purchasePrice?: number | null;
      downPayment?: number | null;
      purchaseDate?: string | null;
      warrantyUntil?: string | null;
      condition?: "new" | "open_box" | "refurbished" | "used" | "returned" | "damaged";
    }) => Promise<string>;
    completeRetailSale?: (payload: RetailSalePayload) => Promise<{
      sale_id: string;
      sale_type: "cash" | "emi";
      agreement_id: string | null;
      customer_id: string;
      device_id: string;
      device_source: "inventory" | "ad_hoc_sale";
      sale_guarantor_id: string | null;
      enrollment_status: string;
      enrollment_token: string | null;
    }>;
    postSalePayment?: (payload: {
      saleId: string;
      amount: number;
      ref: string;
      mode?: "cash" | "upi" | "bank_transfer" | "card" | "other";
      undoPaymentId?: string | null;
      reason?: string;
    }) => Promise<string>;
    linkSaleGuarantor?: (payload: {
      saleId: string;
      guarantorCustomerId?: string | null;
      name?: string;
      phone?: string;
      relationshipType?: string;
      roleKind?: "reference" | "guarantor";
      accepted?: boolean;
      acceptanceNote?: string;
      signaturePath?: string;
    }) => Promise<string>;
    revokeSaleGuarantor?: (saleGuarantorId: string) => Promise<void>;
    returnCashSale?: (payload: {
      saleId: string;
      condition?: "resalable" | "damaged" | "defective";
      reason: string;
    }) => Promise<void>;
  };
  dataManagement?: {
    summary: () => Promise<{
      inventory_integration_enabled: boolean;
      customers_total: number;
      agreements_total: number;
      agreements_voided: number;
      agreements_cancelled: number;
      agreements_archived: number;
      inventory_total: number;
      enrollments_active: number;
      releases_pending?: number;
      releases_confirmed?: number;
      financial_documents_total?: number;
      audit_logs_total?: number;
    }>;
    setInventoryIntegration: (enabled: boolean) => Promise<boolean>;
  };
  compatibility?: {
    list: (params: {
      manufacturer?: string;
      status?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }) => Promise<{ total: number; items: CompatibilityRow[] }>;
    upsert: (payload: {
      manufacturer: string;
      model: string;
      androidVersion: string;
      firmwareVersion?: string;
      appVersion?: string;
      authorizationStatus: CompatibilityRow["authorization_status"];
      enrollmentValidation: CompatibilityValidation;
      emergencyAccessValidation: CompatibilityValidation;
      offlineRecoveryValidation: CompatibilityValidation;
      safeRestorationValidation: CompatibilityValidation;
      permanentReleaseValidation: CompatibilityValidation;
      knownLimitations?: string;
      testEvidence?: string;
      lastTestedAt?: string | null;
    }) => Promise<CompatibilityRow>;
  };
  deviceRegistry?: {
    listOverview: (params: {
      search?: string;
      status?: string;
      limit?: number;
      offset?: number;
    }) => Promise<{ total: number; items: RegisteredDeviceOverviewRow[] }>;
    issueQrSession?: (
      loan: string,
      qrKind: QrKind,
      ttlMinutes?: number,
    ) => Promise<{ session_id: string; qr_kind: QrKind; code: string; expires_at: string; note: string }>;
    consumeQrSession?: (
      qrKind: QrKind,
      code: string,
    ) => Promise<{ session_id: string; loan_id: string; device_id: string; note: string }>;
  };
  deviceFinancing?: {
    permissionReview?: import("../../modules/corporate/lib/fleet-permission-review").LoadCorporatePermissionReview;
    restore?: import("../../modules/devices/pages/restoration").RestoreApi;
    commandHistory: (loan: string) => Promise<import("../../modules/devices/pages/command-history").Delivery[]>;
    overview: () => Promise<DeviceFinancingRow[]>;
    slaReport: () => Promise<DeviceSlaEvent[]>;
    auditLogs: () => Promise<ComplianceAuditLog[]>;
    issueEnrollmentToken: (loan: string) => Promise<string>;
    queueReminder: (
      loan: string,
      channel: DeviceNoticeChannel,
      note: string,
    ) => Promise<string>;
    recordNotice: (
      loan: string,
      noticeType: DeviceNoticeType,
      channel: DeviceNoticeChannel,
      note: string,
    ) => Promise<string>;
    issueCommand: (
      loan: string,
      action: DeviceControlAction,
      reason: string,
    ) => Promise<string>;
    completeCommand: (commandId: string) => Promise<void>;
    getManualControlMode?: () => Promise<boolean>;
    setManualControlMode?: (enabled: boolean) => Promise<boolean>;
    setQaFixtureMode?: (loan: string, enabled: boolean, simulatedDpd?: 0 | 35 | 65) => Promise<{ is_qa_fixture: boolean; qa_simulated_dpd: number }>;
  };
};
export function derive({
  customers,
  devices,
  loans,
  plan,
  payments,
  cases,
  today,
  sales = [],
  sale_payments = [],
  sale_guarantors = [],
  inventory_movements = [],
}: Raw) {
  const group = (rows: Row[], key = "loan") => {
    const byKey = new Map<string, Row[]>();
    for (const row of rows) {
      const k = row[key];
      if (!k) continue;
      const items = byKey.get(k);
      if (items) items.push(row);
      else byKey.set(k, [row]);
    }
    return byKey;
  };
  const receipts = group(payments),
    disputes = group(cases),
    schedule = group(plan),
    guarantorsBySale = group(sale_guarantors, "sale_id"),
    guarantorsByLoan = group(sale_guarantors, "loan_id"),
    salePaymentsBySale = group(sale_payments, "sale_id");
  for (const l of loans) {
    l.sale_type = "emi";
    l.entries = receipts.get(l.id) ?? [];
    l.cases = disputes.get(l.id) ?? [];
    l.guarantors = guarantorsByLoan.get(l.id) ?? guarantorsBySale.get(l.id) ?? [];
    l.onHold = l.cases.some((item: Row) => item.resolution === null);
    l.paid = sum(l.entries);
    let left = l.paid;
    l.plan = (schedule.get(l.id) ?? [])
      .map((x) => {
        const paid = Math.min(left, x.amount);
        left -= paid;
        return { ...x, paid, remaining: x.amount - paid };
      });
    l.total = sum(l.plan);
    l.balance = l.total - l.paid;
    l.next = l.plan.find((x: Row) => x.remaining);
    l.status = !l.next
      ? "Completed"
      : l.next.day < today
        ? "Overdue"
        : l.next.day === today
          ? "Due today"
          : "On track";
    l.due = sum(
      l.plan.filter((x: Row) => x.day === today),
      "remaining",
    );
    l.late = sum(
      l.plan.filter((x: Row) => x.day < today),
      "remaining",
    );
  }
  const cashSales: Row[] = sales
    .filter((s) => s.sale_type === "cash" && !s.agreement_id && !s.voided_at)
    .map((s) => {
      const firstItem = Array.isArray(s.items) ? s.items[0] : undefined;
      const saleEntries = (salePaymentsBySale.get(s.id) ?? []).map((sp) => ({
        ...sp,
        loan: s.id,
        posted: sp.posted_at,
      }));
      const totalAmt = Number(s.total_amount || 0);
      const paidAmt = Number(s.paid_amount || 0);
      const balanceAmt = Math.max(0, totalAmt - paidAmt);
      return {
        ...s,
        sale_type: "cash",
        name: s.customer_name || "",
        phone: s.customer_phone || "",
        device: firstItem?.device_id || "",
        brand: firstItem?.brand || "",
        model: firstItem?.model || firstItem?.description || "Cash item",
        serial: firstItem?.serial || "CASH",
        device_source: firstItem?.device_source || "ad_hoc_sale",
        price: Number(s.subtotal_amount || totalAmt),
        discount: Number(s.discount_amount || 0),
        tax: Number(s.tax_amount || 0),
        deposit: Number(s.down_payment || 0),
        fee: 0,
        bps: 0,
        months: 0,
        method: "Cash",
        first_due: String(s.sold_at || today).slice(0, 10),
        start: String(s.sold_at || today).slice(0, 10),
        accepted_at: s.sold_at,
        entries: saleEntries,
        cases: [],
        plan: [],
        guarantors: s.guarantors ?? guarantorsBySale.get(s.id) ?? [],
        onHold: false,
        total: totalAmt,
        paid: paidAmt,
        balance: balanceAmt,
        next: undefined,
        due: 0,
        late: 0,
        enrollment_status: "verified",
        status: s.returned_at
          ? "Returned"
          : s.cancelled_at
            ? "Cancelled"
            : balanceAmt === 0
              ? "Completed"
              : "Active",
      };
    });
  return {
    customers,
    devices,
    loans,
    cashSales,
    sales,
    salePayments: sale_payments,
    saleGuarantors: sale_guarantors,
    inventoryMovements: inventory_movements,
    payments,
    cases,
    today,
  };
}
export function sum(rows: Row[], key = "amount") {
  return rows.reduce((a, x) => a + Number(x[key]), 0);
}
