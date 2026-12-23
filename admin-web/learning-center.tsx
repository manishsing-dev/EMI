import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Play,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { QrCodeSvg } from "./qr-code";
import {
  calculateEmiSchedule,
  FAQ_ITEMS,
  LEARNING_MODULES,
  loadLearningProgress,
  OVERDUE_TIMELINE,
  QR_SCENARIOS,
  QUIZ_QUESTIONS,
  saveLearningProgress,
  TARGET_OEMS_GUIDE,
  TROUBLESHOOTING_ITEMS,
  WORKFLOW_STEPS,
  type EmiMethod,
  type FeatureBadge,
  type LearningModuleId,
  type LearningProgress,
  type QrScenarioId,
} from "./learning-data";
import "./learning-center.css";

const inr = (amount: number) =>
  "₹" + Math.round(amount).toLocaleString("en-IN");

function badgeClass(badge: FeatureBadge) {
  if (badge === "Implemented") return "ok";
  if (badge === "Simulated") return "sim";
  if (badge === "Pending Hardware") return "warn";
  return "err";
}

type SimPayment = {
  id: string;
  ref: string;
  amount: number;
  method: "Cash" | "UPI" | "Bank Transfer";
  date: string;
  reversed?: boolean;
  reason?: string;
};

type PhoneTab = "login" | "home" | "plan" | "payments" | "support";

const SIM_STEPS_LIST = [
  "Configure shop information",
  "Add a branch",
  "Register a staff member",
  "Add smartphone inventory",
  "Register a fictional customer",
  "Add sample KYC information",
  "Add a guarantor",
  "Create an EMI agreement",
  "Calculate installments",
  "Review the agreement",
  "Confirm the simulated sale",
  "Generate a demonstration QR",
  "Simulate customer account linking",
  "View the customer dashboard",
  "Record installment payment",
  "Record partial payment",
  "Demonstrate overdue handling",
  "Demonstrate dispute handling",
  "Complete full repayment",
  "Close the agreement",
];

