export type Row = Record<string, any>;
export type Raw = {
  customers: Row[];
  devices: Row[];
  loans: Row[];
  plan: Row[];
  payments: Row[];
  cases: Row[];
  today: string;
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
export type Workspace = {
  shop: string;
  name: string;
  user: string;
  role: "owner" | "cashier" | "clerk";
  branches: string[];
  snapshot: () => Promise<ReturnType<typeof derive>>;
  execute: (op: Operation, params: any[]) => Promise<Row[]>;
  signOut?: () => void;
  changeShop?: () => void;
  lookupEnrollment?: (reference: string) => Promise<{ customer: string; device: string } | null>;
  unlinkCustomer?: (customer: string) => Promise<void>;
  linkCustomer?: (
    customer: string,
    email: string,
  ) => Promise<void>;
  documents?: {
    list: (customer: string) => Promise<string[]>;
    upload: (customer: string, file: File) => Promise<void>;
    download: (customer: string, name: string) => Promise<Blob>;
    financial: (kind: string, id: string) => Promise<Row | null>;
  };
  staff?: {
    list: () => Promise<Row[]>;
    set: (id: string, role: string) => Promise<void>;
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
}: Raw) {
  for (const l of loans) {
    l.entries = payments.filter((x) => x.loan === l.id);
    l.cases = cases.filter((x) => x.loan === l.id);
    l.onHold = l.cases.some((item: Row) => item.resolution === null);
    l.paid = sum(l.entries);
    let left = l.paid;
    l.plan = plan
      .filter((x) => x.loan === l.id)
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
  return { customers, devices, loans, payments, cases, today };
}
export function sum(rows: Row[], key = "amount") {
  return rows.reduce((a, x) => a + Number(x[key]), 0);
}
