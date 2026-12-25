export type FeatureBadge = "Implemented" | "Simulated" | "Pending Hardware" | "Externally Blocked";

export type LearningModuleId =
  | "getting-started"
  | "product-tour"
  | "sale-simulator"
  | "customer-guide"
  | "inventory-guide"
  | "agreement-guide"
  | "qr-guide"
  | "android-guide"
  | "payment-guide"
  | "overdue-guide"
  | "completion-guide"
  | "compatibility-guide"
  | "troubleshooting"
  | "faq";

export type LearningModuleMeta = {
  id: LearningModuleId;
  title: string;
  shortTitle: string;
  durationMin: number;
  summary: string;
  badge: FeatureBadge;
  keywords: string[];
};

export const LEARNING_MODULES: LearningModuleMeta[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    shortTitle: "Start",
    durationMin: 3,
    summary: "Understand EMIGuard roles, portals, what is live today vs. simulated or blocked.",
    badge: "Implemented",
    keywords: ["overview", "roles", "owner", "cashier", "clerk", "supabase", "rbi", "start"],
  },
  {
    id: "product-tour",
    title: "Interactive Product Tour",
    shortTitle: "Tour",
    durationMin: 3,
    summary: "Launch step-by-step spotlight walkthroughs inside the real EMIGuard admin portal.",
    badge: "Implemented",
    keywords: ["tour", "spotlight", "walkthrough", "show me how", "help", "guide"],
  },
  {
    id: "sale-simulator",
    title: "Complete EMI Sale Simulator",
    shortTitle: "Simulator",
    durationMin: 10,
    summary: "Practice all 20 steps inside Shivam Electronics — Training Mode with zero real writes.",
    badge: "Simulated",
    keywords: ["simulator", "sale", "wizard", "ad hoc", "unlisted", "branch", "staff", "kyc", "guarantor"],
  },
  {
    id: "customer-guide",
    title: "Customer Registration Guide",
    shortTitle: "Customers",
    durationMin: 4,
    summary: "Phone-first lookup, returning customer auto-fill, privacy tails, and optional portal invites.",
    badge: "Implemented",
    keywords: ["customer", "phone", "lookup", "returning", "kyc", "invite", "guarantor", "privacy"],
  },
  {
    id: "inventory-guide",
    title: "Inventory Management Guide",
    shortTitle: "Inventory",
    durationMin: 4,
    summary: "Add dual-IMEI devices, prevent duplicate IMEI sales, and sell unlisted stock safely.",
    badge: "Implemented",
    keywords: ["inventory", "imei", "luhn", "serial", "barcode", "handover", "unlisted", "ad_hoc_sale"],
  },
  {
    id: "agreement-guide",
    title: "EMI Agreement Guide & Calculator",
    shortTitle: "Calculator",
    durationMin: 5,
    summary: "Calculate flat, reducing, and 0% EMI schedules matching exact backend rounding rules.",
    badge: "Implemented",
    keywords: ["agreement", "emi", "calculator", "flat", "reducing", "zero interest", "kfs", "schedule"],
  },
  {
    id: "qr-guide",
    title: "QR Enrollment Guide",
    shortTitle: "QR Flows",
    durationMin: 6,
    summary: "Compare all 4 QR tracks and animate 8 real-world pairing, expiry, and error scenarios.",
    badge: "Simulated",
    keywords: ["qr", "enrollment", "provisioning", "globetek", "trustonic", "expired", "invalid", "dlc"],
  },
  {
    id: "android-guide",
    title: "Android Application Guide",
    shortTitle: "Android App",
    durationMin: 5,
    summary: "Explore the live-synced 4-tab Kotlin customer app mockup (Home, Plan, Payments, Support).",
    badge: "Simulated",
    keywords: ["android", "kotlin", "app", "customer", "login", "tabs", "dispute", "upi", "gro"],
  },
  {
    id: "payment-guide",
    title: "Payment Collection Guide",
    shortTitle: "Payments",
    durationMin: 5,
    summary: "Practice full/partial payments, duplicate checks, audited reversals, and receipts.",
    badge: "Implemented",
    keywords: ["payment", "collection", "cash", "upi", "partial", "reversal", "receipt", "ledger"],
  },
  {
    id: "overdue-guide",
    title: "Overdue Account Management",
    shortTitle: "Overdue",
    durationMin: 5,
    summary: "Walk through the 9-stage RBI-2026 compliant timeline and requested vs. verified states.",
    badge: "Externally Blocked",
    keywords: ["overdue", "dpd", "30", "60", "notice", "dispute", "sla", "emergency", "ist", "globetek"],
  },
  {
    id: "completion-guide",
    title: "Agreement Completion & Release",
    shortTitle: "Completion",
    durationMin: 3,
    summary: "Trace payoff → UNLOCK_PENDING → device ACK → RELEASED_COMPLETED safely.",
    badge: "Implemented",
    keywords: ["complete", "release", "unlock", "closure", "zero balance", "ack", "clearDeviceOwnerApp"],
  },
  {
    id: "compatibility-guide",
    title: "Device Compatibility Guide",
    shortTitle: "Compatibility",
    durationMin: 4,
    summary: "Review all 14 target Android OEMs, Android 14–16+ notes, and hardware verification rules.",
    badge: "Pending Hardware",
    keywords: ["compatibility", "samsung", "pixel", "xiaomi", "redmi", "oppo", "vivo", "realme", "oem"],
  },
  {
    id: "troubleshooting",
    title: "Troubleshooting Center",
    shortTitle: "Troubleshoot",
    durationMin: 4,
    summary: "Search 13 common issues with causes, safe checks, resolutions, and escalation guidance.",
    badge: "Implemented",
    keywords: ["troubleshoot", "error", "fix", "login", "qr", "duplicate", "offline", "mismatch"],
  },
  {
    id: "faq",
    title: "FAQ, Quiz & Certificate",
    shortTitle: "Quiz & FAQ",
    durationMin: 5,
    summary: "Answer quick FAQs, pass knowledge checks, and earn a printable training certificate.",
    badge: "Implemented",
    keywords: ["faq", "quiz", "assessment", "certificate", "training", "exam"],
  },
];

