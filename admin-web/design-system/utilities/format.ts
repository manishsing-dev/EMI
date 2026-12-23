export function formatCurrency(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}₹${(abs / 100).toLocaleString("en-IN", {
    minimumFractionDigits: abs % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(day: string, includeYear = false): string {
  if (!day) return "—";
  const parsed = day.includes("T") ? new Date(day) : new Date(`${day}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return day;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: includeYear ? "numeric" : undefined,
  });
}

export function formatDateTimeIST(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export function maskIdentifier(value: string): string {
  return value ? `•••• ${value.slice(-4)}` : "—";
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === "string" && /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
