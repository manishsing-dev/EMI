export const PLATFORM_METRICS = [
  ["registered_companies", "Registered companies"],
  ["active_companies", "Active companies"],
  ["suspended_companies", "Suspended companies"],
  ["pending_applications", "Pending applications"],
  ["allocated_seats", "Allocated seats"],
  ["enrolled_devices", "Enrolled devices"],
  ["reserved_seats", "Reserved seats"],
  ["upcoming_expirations", "Expiring allocations"],
] as const;
export const PLATFORM_COMPANY_PAGE_SIZE = 50;
export type PlatformMetrics = Record<
  (typeof PLATFORM_METRICS)[number][0],
  number
>;
export type PlatformCompany = {
  company_id: string;
  name: string;
  state: "active" | "suspended" | "pending";
};

const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export function parsePlatformMetrics(value: unknown): PlatformMetrics {
  if (!record(value)) throw Error("Invalid platform metrics");
  const result = {} as PlatformMetrics;
  for (const [key] of PLATFORM_METRICS) {
    const n = value[key];
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0)
      throw Error("Invalid platform metric");
    result[key] = n;
  }
  if (
    result.active_companies >
    result.registered_companies - result.suspended_companies
  )
    throw Error("Inconsistent company counts");
  return result;
}

export function parsePlatformCompanies(
  value: unknown,
  after: string | null,
): PlatformCompany[] {
  if (
    !Array.isArray(value) ||
    value.length > PLATFORM_COMPANY_PAGE_SIZE ||
    (after !== null && !uuid(after))
  )
    throw Error("Invalid platform directory");
  let previous = after?.toLowerCase() ?? "";
  return value.map((row) => {
    if (
      !record(row) ||
      !uuid(row.company_id) ||
      row.company_id.toLowerCase() <= previous ||
      typeof row.name !== "string" ||
      !row.name.trim() ||
      row.name.length > 5000 ||
      (row.state !== "active" &&
        row.state !== "suspended" &&
        row.state !== "pending")
    )
      throw Error("Invalid platform company");
    previous = row.company_id.toLowerCase();
    return { company_id: row.company_id, name: row.name, state: row.state };
  });
}