export type WorkflowStep = {
  id: number;
  label: string;
  targetModule: LearningModuleId;
  detail: string;
};

export const WORKFLOW_STEPS: WorkflowStep[] = [
  { id: 1, label: "Shop Setup", targetModule: "sale-simulator", detail: "Configure shop profile, GRO contact, UPI VPA, and support link." },
  { id: 2, label: "Add Inventory", targetModule: "inventory-guide", detail: "Register devices with brand, model, serial, and Luhn-checked dual IMEI." },
  { id: 3, label: "Register Customer", targetModule: "customer-guide", detail: "Look up returning mobile first; capture name, consent, and optional KYC." },
  { id: 4, label: "Create EMI Sale", targetModule: "agreement-guide", detail: "Set price, down payment, tenure, interest method, and guarantor." },
  { id: 5, label: "Generate QR", targetModule: "qr-guide", detail: "Issue single-use expiring QR clearly typed for its exact purpose." },
  { id: 6, label: "Customer Linking", targetModule: "android-guide", detail: "Link borrower account via invite or hash-fragment live portal link." },
  { id: 7, label: "Verify Status", targetModule: "compatibility-guide", detail: "Confirm heartbeat updates verified_device_state separately from requested_state." },
  { id: 8, label: "Collect Payments", targetModule: "payment-guide", detail: "Post cash, UPI, or bank transfer payments with idempotent receipts." },
  { id: 9, label: "Overdue Care", targetModule: "overdue-guide", detail: "Respect 8 AM–7 PM IST reminders, notices, dispute holds, and emergency dial." },
  { id: 10, label: "Complete Loan", targetModule: "completion-guide", detail: "Reach ₹0 balance, confirm UNLOCK_PENDING → device ACK → RELEASED_COMPLETED." },
];

export type EmiMethod = "Flat" | "Reducing" | "Zero";

export type EmiInstallment = {
  seq: number;
  dueDate: string;
  principal: number;
  interest: number;
  amount: number;
  balanceAfter: number;
};

export type EmiScheduleResult = {
  sellingPrice: number;
  downPayment: number;
  fee: number;
  financed: number;
  totalInterest: number;
  totalRepayment: number;
  monthlyEmi: number;
  installments: EmiInstallment[];
};

