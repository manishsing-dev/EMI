import { Printer } from "lucide-react";
import type { Row } from "../../shared/types/model";

export function formField(
  label: string,
  name: string,
  value = "",
  type = "text",
  props: Row = {},
) {
  return (
    <label>
      {label}
      <input required name={name} type={type} defaultValue={value} {...props} />
    </label>
  );
}

export function formCash(
  label: string,
  name: string,
  value: string,
  min = 0,
  max = 10000000,
) {
  return formField(label + " (₹)", name, value, "number", { min, max, step: 0.01 });
}

export function formConfirm(s: string) {
  return (
    <label className="check">
      <input type="checkbox" required />
      {s}
    </label>
  );
}

export function submitButton(s: string, busy: boolean) {
  return (
    <button disabled={busy} className="primary">
      {busy ? "Saving…" : s}
    </button>
  );
}

export function PrintButton() {
  return (
    <button type="button" className="outline" onClick={() => window.print()}>
      <Printer />
      Print / Save PDF
    </button>
  );
}
