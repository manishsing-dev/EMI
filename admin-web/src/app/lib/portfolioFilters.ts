import { HandCoins, Clock3, TriangleAlert, IndianRupee } from "lucide-react";
import { sum, type Row } from "../../shared/types/model";

export const EMI_FILTER_PILLS = [
  ["", "All"],
  ["On track", "Coming up"],
  ["Due in 7 days", "Due in 7 days"],
  ["Due today", "Due today"],
  ["Overdue", "Date passed"],
  ["Completed", "Completed"],
  ["Review hold", "Hold"],
] as const;

export function matchText(search: string, ...values: string[]): boolean {
  return values.join(" ").toLowerCase().includes(search.trim().toLowerCase());
}

export function getWeekOut(today: string): string {
  return new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
}

export function matchesEmiFilter(l: Row, f: string, today: string, weekOut: string): boolean {
  return (
    !f ||
    (f === "Due today"
      ? l.due > 0
      : f === "Due in 7 days"
        ? Boolean(l.next && l.next.day > today && l.next.day <= weekOut)
        : f === "Active"
          ? Boolean(l.balance)
          : f === "Review hold"
            ? Boolean(l.onHold)
            : l.status === f)
  );
}

export function buildDashboardMetrics(list: Row[], recent: Row[]) {
  return [
    [
      "Collected this month",
      sum(recent),
      HandCoins,
      "green",
      recent.filter((e) => !e.undo).length + " receipts",
      4,
      "",
    ],
    [
      "Due today",
      sum(list, "due"),
      Clock3,
      "orange",
      list.filter((l) => l.due).length + " installments",
      4,
      "Due today",
    ],
    [
      "Overdue",
      sum(list, "late"),
      TriangleAlert,
      "red",
      list.filter((l) => l.late).length + " agreements",
      4,
      "Overdue",
    ],
    [
      "Outstanding",
      sum(list, "balance"),
      IndianRupee,
      "blue",
      list.filter((l) => l.balance).length + " active agreements",
      3,
      "Active",
    ],
  ] as const;
}