/** Exact rupee-to-paise math matching EMIGuard PostgreSQL rounding rules (final installment absorbs rounding). */
export function calculateEmiSchedule(params: {
  sellingPriceInr: number;
  downPaymentInr: number;
  annualRatePct: number;
  months: number;
  method: EmiMethod;
  feeInr?: number;
  firstDueDate?: string;
}): EmiScheduleResult {
  const sellingPrice = Math.max(0, Math.round(params.sellingPriceInr));
  const downPayment = Math.max(0, Math.min(sellingPrice, Math.round(params.downPaymentInr)));
  const fee = Math.max(0, Math.round(params.feeInr ?? 0));
  const months = Math.max(1, Math.min(60, Math.round(params.months)));
  const financed = Math.max(0, sellingPrice - downPayment);
  const ratePct = params.method === "Zero" ? 0 : Math.max(0, Math.min(60, params.annualRatePct));

  const start = params.firstDueDate ? new Date(params.firstDueDate + "T12:00:00") : new Date();
  const makeDate = (idx: number) => {
    const d = new Date(start);
    d.setMonth(d.getMonth() + idx);
    return d.toISOString().slice(0, 10);
  };

  if (financed === 0) {
    return {
      sellingPrice,
      downPayment,
      fee,
      financed: 0,
      totalInterest: 0,
      totalRepayment: 0,
      monthlyEmi: 0,
      installments: [],
    };
  }

  const installments: EmiInstallment[] = [];
  if (params.method === "Flat" || params.method === "Zero" || ratePct === 0) {
    const totalInterest = Math.round((financed * (ratePct / 100) * months) / 12);
    const totalRepayment = financed + totalInterest;
    const baseEmi = Math.floor(totalRepayment / months);
    const basePrincipal = Math.floor(financed / months);
    const baseInterest = Math.floor(totalInterest / months);
    let rem = totalRepayment;
    for (let i = 0; i < months; i++) {
      const isLast = i === months - 1;
      const amount = isLast ? rem : baseEmi;
      const principal = isLast ? financed - basePrincipal * (months - 1) : basePrincipal;
      const interest = isLast ? totalInterest - baseInterest * (months - 1) : baseInterest;
      rem = Math.max(0, rem - amount);
      installments.push({ seq: i + 1, dueDate: makeDate(i), principal, interest, amount, balanceAfter: rem });
    }
    return {
      sellingPrice,
      downPayment,
      fee,
      financed,
      totalInterest,
      totalRepayment,
      monthlyEmi: installments[0]?.amount ?? 0,
      installments,
    };
  }

  // Reducing balance monthly EMI
  const r = ratePct / 100 / 12;
  const emi = Math.round((financed * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1));
  let principalLeft = financed;
  let totalInterest = 0;
  for (let i = 0; i < months; i++) {
    const isLast = i === months - 1;
    const interest = Math.round(principalLeft * r);
    const principal = isLast ? principalLeft : Math.max(0, Math.min(principalLeft, emi - interest));
    const amount = principal + interest;
    principalLeft = Math.max(0, principalLeft - principal);
    totalInterest += interest;
    installments.push({ seq: i + 1, dueDate: makeDate(i), principal, interest, amount, balanceAfter: principalLeft });
  }
  const totalRepayment = financed + totalInterest;
  let rem = totalRepayment;
  for (const row of installments) {
    rem = Math.max(0, rem - row.amount);
    row.balanceAfter = rem;
  }
  return {
    sellingPrice,
    downPayment,
    fee,
    financed,
    totalInterest,
    totalRepayment,
    monthlyEmi: installments[0]?.amount ?? 0,
    installments,
  };
}

export type QrScenarioId =
  | "success"
  | "expired"
  | "invalid"
  | "already_used"
  | "mismatch"
  | "network_error"
  | "pending"
  | "verified";

