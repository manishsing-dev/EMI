import type { Row } from "../../../shared/types/model";

function fallbackCopyText(text: string): boolean {
  if (typeof document === "undefined") return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    textarea.remove();
  }
  return copied;
}

export function exportAgreementStatement(current: Row, today: string): void {
  const agreementId = String(current.id || "unknown").slice(0, 8);
  const isCash = current.sale_type === "cash";
  const bps = Number(current.bps ?? 0);
  const planRows = Array.isArray(current.plan) ? (current.plan as Row[]) : [];
  const entryRows = Array.isArray(current.entries)
    ? (current.entries as Row[])
    : [];

  const statement = {
    format: "EMIGuard-statement-1",
    exportedAt: new Date().toISOString(),
    asOf: today,
    agreement: agreementId,
    saleType: isCash ? "cash" : "emi",
    status: current.onHold ? "Hold" : String(current.status || ""),
    branch: current.branch ?? "",
    model: current.model ?? "",
    price: Number(current.price ?? 0),
    deposit: Number(current.deposit ?? 0),
    fee: Number(current.fee ?? 0),
    balance: Number(current.balance ?? 0),
    rate: isCash ? "0% cash" : `${bps / 100}% ${current.method ?? ""}`.trim(),
    schedule: planRows.map(({ day, amount, paid, remaining }: Row) => ({
      day,
      amount: Number(amount ?? 0),
      paid: Number(paid ?? 0),
      remaining: Number(remaining ?? 0),
    })),
    receipts: entryRows.map(({ day, amount, id, ref, payment_mode, undo }: Row) => ({
      day,
      amount: Number(amount ?? 0),
      number: String(id || "").slice(0, 8),
      reference: ref ?? undefined,
      mode: payment_mode ?? "cash",
      reversal: Boolean(undo),
    })),
  };

  const blob = new Blob([JSON.stringify(statement, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const safeDate = today.replace(/[^0-9-]/g, "");
  const link = document.createElement("a");
  link.href = url;
  link.download = `EMIGuard-${agreementId}${safeDate ? `-${safeDate}` : ""}.json`;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyAgreementShareUrl(
  loanId: string,
  saleTab: string,
  setLinkNotice: (msg: string) => void,
): Promise<void> {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set("sale", loanId);
  url.searchParams.set("tab", saleTab);
  const shareUrl = url.toString();

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkNotice("Agreement link copied.");
      return;
    } catch {
      // Fall through to execCommand fallback (e.g., unfocused document or permission denied)
    }
  }

  if (fallbackCopyText(shareUrl)) {
    setLinkNotice("Agreement link copied.");
  } else {
    setLinkNotice("Copy failed — copy the address bar URL.");
  }
}