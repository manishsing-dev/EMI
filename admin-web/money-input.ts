export function parseHundredths(value: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Enter an amount with at most two decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const units = Number(whole + fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(units)) {
    throw new Error("Enter a smaller amount.");
  }
  return units;
}