export const QR_SCENARIOS: Array<{
  id: QrScenarioId;
  label: string;
  tone: "ok" | "warn" | "err" | "info";
  adminMsg: string;
  phoneMsg: string;
  httpOrCode: string;
  resolution: string;
}> = [
  {
    id: "success",
    label: "Successful linking",
    tone: "ok",
    adminMsg: "QR session consumed once (management_verified: false). Waiting for device heartbeat.",
    phoneMsg: "Account linked! Fetching your agreement and payment schedule.",
    httpOrCode: "200 OK · qr_session.consumed",
    resolution: "Ask the customer to confirm their device shows up in Compatibility → Registered Devices.",
  },
  {
    id: "expired",
    label: "Expired QR session",
    tone: "warn",
    adminMsg: "Session TTL elapsed; server marked status = 'expired'.",
    phoneMsg: "This QR code has expired. Ask the shop for a fresh code.",
    httpOrCode: "22023 · expired",
    resolution: "Owner clicks Issue / Rotate QR to create a new 24-hour code (old code auto-revokes).",
  },
  {
    id: "invalid",
    label: "Invalid QR",
    tone: "err",
    adminMsg: "Payload failed 64-char hex or HTTPS origin validation.",
    phoneMsg: "Unrecognized code. Scan only the official EMIGuard QR.",
    httpOrCode: "22023 · invalid format",
    resolution: "Check the QR matches the agreement and was not cropped or photographed at an angle.",
  },
  {
    id: "already_used",
    label: "Already-used QR",
    tone: "err",
    adminMsg: "Single-use protection blocked replay of consumed session.",
    phoneMsg: "This code was already used once and cannot be reused.",
    httpOrCode: "23505 · already consumed",
    resolution: "If re-enrolling a replacement lab phone, issue a brand-new session.",
  },
  {
    id: "mismatch",
    label: "Type / device mismatch",
    tone: "err",
    adminMsg: "qr_kind mismatch (e.g., customer_link scanned in managed_test_enrollment step).",
    phoneMsg: "Wrong QR type for this step. Check the label on screen.",
    httpOrCode: "22023 · type mismatch",
    resolution: "Match the QR track label: Registration vs. Customer Link vs. Managed Test vs. Official DLC.",
  },
  {
    id: "network_error",
    label: "Network unavailable",
    tone: "warn",
    adminMsg: "Device offline; no heartbeat received yet.",
    phoneMsg: "Unable to reach EMIGuard. Retrying automatically when back online.",
    httpOrCode: "Offline · JobScheduler queued",
    resolution: "Verify Wi-Fi/mobile data. Existing agreements remain viewable locally without trapping calls.",
  },
  {
    id: "pending",
    label: "Enrollment pending",
    tone: "info",
    adminMsg: "requested_state = ACTIVE_UNRESTRICTED · verified_device_state = null.",
    phoneMsg: "Waiting for first sync confirmation from device.",
    httpOrCode: "Pending first heartbeat",
    resolution: "Never treat QR scan alone as verified enrollment. Wait for verified_device_state to populate.",
  },
  {
    id: "verified",
    label: "Verified communication",
    tone: "ok",
    adminMsg: "verified_device_state = SIMULATED_UNRESTRICTED · last_communication_at updated.",
    phoneMsg: "Synced & verified! Emergency access (112, 100, 108) confirmed active.",
    httpOrCode: "200 OK · heartbeat ACK",
    resolution: "Note: Commercial financing restrictions remain DISABLED until Globetek/Trustonic onboarding completes.",
  },
];

export const OVERDUE_TIMELINE: Array<{
  step: number;
  title: string;
  window: string;
  requested: string;
  verified: string;
  note: string;
  safe: boolean;
}> = [
  { step: 1, title: "Upcoming installment", window: "Before due date", requested: "ACTIVE_UNRESTRICTED", verified: "SIMULATED_UNRESTRICTED", note: "Friendly reminders only inside 8 AM–7 PM IST.", safe: true },
  { step: 2, title: "Payment due", window: "Day 0", requested: "ACTIVE_UNRESTRICTED", verified: "SIMULATED_UNRESTRICTED", note: "Borrower sees due amount & shop UPI option.", safe: true },
  { step: 3, title: "Payment overdue", window: "1–29 DPD", requested: "REMINDER_ONLY", verified: "SIMULATED_UNRESTRICTED", note: "DB hard-blocks any restriction command below 30 DPD.", safe: true },
  { step: 4, title: "Customer reminder & notice", window: "30–59 DPD", requested: "NOTICE_SENT_PARTIAL", verified: "SIMULATED_UNRESTRICTED", note: "Formal notice required BEFORE partial restriction (never live without auth).", safe: true },
  { step: 5, title: "Payment dispute raised", window: "Any DPD", requested: "UNLOCK_PENDING", verified: "SIMULATED_UNRESTRICTED", note: "Open dispute immediately freezes escalation and queues safe restore.", safe: true },
  { step: 6, title: "Payment verification", window: "Staff action", requested: "UNLOCK_PENDING", verified: "SIMULATED_UNRESTRICTED", note: "Shop manually confirms cash/UPI/bank credit — screenshots alone never clear dues.", safe: true },
  { step: 7, title: "Account restoration", window: "1-hour SLA", requested: "ACTIVE_UNRESTRICTED", verified: "SIMULATED_UNRESTRICTED", note: "Device must ACK restore; offline 72h dead-man switch protects essential access.", safe: true },
  { step: 8, title: "Full repayment", window: "₹0 balance", requested: "UNLOCK_PENDING", verified: "ACK pending", note: "Server queues permanent RELEASE_DEVICE command automatically.", safe: true },
  { step: 9, title: "Agreement completion", window: "After ACK", requested: "RELEASED_COMPLETED", verified: "RELEASED_COMPLETED", note: "Only after device ACK does status move to RELEASED_COMPLETED.", safe: true },
];

