export const COMPLIANCE_PAGE_SIZE = 50;

export type ComplianceRow = {
  asset_tag: string;
  device_name: string;
  enrollment: string;
  policy_version: number | null;
  provider_status: string;
  observed_at: string | null;
  notice_version: number | null;
  acknowledgement: string;
};

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const isVersion = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isSafeInteger(value) && value > 0);

/** Validate the existing RPC contract before any display or export.
 * A malformed response is unavailable, never an empty/compliant report.
 * Only explicitly named fields may enter the report. */
export function parseCompliancePage(value: unknown): ComplianceRow[] {
  if (!Array.isArray(value) || value.length > COMPLIANCE_PAGE_SIZE + 1)
    throw new Error("Invalid compliance page");
  const seen = new Set<string>();
  return value.map((row) => {
    if (!row || typeof row !== "object" || !isText(row.asset_tag) ||
        !isText(row.device_name) || !isText(row.enrollment) ||
        !isVersion(row.policy_version) || !isText(row.provider_status) ||
        !(row.observed_at === null ||
          (isText(row.observed_at) && Number.isFinite(Date.parse(row.observed_at)))) ||
        !isVersion(row.notice_version) || !isText(row.acknowledgement) ||
        seen.has(row.asset_tag)) throw new Error("Invalid compliance row");
    seen.add(row.asset_tag);
    return {
      asset_tag: row.asset_tag, device_name: row.device_name,
      enrollment: row.enrollment, policy_version: row.policy_version,
      provider_status: row.provider_status, observed_at: row.observed_at,
      notice_version: row.notice_version, acknowledgement: row.acknowledgement,
    };
  });
}

export function complianceCsv(rows: ComplianceRow[]): unknown[][] {
  return [
    ["Tag", "Device", "Enrollment", "Policy", "Provider outcome", "Observed UTC", "Notice", "Acknowledgement"],
    ...rows.slice(0, COMPLIANCE_PAGE_SIZE).map(r => [
      r.asset_tag, r.device_name, r.enrollment, r.policy_version,
      r.provider_status, r.observed_at, r.notice_version, r.acknowledgement,
    ]),
  ];
}
