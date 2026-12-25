import type { Row } from "../../../shared/types/model";

export function exportAgreementStatement(current: Row, today: string) {
  const statement = {
    format: "EMIGuard-demo-1",
    asOf: today,
    model: current.model,
    agreement: current.id.slice(0, 8),
    price: current.price,
    deposit: current.deposit,
    fee: current.fee,
    rate: current.bps / 100 + "% " + current.method,
    schedule: current.plan.map(({ day, amount, paid }: Row) => ({ day, amount, paid })),
    receipts: current.entries.map(({ day, amount, id }: Row) => ({
      day,
      amount,
      number: id.slice(0, 8),
    })),
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(statement)], { type: "application/json" }),
  );
  link.download = "EMIGuard-" + statement.agreement + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function copyAgreementShareUrl(
  loanId: string,
  saleTab: string,
  setLinkNotice: (msg: string) => void,
) {
  const shareUrl = `${location.origin}${location.pathname}?sale=${loanId}&tab=${saleTab}`;
  void navigator.clipboard
    ?.writeText(shareUrl)
    .then(() => setLinkNotice("Agreement link copied."))
    .catch(() => setLinkNotice("Copy failed — copy the address bar URL."));
}