export const TROUBLESHOOTING_ITEMS: Array<{
  id: string;
  issue: string;
  category: string;
  cause: string;
  check: string;
  resolution: string;
  escalate: string;
}> = [
  { id: "signin", issue: "Unable to sign in", category: "Access", cause: "Unverified email, expired session, wrong password, or missing AAL2 MFA for owner actions.", check: "Confirm email is verified and authenticator code clock is synced.", resolution: "Use Forgot password? or sign in again with your 6-digit TOTP authenticator code.", escalate: "Contact shop owner to verify active staff membership." },
  { id: "link-fail", issue: "Customer account linking failed", category: "Onboarding", cause: "Customer email differs from invite or invite expired (24h default).", check: "Verify the email used on Android matches the invite exactly.", resolution: "Re-issue invite or share a fresh hash-fragment live borrower link from Agreement details.", escalate: "Escalate if account is already linked to a different customer record." },
  { id: "qr-expired", issue: "QR expired", category: "QR Enrollment", cause: "Session TTL elapsed before scanning.", check: "Look at expiry timestamp on the Agreement details card.", resolution: "Rotate/re-issue a fresh single-use QR (previous session is revoked automatically).", escalate: "Not needed unless repeated expiry occurs within seconds (check device clock)." },
  { id: "dup-device", issue: "Duplicate device registration", category: "Inventory", cause: "IMEI-1, IMEI-2, or serial already attached to a sold/active agreement.", check: "Search Inventory by last 4 digits of IMEI/serial.", resolution: "Verify packaging label. Never bypass duplicate active IMEI protection for sold phones.", escalate: "Escalate to owner if a device was validly returned/resold." },
  { id: "android-offline", issue: "Android application not connecting", category: "Android", cause: "No internet, firewall/DNS block, or OEM battery saver stopping JobScheduler.", check: "Check Wi-Fi/data and open Device Diagnostics → Battery settings.", resolution: "Reconnect network, pull Refresh in the app, and exempt EMIGuard from aggressive battery kills.", escalate: "If backend returns 5xx repeatedly, check staging health." },
  { id: "status-stale", issue: "Device status not updating", category: "Devices", cause: "QR scanned without device heartbeat yet, or sync error recorded.", check: "Compare requested_state vs. verified_device_state in Compatibility.", resolution: "Open app on test device and tap Refresh; inspect last_communication_at.", escalate: "Log model/firmware/OEM caveat in Device Compatibility Registry." },
  { id: "unsupported-oem", issue: "Unsupported manufacturer or model", category: "Compatibility", cause: "Pre-Android 8 (API < 26), pre-Android 14 for DeviceLockManager, or untested OEM.", check: "Read DeviceDiagnostics in Android app and Compatibility Dashboard.", resolution: "Keep provider on simulated mode. Do NOT substitute ordinary Device Owner for consumer loans.", escalate: "Track hardware test in PHYSICAL_DEVICE_QA_GUIDE.md." },
  { id: "emi-wrong", issue: "Incorrect EMI calculation", category: "Finance", cause: "Mismatch between Flat vs. Reducing method, fee, down payment, or rounding on last EMI.", check: "Verify selling price, down payment, annual rate, tenure, and method.", resolution: "Use the built-in EMI Calculator to confirm exact final-EMI rounding adjustment.", escalate: "Never edit signed agreements directly; review with owner before activation." },
  { id: "payment-missing", issue: "Payment not reflected", category: "Collections", cause: "UPI screenshot sent by customer without staff verification, or offline browser tab.", check: "Check Collections ledger and bank/UPI statement.", resolution: "Post verified payment manually in Admin Web; refresh customer app.", escalate: "Escalate if bank debit succeeded but receipt reference is missing." },
  { id: "dup-payment", issue: "Duplicate payment", category: "Collections", cause: "Staff tapped Submit twice or re-entered the same UPI/cash reference.", check: "Filter Collections by agreement and reference ID.", resolution: "Idempotent post_cash blocks exact duplicate refs. Reverse accidental duplicate with an audit reason.", escalate: "Owner reviews append-only ledger & financial_documents." },
  { id: "release-pending", issue: "Agreement completion pending", category: "Completion", cause: "Balance reached ₹0 (state UNLOCK_PENDING) but device hasn't ACKed RELEASE_DEVICE yet.", check: "Check Agreement details & Compatibility last_communication_at.", resolution: "Ask borrower to open EMIGuard online and tap Refresh so release ACK completes.", escalate: "Contact support if ACK fails after 1 hour with active internet." },
  { id: "network-down", issue: "Network unavailable", category: "Connectivity", cause: "Temporary ISP/mobile outage or staging maintenance.", check: "Test connectivity on a second device.", resolution: "Wait for reconnect; offline safeguards ensure calls/emergency dial (112, 100, 108) stay usable.", escalate: "Report prolonged outages with timestamp and error banner text." },
  { id: "support-recovery", issue: "Customer support and recovery", category: "Safety", cause: "Lost device, dispute, or urgent access question.", check: "Verify GRO contact details in Settings & Support tab.", resolution: "Open a Dispute to pause escalation, verify shop support card, and use authorized recovery only.", escalate: "Escalate legal or regulatory queries to independent counsel (EMIA-025)." },
];