export default function LearningCenter({
  onLaunchTour,
  onNavigate,
}: {
  onLaunchTour?: () => void;
  onNavigate?: (pageIndex: number) => void;
}) {
  const [progress, setProgress] = useState<LearningProgress>(() => loadLearningProgress());
  const [active, setActive] = useState<LearningModuleId>(progress.lastModule || "getting-started");
  const [search, setSearch] = useState("");
  const [activeWfStep, setActiveWfStep] = useState(1);

  // Isolated virtual shop state — Shivam Electronics — Training Mode
  const [shopName, setShopName] = useState("Shivam Electronics — Training Mode");
  const [branchName, setBranchName] = useState("Main Counter");
  const [staffName, setStaffName] = useState("Demo Cashier");
  const [deviceModel, setDeviceModel] = useState("Samsung Galaxy A55 (Demo)");
  const [customerName, setCustomerName] = useState("Rohan Demo Customer");
  const [customerPhone, setCustomerPhone] = useState("9800000001");
  const [guarantorName, setGuarantorName] = useState("Amit Demo Guarantor");
  const [sellingPrice, setSellingPrice] = useState(20000);
  const [downPayment, setDownPayment] = useState(5000);
  const [annualRate, setAnnualRate] = useState(12);
  const [months, setMonths] = useState(6);
  const [method, setMethod] = useState<EmiMethod>("Flat");
  const [simDone, setSimDone] = useState<number[]>([]);
  const [simLinked, setSimLinked] = useState(false);
  const [simDisputeOpen, setSimDisputeOpen] = useState(false);
  const [simAgreementClosed, setSimAgreementClosed] = useState(false);
  const [simPayments, setSimPayments] = useState<SimPayment[]>([]);
  const [payAmount, setPayAmount] = useState(2650);
  const [payMethod, setPayMethod] = useState<"Cash" | "UPI" | "Bank Transfer">("UPI");
  const [payRef, setPayRef] = useState("TRN-1001");
  const [payError, setPayError] = useState("");

  // QR module
  const [qrKind, setQrKind] = useState<"device_registration" | "customer_link" | "managed_test_enrollment" | "official_dlc_partner">("device_registration");
  const [qrScenario, setQrScenario] = useState<QrScenarioId>("success");

  // Android phone simulator
  const [phoneTab, setPhoneTab] = useState<PhoneTab>("home");

  // Quiz & Certificate
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizResult, setQuizResult] = useState<string>("");
  const [troubleQuery, setTroubleQuery] = useState("");
  const [overdueIdx, setOverdueIdx] = useState(0);

  const schedule = useMemo(
    () =>
      calculateEmiSchedule({
        sellingPriceInr: sellingPrice,
        downPaymentInr: downPayment,
        annualRatePct: annualRate,
        months,
        method,
        firstDueDate: "2027-01-21",
      }),
    [sellingPrice, downPayment, annualRate, months, method],
  );

  const paidTotal = useMemo(
    () => simPayments.filter((p) => !p.reversed).reduce((s, p) => s + p.amount, 0),
    [simPayments],
  );
  const outstanding = Math.max(0, schedule.totalRepayment - paidTotal);
  const completionPct = Math.round(
    (progress.completedModules.length / LEARNING_MODULES.length) * 100,
  );
  const activeMeta = LEARNING_MODULES.find((m) => m.id === active) || LEARNING_MODULES[0];
  const activeIndex = LEARNING_MODULES.findIndex((m) => m.id === active);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return LEARNING_MODULES;
    return LEARNING_MODULES.filter((m) =>
      `${m.title} ${m.summary} ${m.keywords.join(" ")}`.toLowerCase().includes(q),
    );
  }, [search]);

  const filteredTroubleshooting = useMemo(() => {
    const q = (troubleQuery || search).trim().toLowerCase();
    if (!q) return TROUBLESHOOTING_ITEMS;
    return TROUBLESHOOTING_ITEMS.filter((t) =>
      `${t.issue} ${t.category} ${t.cause} ${t.resolution}`.toLowerCase().includes(q),
    );
  }, [troubleQuery, search]);

  function updateProgress(next: LearningProgress) {
    setProgress(next);
    saveLearningProgress(next);
  }

  function openModule(id: LearningModuleId) {
    setActive(id);
    updateProgress({ ...progress, lastModule: id });
  }

  function markComplete(id: LearningModuleId) {
    if (progress.completedModules.includes(id)) return;
    updateProgress({
      ...progress,
      completedModules: [...progress.completedModules, id],
      lastModule: id,
    });
  }

  function markSimStep(stepNo: number) {
    setSimDone((prev) => {
      const next = prev.includes(stepNo) ? prev : [...prev, stepNo];
      if (next.length >= 10 && !progress.practicalPassed) {
        updateProgress({
          ...progress,
          practicalPassed: true,
          completedAt: new Date().toISOString().slice(0, 10),
        });
      }
      return next;
    });
  }

  function resetDemo() {
    setShopName("Shivam Electronics — Training Mode");
    setBranchName("Main Counter");
    setStaffName("Demo Cashier");
    setDeviceModel("Samsung Galaxy A55 (Demo)");
    setCustomerName("Rohan Demo Customer");
    setCustomerPhone("9800000001");
    setGuarantorName("Amit Demo Guarantor");
    setSellingPrice(20000);
    setDownPayment(5000);
    setAnnualRate(12);
    setMonths(6);
    setMethod("Flat");
    setSimDone([]);
    setSimLinked(false);
    setSimDisputeOpen(false);
    setSimAgreementClosed(false);
    setSimPayments([]);
    setPayAmount(2650);
    setPayRef("TRN-1001");
    setPayError("");
    setPhoneTab("home");
    setQrScenario("success");
    setOverdueIdx(0);
  }

  function postSimPayment(overrideAmt?: number) {
    setPayError("");
    const amt = Math.round(overrideAmt ?? payAmount);
    if (!amt || amt <= 0) {
      setPayError("Enter an amount greater than ₹0.");
      return;
    }
    if (amt > outstanding) {
      setPayError(`Amount exceeds remaining balance (${inr(outstanding)}).`);
      return;
    }
    const cleanRef = payRef.trim() || `TRN-${1001 + simPayments.length}`;
    if (simPayments.some((p) => !p.reversed && p.ref.toLowerCase() === cleanRef.toLowerCase())) {
      setPayError(`Duplicate reference "${cleanRef}" blocked (idempotency protection).`);
      return;
    }
    const row: SimPayment = {
      id: `${Date.now()}-${simPayments.length}`,
      ref: cleanRef,
      amount: amt,
      method: payMethod,
      date: new Date().toISOString().slice(0, 10),
    };
    const nextPayments = [row, ...simPayments];
    setSimPayments(nextPayments);
    setPayRef(`TRN-${1002 + simPayments.length}`);
    if (amt < (schedule.monthlyEmi || amt)) markSimStep(16);
    else markSimStep(15);
    const nextPaid = nextPayments.filter((p) => !p.reversed).reduce((s, p) => s + p.amount, 0);
    if (nextPaid >= schedule.totalRepayment) {
      markSimStep(19);
    }
  }

  function reverseSimPayment(id: string) {
    setSimPayments((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, reversed: true, reason: "Training reversal (audited)" } : p,
      ),
    );
  }

  function submitQuiz() {
    let score = 0;
    for (const q of QUIZ_QUESTIONS) {
      if (quizAnswers[q.id] === q.answer) score++;
    }
    const passed = score === QUIZ_QUESTIONS.length;
    setQuizResult(`Score: ${score}/${QUIZ_QUESTIONS.length}${passed ? " — Passed! Certificate unlocked." : " — Review explanations and retry."}`);
    if (passed) {
      updateProgress({
        ...progress,
        quizPassed: true,
        completedAt: progress.completedAt || new Date().toISOString().slice(0, 10),
      });
    }
  }

  const demoQrPayload = `EMIGUARD-TRAINING-ONLY:${qrKind}:SHIVAM-DEMO:${customerPhone.slice(-4)}:NO-REAL-AUTH`;
  const activeScenario = QR_SCENARIOS.find((s) => s.id === qrScenario) || QR_SCENARIOS[0];

  function renderPhoneSimulator() {
    const pct = schedule.totalRepayment > 0 ? Math.min(100, Math.round((paidTotal / schedule.totalRepayment) * 100)) : 0;
    return (
      <div className="lc-phone-frame" aria-label="Interactive Android customer app simulator">
        <div className="lc-phone-status">
          <span>9:41</span>
          <span>SIMULATED · 5G</span>
        </div>
        <div className="lc-phone-body">
          {phoneTab === "login" && (
            <div className="lc-phone-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <strong>EMIGuard Sign-in</strong>
              <span style={{ color: "var(--p-device-muted)" }}>Linked account: demo@customer.invalid</span>
              <button
                type="button"
                className="primary"
                style={{ width: "100%", borderRadius: 99, padding: "8px 12px", background: "var(--p-device-hero)", color: "var(--p-neutral-0)" }}
                onClick={() => {
                  setSimLinked(true);
                  markSimStep(13);
                  setPhoneTab("home");
                }}
              >
                Simulate Sign In
              </button>
              <small style={{ color: "var(--p-device-muted)" }}>Uses Keystore AES-256-GCM token storage on real Android.</small>
            </div>
          )}
          {phoneTab === "home" && (
            <>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>Hello, {customerName.split(" ")[0] || "Customer"}</div>
                <div style={{ color: "var(--p-device-muted)", fontSize: 11 }}>{shopName}</div>
              </div>
              <div className="lc-phone-hero">
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, opacity: 0.85 }}>
                  <span>{deviceModel}</span>
                  <span>{pct}%</span>
                </div>
                <span style={{ fontSize: 10, opacity: 0.8 }}>Outstanding balance</span>
                <strong>{inr(outstanding)}</strong>
                <div className="lc-phone-progress">
                  <span style={{ width: `${pct}%`, background: outstanding === 0 ? "var(--p-emerald-400)" : "var(--p-device-accent)" }} />
                </div>
                <span style={{ fontSize: 10, opacity: 0.85 }}>
                  Paid {inr(paidTotal)} of {inr(schedule.totalRepayment)}
                </span>
                {outstanding === 0 ? (
                  <span style={{ background: "var(--p-emerald-800)", borderRadius: 99, padding: "3px 8px", width: "fit-content", fontSize: 10 }}>
                    {simAgreementClosed ? "RELEASED_COMPLETED" : "UNLOCK_PENDING (ACK next)"}
                  </span>
                ) : (
                  <button
                    type="button"
                    style={{ background: "var(--p-device-accent)", color: "var(--p-neutral-0)", borderRadius: 99, padding: "5px 10px", width: "fit-content", fontSize: 10 }}
                    onClick={() => setPhoneTab("payments")}
                  >
                    Pay now via UPI →
                  </button>
                )}
              </div>
              <div className="lc-phone-card">
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Protection status</div>
                <div style={{ fontSize: 11 }}>
                  {simDisputeOpen
                    ? "Dispute hold — escalation paused"
                    : outstanding === 0
                      ? simAgreementClosed
                        ? "Released permanently"
                        : "Release queued (UNLOCK_PENDING)"
                      : "Unrestricted · Simulated mode"}
                </div>
                <div style={{ fontSize: 10, color: "var(--p-device-muted)", marginTop: 4 }}>
                  Emergency 112 · 100 · 108 always active. Zero contacts/SMS/GPS access.
                </div>
              </div>
            </>
          )}
          {phoneTab === "plan" && (
            <div className="lc-phone-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <strong>Repayment Plan ({schedule.installments.length} EMIs)</strong>
              {schedule.installments.slice(0, 6).map((inst, idx) => {
                const cum = schedule.installments.slice(0, idx + 1).reduce((s, x) => s + x.amount, 0);
                const paid = paidTotal >= cum;
                return (
                  <div
                    key={inst.seq}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "5px 0",
                      borderBottom: "1px solid var(--p-device-subtle)",
                      fontSize: 11,
                    }}
                  >
                    <span>
                      {paid ? "✓ " : "○ "}EMI #{inst.seq} · {inst.dueDate}
                    </span>
                    <strong>{inr(inst.amount)}</strong>
                  </div>
                );
              })}
            </div>
          )}
          {phoneTab === "payments" && (
            <div className="lc-phone-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <strong>Payment History ({simPayments.length})</strong>
              {simPayments.length === 0 ? (
                <span style={{ color: "var(--p-device-muted)", fontSize: 11 }}>Post a simulated payment in the admin panel to see it sync here live.</span>
              ) : (
                simPayments.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 11,
                      opacity: p.reversed ? 0.55 : 1,
                      textDecoration: p.reversed ? "line-through" : "none",
                    }}
                  >
                    <span>
                      {p.ref} ({p.method})
                    </span>
                    <strong>{inr(p.amount)}</strong>
                  </div>
                ))
              )}
              <small style={{ color: "var(--p-device-muted)" }}>Shop UPI: shivam.demo@upi (manual verification)</small>
            </div>
          )}
          {phoneTab === "support" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="lc-phone-card">
                <strong>Grievance Officer (GRO)</strong>
                <div style={{ fontSize: 11, color: "var(--p-device-muted)" }}>Demo GRO · gro@shivam.invalid</div>
                <div style={{ fontSize: 11, color: "var(--p-device-muted)" }}>Always-on: 112 · 100 · 108</div>
              </div>
              <div className="lc-phone-card">
                <strong>Dispute & Device Info</strong>
                <div style={{ fontSize: 11, margin: "4px 0" }}>
                  {deviceModel} · {simLinked ? "Linked" : "Pending link"}
                </div>
                <button
                  type="button"
                  style={{ background: simDisputeOpen ? "var(--p-emerald-800)" : "var(--p-device-accent)", color: "var(--p-neutral-0)", borderRadius: 99, padding: "5px 10px", fontSize: 11 }}
                  onClick={() => {
                    setSimDisputeOpen((v) => !v);
                    markSimStep(18);
                  }}
                >
                  {simDisputeOpen ? "Close simulated dispute" : "Raise simulated dispute"}
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="lc-phone-tabs">
          {(["home", "plan", "payments", "support"] as PhoneTab[]).map((t) => (
            <button
              key={t}
              type="button"
              className={phoneTab === t ? "active" : ""}
              onClick={() => setPhoneTab(t)}
            >
              <span>{t === "home" ? "⌂" : t === "plan" ? "▤" : t === "payments" ? "₹" : "♥"}</span>
              <span style={{ textTransform: "capitalize" }}>{t}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  function renderEmiCalculator() {
    return (
      <div className="lc-card">
        <h3>Interactive EMI Calculator</h3>
        <p className="lc-muted">Matches EMIGuard rounding rules (final installment absorbs rounding). Try changing any value.</p>
        <div className="lc-grid-3" style={{ marginTop: 12 }}>
          <label className="lc-field">
            Selling price (₹)
            <input type="number" min={0} value={sellingPrice} onChange={(e) => setSellingPrice(Number(e.target.value) || 0)} />
          </label>
          <label className="lc-field">
            Down payment (₹)
            <input type="number" min={0} value={downPayment} onChange={(e) => setDownPayment(Number(e.target.value) || 0)} />
          </label>
          <label className="lc-field">
            Interest method
            <select value={method} onChange={(e) => setMethod(e.target.value as EmiMethod)}>
              <option value="Flat">Flat interest (annual)</option>
              <option value="Reducing">Reducing balance</option>
              <option value="Zero">Zero-interest (0%)</option>
            </select>
          </label>
          <label className="lc-field">
            Annual rate (%)
            <input
              type="number"
              min={0}
              max={60}
              step={0.5}
              disabled={method === "Zero"}
              value={method === "Zero" ? 0 : annualRate}
              onChange={(e) => setAnnualRate(Number(e.target.value) || 0)}
            />
          </label>
          <label className="lc-field">
            Tenure (months)
            <input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Number(e.target.value) || 1)} />
          </label>
          <div style={{ display: "flex", alignItems: "end" }}>
            <button
              type="button"
              className="outline"
              onClick={() => {
                setSellingPrice(20000);
                setDownPayment(5000);
                setAnnualRate(12);
                setMonths(6);
                setMethod("Flat");
                markSimStep(9);
              }}
            >
              Reset default example
            </button>
          </div>
        </div>
        <div className="lc-stat-row">
          <div className="lc-stat"><small>Financed amount</small><strong>{inr(schedule.financed)}</strong></div>
          <div className="lc-stat"><small>Monthly EMI</small><strong>{inr(schedule.monthlyEmi)}</strong></div>
          <div className="lc-stat"><small>Total interest</small><strong>{inr(schedule.totalInterest)}</strong></div>
          <div className="lc-stat"><small>Total repayment</small><strong>{inr(schedule.totalRepayment)}</strong></div>
        </div>
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr><th>EMI</th><th>Due date</th><th>Principal</th><th>Interest</th><th>Amount</th><th>Balance</th></tr>
            </thead>
            <tbody>
              {schedule.installments.map((inst) => (
                <tr key={inst.seq}>
                  <td>#{inst.seq}</td>
                  <td>{inst.dueDate}</td>
                  <td>{inr(inst.principal)}</td>
                  <td>{inr(inst.interest)}</td>
                  <td><strong>{inr(inst.amount)}</strong></td>
                  <td>{inr(inst.balanceAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  function renderContent() {
    switch (active) {
      case "getting-started":
        return (
          <div className="lc-card">
            <div className="lc-btn-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <h2>Getting Started with EMIGuard</h2>
              <span className={`lc-badge ${badgeClass("Implemented")}`}>Implemented</span>
            </div>
            <p className="lc-muted">
              EMIGuard combines the <strong>Admin Web Portal</strong> (shop staff), <strong>Customer Web Portal</strong> (read-only self-service),
              and <strong>Android Customer App</strong> (native Kotlin 4-tab UI) on a shared Supabase PostgreSQL backend with 19 migrations.
            </p>
            <div className="lc-grid-3" style={{ marginTop: 14 }}>
              <div className="lc-card"><h3>Owner</h3><p className="lc-muted">Full access: staff, settings, New Sale, reversals, QR issuance, compatibility registry, audit logs (AAL2 MFA required).</p></div>
              <div className="lc-card"><h3>Cashier</h3><p className="lc-muted">Collects payments, views agreements/customers/compatibility overview. Cannot reverse payments or manage owners.</p></div>
              <div className="lc-card"><h3>Clerk</h3><p className="lc-muted">Inventory management and Learning Center only. Sales and collections stay protected by Postgres RBAC (`42501`).</p></div>
            </div>
            <div className="lc-grid-2" style={{ marginTop: 14 }}>
              <div className="lc-card"><h3>Live Today</h3><p className="lc-muted">4-step New Sale wizard, ad-hoc unlisted devices, phone lookup, guarantors, EMI schedule, manual UPI/cash ledger, dispute holds, live borrower link, 14-OEM registry.</p></div>
              <div className="lc-card"><h3>Simulated / Blocked</h3><p className="lc-muted">Real consumer device restrictions remain <strong>DISABLED</strong> pending official Google DLC partner onboarding via <strong>Globetek / Trustonic</strong> (`EMIA-010`) and legal signoff (`EMIA-025`).</p></div>
            </div>
          </div>
        );

      case "product-tour":
        return (
          <div className="lc-card">
            <h2>Interactive Guided Product Tour</h2>
            <p className="lc-muted">Launch a non-intrusive spotlight tour over the live Admin Web interface using real navigation elements.</p>
            <div className="lc-btn-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  markComplete("product-tour");
                  onLaunchTour?.();
                }}
              >
                <Play /> Show me how (Start tour)
              </button>
              {onNavigate && (
                <>
                  <button type="button" className="outline" onClick={() => onNavigate(0)}>Open Dashboard</button>
                  <button type="button" className="outline" onClick={() => onNavigate(2)}>Open Inventory</button>
                  <button type="button" className="outline" onClick={() => onNavigate(10)}>Open Compatibility</button>
                </>
              )}
            </div>
            <p className="lc-muted" style={{ marginTop: 12 }}>Tip: Use ← / → arrow keys or Esc anytime during the tour, or click <strong>Help (?)</strong> in the top header.</p>
          </div>
        );

      case "sale-simulator":
        return (
          <div className="lc-grid-2">
            <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="lc-btn-row" style={{ justifyContent: "space-between" }}>
                <h3>Shivam Electronics — Training Mode</h3>
                <span className="lc-badge sim">{simDone.length}/20 steps</span>
              </div>
              <div className="lc-grid-2">
                <label className="lc-field">Shop name<input value={shopName} onChange={(e) => { setShopName(e.target.value); markSimStep(1); }} /></label>
                <label className="lc-field">Branch<input value={branchName} onChange={(e) => { setBranchName(e.target.value); markSimStep(2); }} /></label>
                <label className="lc-field">Staff<input value={staffName} onChange={(e) => { setStaffName(e.target.value); markSimStep(3); }} /></label>
                <label className="lc-field">Device model<input value={deviceModel} onChange={(e) => { setDeviceModel(e.target.value); markSimStep(4); }} /></label>
                <label className="lc-field">Customer name<input value={customerName} onChange={(e) => { setCustomerName(e.target.value); markSimStep(5); }} /></label>
                <label className="lc-field">Customer mobile<input value={customerPhone} onChange={(e) => { setCustomerPhone(e.target.value); markSimStep(5); }} /></label>
                <label className="lc-field">Guarantor<input value={guarantorName} onChange={(e) => { setGuarantorName(e.target.value); markSimStep(7); }} /></label>
              </div>
              <div className="lc-btn-row">
                <button type="button" className="outline" onClick={() => markSimStep(6)}>Add sample KYC</button>
                <button type="button" className="outline" onClick={() => { markSimStep(8); markSimStep(9); markSimStep(10); markSimStep(11); }}>Confirm simulated sale</button>
                <button type="button" className="outline" onClick={() => { markSimStep(12); setActive("qr-guide"); }}>Generate demo QR</button>
                <button type="button" className="outline" onClick={() => { setSimLinked(true); markSimStep(13); markSimStep(14); setPhoneTab("home"); }}>Link customer app</button>
                <button type="button" className="outline" onClick={() => { postSimPayment(schedule.monthlyEmi); }}>Post 1 EMI ({inr(schedule.monthlyEmi)})</button>
                <button type="button" className="outline" onClick={() => { markSimStep(17); setActive("overdue-guide"); }}>Overdue demo</button>
                <button type="button" className="outline" onClick={() => { setSimDisputeOpen(true); markSimStep(18); }}>Dispute demo</button>
                <button type="button" className="primary" disabled={outstanding > 0} onClick={() => { setSimAgreementClosed(true); markSimStep(20); }}>Close agreement</button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                {SIM_STEPS_LIST.map((step, i) => {
                  const num = i + 1;
                  const done = simDone.includes(num);
                  return (
                    <button
                      key={num}
                      type="button"
                      className={`lc-sim-step ${done ? "done" : ""}`}
                      onClick={() => markSimStep(num)}
                    >
                      <span>{num}. {step}</span>
                      <span className={`lc-badge ${done ? "ok" : "sim"}`}>{done ? "Done" : "Mark"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="lc-card">
              <h3>Live Synced Customer App Preview</h3>
              <p className="lc-muted" style={{ marginBottom: 10 }}>Every payment, dispute, or closure you trigger on the left updates this smartphone instantly.</p>
              {renderPhoneSimulator()}
            </div>
          </div>
        );

      case "customer-guide":
        return (
          <div className="lc-card">
            <h2>Customer Registration Guide</h2>
            <p className="lc-muted">Phone-first identity means staff never have to invent fake emails or passwords at the counter.</p>
            <ol style={{ lineHeight: 1.7, fontSize: 13 }}>
              <li>Enter the 10-digit mobile number in <strong>New sale → Step 1</strong> (`+91` and spaces auto-normalized).</li>
              <li>If found, review the <strong>Returning Customer Found</strong> card: choose <em>Use existing</em>, <em>Edit profile info</em> (never mutates historical signer names), or <em>Use as new</em>.</li>
              <li>Record explicit consent before capturing sample KYC metadata (private `kyc-private` bucket; staff-only signed URLs).</li>
              <li>Optionally attach a <strong>Guarantor</strong> who gets a separate read-only dashboard showing linked devices.</li>
            </ol>
          </div>
        );

      case "inventory-guide":
        return (
          <div className="lc-card">
            <h2>Inventory Management Guide</h2>
            <p className="lc-muted">Sell from stock OR complete an unlisted <code>ad_hoc_sale</code> directly inside the New Sale wizard.</p>
            <ol style={{ lineHeight: 1.7, fontSize: 13 }}>
              <li>Scan packaging QR/barcode or manually enter <strong>Brand, Model, Serial, IMEI-1, and optional IMEI-2</strong>.</li>
              <li>IMEI format is validated with the <strong>Luhn mod-10 checksum</strong>; supervisor override requires a logged reason.</li>
              <li>Active duplicate IMEIs are blocked by PostgreSQL to prevent double-selling financed devices.</li>
              <li>Raw IMEIs and serials stay hidden from general Data API reads — staff see masked <code>•••• 1234</code> tails.</li>
            </ol>
          </div>
        );

      case "agreement-guide":
        return renderEmiCalculator();

      case "qr-guide":
        return (
          <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="lc-btn-row" style={{ justifyContent: "space-between" }}>
              <h2>QR Enrollment Guide (4 Distinct Tracks)</h2>
              <span className="lc-badge sim">Non-operational Demo QR</span>
            </div>
            <div className="lc-btn-row">
              {(
                [
                  ["device_registration", "1. Device Registration"],
                  ["customer_link", "2. Customer Link"],
                  ["managed_test_enrollment", "3. Managed Test (Lab)"],
                  ["official_dlc_partner", "4. Globetek / Trustonic"],
                ] as const
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`lc-pill ${qrKind === k ? "active" : ""}`} onClick={() => setQrKind(k)}>
                  {lbl}
                </button>
              ))}
            </div>
            <div className="lc-btn-row">
              {QR_SCENARIOS.map((s) => (
                <button key={s.id} type="button" className={`lc-pill ${qrScenario === s.id ? "active" : ""}`} onClick={() => setQrScenario(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
            <div className="lc-qr-flow">
              <div className="lc-card" style={{ textAlign: "center" }}>
                <small className="lc-muted">Desktop Admin Portal (Demo)</small>
                <div style={{ display: "flex", justifyContent: "center", margin: "10px 0" }}>
                  <QrCodeSvg value={demoQrPayload} size={150} label="Training demonstration QR code" />
                </div>
                <div className={`lc-badge ${activeScenario.tone === "ok" ? "ok" : activeScenario.tone === "warn" ? "warn" : activeScenario.tone === "err" ? "err" : "sim"}`}>
                  {activeScenario.httpOrCode}
                </div>
                <p className="lc-muted" style={{ marginTop: 8 }}>{activeScenario.adminMsg}</p>
              </div>
              <div className="lc-qr-pulse">
                <svg width="64" height="24" viewBox="0 0 64 24" aria-hidden="true">
                  <line x1="2" y1="12" x2="54" y2="12" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
                  <polygon points="52,6 62,12 52,18" fill="currentColor" />
                </svg>
                <span>Scan → Validate → Heartbeat</span>
              </div>
              <div className="lc-card">
                <small className="lc-muted">Customer Phone Response</small>
                <h3 style={{ marginTop: 8 }}>{activeScenario.label}</h3>
                <p className="lc-muted">{activeScenario.phoneMsg}</p>
                <p style={{ fontSize: 12, marginTop: 10 }}><strong>Safe resolution:</strong> {activeScenario.resolution}</p>
              </div>
            </div>
            <p className="lc-muted">
              <strong>Important:</strong> QR scanning alone does NOT prove Android Device Owner enrollment or commercial financing authorization.
              Managed-device enrollment is strictly for authorized shop-owned lab hardware; commercial restrictions remain disabled until Globetek / Trustonic authorization completes.
            </p>
          </div>
        );

      case "android-guide":
        return (
          <div className="lc-grid-2">
            <div className="lc-card">
              <h2>Android Customer Application Guide</h2>
              <p className="lc-muted">Mirrors the native Kotlin 4-tab Jetpack Compose interface (<strong>Home, Plan, Payments, Support</strong>) plus Login.</p>
              <div className="lc-btn-row" style={{ marginTop: 12 }}>
                {(["login", "home", "plan", "payments", "support"] as PhoneTab[]).map((t) => (
                  <button key={t} type="button" className={`lc-pill ${phoneTab === t ? "active" : ""}`} onClick={() => setPhoneTab(t)}>
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
              <ul style={{ lineHeight: 1.7, fontSize: 13, marginTop: 12 }}>
                <li><strong>Multi-EMI pills:</strong> Accounts with 2+ loans show pill switchers so one focused agreement displays at a time.</li>
                <li><strong>Keystore protection:</strong> Enrollment tokens stored using Android Keystore AES-256-GCM.</li>
                <li><strong>Privacy pledge:</strong> Zero contacts, SMS, call logs, photos, storage, or background GPS permissions.</li>
              </ul>
            </div>
            <div className="lc-card">{renderPhoneSimulator()}</div>
          </div>
        );

      case "payment-guide":
        return (
          <div className="lc-grid-2">
            <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h2>Payment Collection Simulator</h2>
              <div className="lc-stat-row">
                <div className="lc-stat"><small>Total plan</small><strong>{inr(schedule.totalRepayment)}</strong></div>
                <div className="lc-stat"><small>Paid</small><strong>{inr(paidTotal)}</strong></div>
                <div className="lc-stat"><small>Outstanding</small><strong>{inr(outstanding)}</strong></div>
              </div>
              <div className="lc-grid-3">
                <label className="lc-field">Amount (₹)<input type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value) || 0)} /></label>
                <label className="lc-field">Method
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as "Cash" | "UPI" | "Bank Transfer")}>
                    <option>UPI</option><option>Cash</option><option>Bank Transfer</option>
                  </select>
                </label>
                <label className="lc-field">Reference ID<input value={payRef} onChange={(e) => setPayRef(e.target.value)} /></label>
              </div>
              {payError && <div style={{ color: "var(--color-danger-fg)", fontSize: 12 }}>{payError}</div>}
              <div className="lc-btn-row">
                <button type="button" className="primary" onClick={() => postSimPayment()}>Record payment</button>
                <button type="button" className="outline" onClick={() => postSimPayment(Math.min(500, outstanding))}>Partial ₹500</button>
                <button type="button" className="outline" disabled={outstanding === 0} onClick={() => postSimPayment(outstanding)}>Pay remaining ({inr(outstanding)})</button>
              </div>
              <div className="lc-table-wrap">
                <table className="lc-table">
                  <thead><tr><th>Ref</th><th>Method</th><th>Amount</th><th>Action</th></tr></thead>
                  <tbody>
                    {simPayments.length === 0 ? (
                      <tr><td colSpan={4} style={{ color: "var(--muted)" }}>No simulated payments yet.</td></tr>
                    ) : (
                      simPayments.map((p) => (
                        <tr key={p.id} style={{ opacity: p.reversed ? 0.55 : 1 }}>
                          <td>{p.ref}</td><td>{p.method}</td><td>{inr(p.amount)}</td>
                          <td>
                            {p.reversed ? (
                              <span className="lc-badge warn">Reversed</span>
                            ) : (
                              <button type="button" className="lc-pill" onClick={() => reverseSimPayment(p.id)}>Reverse</button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="lc-card">
              <h3>Customer Phone (Real-time Sync)</h3>
              {renderPhoneSimulator()}
            </div>
          </div>
        );

      case "overdue-guide": {
        const cur = OVERDUE_TIMELINE[overdueIdx];
        return (
          <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="lc-btn-row" style={{ justifyContent: "space-between" }}>
              <h2>Overdue Account & Recovery Timeline (Simulated)</h2>
              <span className="lc-badge err">Real locks disabled (`EMIA-010`)</span>
            </div>
            <div className="lc-btn-row">
              {OVERDUE_TIMELINE.map((t, i) => (
                <button key={t.step} type="button" className={`lc-pill ${overdueIdx === i ? "active" : ""}`} onClick={() => setOverdueIdx(i)}>
                  {t.step}. {t.title}
                </button>
              ))}
            </div>
            <div className="lc-card" style={{ background: "var(--bg)" }}>
              <h3>{cur.step}. {cur.title} ({cur.window})</h3>
              <div className="lc-stat-row">
                <div className="lc-stat"><small>Requested state (DB)</small><strong style={{ fontSize: 13 }}>{cur.requested}</strong></div>
                <div className="lc-stat"><small>Verified state (Device)</small><strong style={{ fontSize: 13 }}>{cur.verified}</strong></div>
              </div>
              <p className="lc-muted">{cur.note}</p>
            </div>
            <p className="lc-muted">Official Google DLC integration through <strong>Globetek</strong> or <strong>Trustonic</strong> remains subject to formal authorization. Emergency calls (112, 100, 108), incoming calls, and SMS stay protected.</p>
          </div>
        );
      }

      case "completion-guide":
        return (
          <div className="lc-card">
            <h2>Agreement Completion & Permanent Release</h2>
            <p className="lc-muted">Financial history is append-only. Closing a loan never deletes receipts or audit logs.</p>
            <ol style={{ lineHeight: 1.8, fontSize: 13 }}>
              <li>Post verified final payment so outstanding balance reaches <strong>₹0</strong>.</li>
              <li>PostgreSQL transitions agreement state to <strong><code>UNLOCK_PENDING</code></strong> and queues <code>RELEASE_DEVICE</code>.</li>
              <li>Only after the Android device sends a verified <strong><code>ACKED</code></strong> heartbeat does status move to <strong><code>RELEASED_COMPLETED</code></strong>.</li>
              <li>On authorized managed test phones, <code>clearDeviceOwnerApp()</code> permanently releases device management.</li>
            </ol>
          </div>
        );

      case "compatibility-guide":
        return (
          <div className="lc-card">
            <div className="lc-btn-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <h2>Device Compatibility Guide (14 Manufacturers)</h2>
              <span className="lc-badge warn">Pending hardware QA</span>
            </div>
            <p className="lc-muted" style={{ marginBottom: 10 }}>Compatibility is tracked by exact model, Android version, and firmware — never by manufacturer name alone.</p>
            <div className="lc-table-wrap">
              <table className="lc-table">
                <thead><tr><th>Manufacturer</th><th>Target Android</th><th>Status</th><th>Documented Note</th></tr></thead>
                <tbody>
                  {TARGET_OEMS_GUIDE.map((o) => (
                    <tr key={o.name}>
                      <td><strong>{o.name}</strong></td>
                      <td>{o.android}</td>
                      <td><span className="lc-badge warn">Untested</span></td>
                      <td style={{ whiteSpace: "normal" }}>{o.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case "troubleshooting":
        return (
          <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2>Interactive Troubleshooting Center ({filteredTroubleshooting.length}/{TROUBLESHOOTING_ITEMS.length})</h2>
            <div className="lc-search" style={{ marginTop: 0 }}>
              <Search />
              <input placeholder="Filter issues (QR, login, IMEI, offline, duplicate...)" value={troubleQuery} onChange={(e) => setTroubleQuery(e.target.value)} />
            </div>
            {filteredTroubleshooting.map((item) => (
              <details key={item.id} className="lc-accordion">
                <summary>
                  <span>{item.issue}</span>
                  <span className="lc-badge sim">{item.category}</span>
                </summary>
                <p><strong>Possible cause:</strong> {item.cause}</p>
                <p><strong>What to check:</strong> {item.check}</p>
                <p><strong>Safe resolution:</strong> {item.resolution}</p>
                <p><strong>When to escalate:</strong> {item.escalate}</p>
              </details>
            ))}
          </div>
        );

      case "faq":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <h2>Frequently Asked Questions</h2>
              {FAQ_ITEMS.map((f) => (
                <details key={f.q} className="lc-accordion">
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
            <div className="lc-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <h2>Knowledge Check Quiz</h2>
              {QUIZ_QUESTIONS.map((q, idx) => (
                <div key={q.id} className="lc-card" style={{ background: "var(--bg)" }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>{idx + 1}. {q.q}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {q.options.map((opt, oi) => (
                      <label key={opt} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
                        <input
                          type="radio"
                          name={q.id}
                          checked={quizAnswers[q.id] === oi}
                          onChange={() => setQuizAnswers((p) => ({ ...p, [q.id]: oi }))}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                  {quizResult && (
                    <small className="lc-muted" style={{ display: "block", marginTop: 6 }}>{q.explanation}</small>
                  )}
                </div>
              ))}
              <div className="lc-btn-row">
                <button type="button" className="primary" onClick={submitQuiz}>Check answers</button>
                {quizResult && <span style={{ fontWeight: 600, fontSize: 13 }}>{quizResult}</span>}
              </div>
            </div>
            {(progress.quizPassed || progress.practicalPassed) && (
              <div className="lc-cert">
                <Award style={{ width: 32, height: 32, color: "var(--accent)", margin: "0 auto" }} />
                <h2 style={{ marginTop: 8 }}>EMIGuard Training Completion Certificate</h2>
                <p className="lc-muted">Awarded to</p>
                <input
                  className="lc-no-print"
                  placeholder="Enter learner name to print"
                  value={progress.learnerName}
                  onChange={(e) => updateProgress({ ...progress, learnerName: e.target.value })}
                  style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "6px 12px", textAlign: "center", margin: "8px 0" }}
                />
                <h3 style={{ fontSize: 22, margin: "6px 0" }}>{progress.learnerName || "EMIGuard Learner"}</h3>
                <p className="lc-muted">
                  Quiz: {progress.quizPassed ? "Passed" : "Pending"} · Practical Simulator: {progress.practicalPassed ? "Passed" : "Pending"} · Date: {progress.completedAt || new Date().toISOString().slice(0, 10)}
                </p>
                <button type="button" className="outline lc-no-print" style={{ marginTop: 12 }} onClick={() => window.print()}>
                  <Printer /> Print Certificate
                </button>
              </div>
            )}
          </div>
        );
    }
  }

  return (
    <div className="lc-root">
      <div className="lc-banner" role="note">
        <div className="lc-banner-text">
          <AlertTriangle />
          <span>TRAINING MODE — No real customer, payment or device data will be changed.</span>
        </div>
        <div className="lc-btn-row">
          <button type="button" className="outline" onClick={resetDemo}>
            <RotateCcw /> Reset Demo
          </button>
          {onLaunchTour && (
            <button type="button" className="primary" onClick={onLaunchTour}>
              <Play /> Show me how
            </button>
          )}
        </div>
      </div>

      <div className="lc-top-grid">
        <div className="lc-card">
          <div className="lc-btn-row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2>EMIGuard Learning Center</h2>
              <p className="lc-muted">Learn every shop workflow interactively — no technical background needed.</p>
            </div>
            <ShieldCheck style={{ color: "var(--accent)" }} />
          </div>
          <div className="lc-search">
            <Search />
            <input
              aria-label="Search training topics"
              placeholder="Search topics, EMI calculator, QR errors, troubleshooting..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="lc-card">
          <div className="lc-btn-row" style={{ justifyContent: "space-between" }}>
            <strong>Learning Progress</strong>
            <span style={{ fontWeight: 700, color: "var(--accent)" }}>{completionPct}%</span>
          </div>
          <div className="lc-progress-bar" role="progressbar" aria-valuenow={completionPct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${completionPct}%` }} />
          </div>
          <p className="lc-muted">{progress.completedModules.length} of {LEARNING_MODULES.length} modules completed · stored locally only.</p>
          <div className="lc-btn-row" style={{ marginTop: 8 }}>
            <button type="button" className="outline" onClick={() => openModule(progress.lastModule)}>
              Resume: {LEARNING_MODULES.find((m) => m.id === progress.lastModule)?.shortTitle || "Start"}
            </button>
            <button
              type="button"
              className="lc-pill"
              onClick={() => updateProgress({ completedModules: [], lastModule: "getting-started", quizPassed: false, practicalPassed: false, learnerName: "" })}
            >
              Reset progress
            </button>
          </div>
        </div>
      </div>

      <div className="lc-card">
        <div className="lc-btn-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h3>End-to-End Workflow (Click any step)</h3>
          <span className="lc-muted">Step {activeWfStep} of {WORKFLOW_STEPS.length}</span>
        </div>
        <div className="lc-workflow-strip">
          {WORKFLOW_STEPS.map((w) => (
            <button
              key={w.id}
              type="button"
              className={`lc-wf-step ${activeWfStep === w.id ? "active" : progress.completedModules.includes(w.targetModule) ? "done" : ""}`}
              onClick={() => {
                setActiveWfStep(w.id);
                openModule(w.targetModule);
              }}
            >
              <span className="lc-wf-num">{w.id}</span>
              <strong>{w.label}</strong>
              <span className="lc-muted" style={{ fontSize: 11 }}>{w.detail}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="lc-layout">
        <nav className="lc-module-nav" aria-label="Learning modules">
          {filteredModules.map((m) => {
            const done = progress.completedModules.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                className={`lc-mod-btn ${active === m.id ? "active" : ""}`}
                onClick={() => openModule(m.id)}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {done ? <CheckCircle2 style={{ width: 15, height: 15, color: "var(--color-success-solid)" }} /> : <Smartphone style={{ width: 14, height: 14, opacity: 0.45 }} />}
                  {m.shortTitle}
                </span>
                <span className="lc-mod-meta">{m.durationMin}m</span>
              </button>
            );
          })}
        </nav>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          {renderContent()}
          <div className="lc-card lc-btn-row" style={{ justifyContent: "space-between" }}>
            <button
              type="button"
              className="outline"
              disabled={activeIndex <= 0}
              onClick={() => openModule(LEARNING_MODULES[Math.max(0, activeIndex - 1)].id)}
            >
              <ArrowLeft /> Previous
            </button>
            <button type="button" className="primary" onClick={() => markComplete(activeMeta.id)}>
              <CheckCircle2 /> {progress.completedModules.includes(activeMeta.id) ? "Completed" : "Mark step complete"}
            </button>
            <button
              type="button"
              className="outline"
              disabled={activeIndex >= LEARNING_MODULES.length - 1}
              onClick={() => openModule(LEARNING_MODULES[Math.min(LEARNING_MODULES.length - 1, activeIndex + 1)].id)}
            >
              Next <ArrowRight />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