export const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  { q: "Does the Training Simulator change real shop or customer data?", a: "Never. Everything runs in isolated browser memory inside Shivam Electronics — Training Mode with zero database writes and zero real device commands." },
  { q: "Can EMIGuard lock customer phones in India right now?", a: "No. Real consumer financing restrictions are disabled (ENABLE_REAL_RESTRICTIONS = false) pending official Google DLC partner onboarding via Globetek or Trustonic (EMIA-010) and independent legal review (EMIA-025)." },
  { q: "Does scanning a QR code prove the phone is managed?", a: "No. Only a token-backed device heartbeat/ACK populates verified_device_state. Admin Web always separates requested_state from verified_device_state." },
  { q: "Why can one customer email show two EMIs in the Android app?", a: "Repeat customers can finance multiple phones under the same profile. The new 4-tab Android UI adds switcher pills so one focused EMI displays at a time." },
  { q: "Does uploading a UPI screenshot automatically mark an EMI paid?", a: "No. Shop staff must verify actual cash/UPI/bank receipt before recording payment." },
  { q: "Are emergency numbers always available?", a: "Yes. 112, 100, 108, incoming calls, SMS, and essential settings stay protected under EMIGuard policy rules." },
];

export const QUIZ_QUESTIONS: Array<{
  id: string;
  q: string;
  options: string[];
  answer: number;
  explanation: string;
}> = [
  {
    id: "q1",
    q: "For ₹20,000 price, ₹5,000 down, 12% annual flat interest, 6 months — what is the monthly EMI?",
    options: ["₹2,500", "₹2,650", "₹2,750", "₹3,333"],
    answer: 1,
    explanation: "Financed ₹15,000 + ₹900 flat interest = ₹15,900 ÷ 6 = ₹2,650/month.",
  },
  {
    id: "q2",
    q: "Does scanning a QR code alone verify Android management enrollment or commercial authorization?",
    options: ["Yes, immediately", "No — heartbeat ACK & official authorization are separate", "Only on Samsung devices", "Only for cash sales"],
    answer: 1,
    explanation: "QR scan validates once; verified_device_state updates only after heartbeat ACK, and commercial financing stays blocked pending EMIA-010.",
  },
  {
    id: "q3",
    q: "When a borrower reaches ₹0 balance, what happens before status becomes RELEASED_COMPLETED?",
    options: ["Instant deletion of ledger", "State enters UNLOCK_PENDING until device ACK confirms release", "Staff must delete the customer", "Nothing happens"],
    answer: 1,
    explanation: "Full repayment queues RELEASE_DEVICE under UNLOCK_PENDING; ledger stays append-only and RELEASED_COMPLETED waits for ACK.",
  },
  {
    id: "q4",
    q: "What happens to a payment uploaded as a screenshot by the borrower?",
    options: ["Auto-marked paid", "Staff must verify actual cash/UPI/bank receipt before posting", "Sent to Firebase", "Deletes overdue history"],
    answer: 1,
    explanation: "EMIGuard never marks a payment successful from a screenshot alone.",
  },
];

export const TARGET_OEMS_GUIDE: Array<{ name: string; android: string; note: string }> = [
  { name: "Samsung", android: "14–16", note: "Check One UI battery optimization exclusions for JobScheduler sync." },
  { name: "Google Pixel", android: "14–16", note: "Reference stock Android; hardware QA pending." },
  { name: "Motorola", android: "14–16", note: "Near-stock Android; hardware QA pending." },
  { name: "OnePlus", android: "14–16", note: "Check OxygenOS battery optimization / App Lock settings." },
  { name: "Oppo", android: "14–16", note: "ColorOS aggressively suspends background jobs unless excluded." },
  { name: "Realme", android: "14–16", note: "Realme UI restricts background sync unless allowed." },
  { name: "Vivo", android: "14–16", note: "Funtouch OS may stop background sync without exemption." },
  { name: "iQOO", android: "14–16", note: "OriginOS/Funtouch OS may restrict background sync." },
  { name: "Nothing", android: "14–16", note: "Light Android skin; hardware QA pending." },
  { name: "Xiaomi", android: "14–16", note: "HyperOS/MIUI battery saver & autostart rules." },
  { name: "Redmi", android: "14–16", note: "HyperOS/MIUI battery saver & autostart rules." },
  { name: "POCO", android: "14–16", note: "HyperOS/MIUI battery saver & autostart rules." },
  { name: "Infinix", android: "14–16", note: "XOS Power Marathon may defer periodic jobs." },
  { name: "Tecno", android: "14–16", note: "HiOS power saving may defer periodic jobs." },
];

export type TourStep = {
  target: string;
  title: string;
  body: string;
};

export const ADMIN_GUIDED_TOURS: Record<string, { label: string; steps: TourStep[] }> = {
  overview: {
    label: "Admin Portal Essentials",
    steps: [
      { target: '[data-tour="nav-dashboard"]', title: "Dashboard", body: "Track monthly collections, overdue aging buckets, and upcoming EMIs in one view." },
      { target: '[data-tour="global-search"]', title: "Quick Search", body: "Find customers, devices, or agreements instantly by name or last 4 digits." },
      { target: '[data-tour="branch-filter"]', title: "Branch Filter", body: "Scope Dashboard metrics, Inventory, and Collections to a specific branch." },
      { target: '[data-tour="primary-action"]', title: "Primary Action", body: "Start a 4-step New sale (including unlisted ad-hoc phones) or add records on the active tab." },
      { target: '[data-tour="nav-compatibility"]', title: "Compatibility & Devices", body: "Check 14-OEM status and compare requested_state vs. verified_device_state." },
      { target: '[data-tour="nav-learning"]', title: "Learning Center", body: "Return here anytime for the simulator, EMI calculator, QR guide, and troubleshooting." },
    ],
  },
};

export const PROGRESS_STORAGE_KEY = "emiguard_learning_progress_v1";

export type LearningProgress = {
  completedModules: LearningModuleId[];
  lastModule: LearningModuleId;
  quizPassed: boolean;
  practicalPassed: boolean;
  learnerName: string;
  completedAt?: string;
};

export const DEFAULT_PROGRESS: LearningProgress = {
  completedModules: [],
  lastModule: "getting-started",
  quizPassed: false,
  practicalPassed: false,
  learnerName: "",
};

export function loadLearningProgress(): LearningProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<LearningProgress>;
    return {
      completedModules: Array.isArray(parsed.completedModules) ? parsed.completedModules : [],
      lastModule: (parsed.lastModule as LearningModuleId) || "getting-started",
      quizPassed: Boolean(parsed.quizPassed),
      practicalPassed: Boolean(parsed.practicalPassed),
      learnerName: typeof parsed.learnerName === "string" ? parsed.learnerName.slice(0, 80) : "",
      completedAt: typeof parsed.completedAt === "string" ? parsed.completedAt : undefined,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveLearningProgress(progress: LearningProgress): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}
