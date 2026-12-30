export const SUPPORT_CASE_LIMIT = 50;
export const SUPPORT_MESSAGE_LIMIT = 100;

export type SupportCase = {
  company_id: string;
  id: string;
  subject: string;
  state: "open" | "resolved";
  updated_at: string;
};

export type SupportMessage = {
  author_scope: "company" | "platform";
  body: string;
  sent_at: string;
};

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && Array.from(value).length <= max;
const isDate = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 50 && Number.isFinite(Date.parse(value));

export const supportCaseKey = (row: SupportCase) => row.company_id + ":" + row.id;

/** The RPC's company predicate is authoritative; reject accidental foreign or
 * malformed rows before they enter the UI. The platform inbox remains scoped
 * to its existing server-authorized platform reviewer role. */
export function parseSupportCases(value: unknown, company: string | undefined, platform: boolean): SupportCase[] {
  if (!Array.isArray(value) || value.length > SUPPORT_CASE_LIMIT || (!platform && !isUuid(company)))
    throw new Error("Invalid support case list");
  const seen = new Set<string>();
  return value.map(row => {
    if (!row || typeof row !== "object" || !isUuid(row.company_id) || !isUuid(row.id) ||
        (!platform && row.company_id.toLowerCase() !== company!.toLowerCase()) ||
        !isText(row.subject, 140) || !isDate(row.updated_at) ||
        (row.state !== "open" && row.state !== "resolved"))
      throw new Error("Invalid support case");
    const projected: SupportCase = { company_id: row.company_id, id: row.id,
      subject: row.subject, state: row.state, updated_at: row.updated_at };
    const key = supportCaseKey(projected);
    if (seen.has(key)) throw new Error("Duplicate support case");
    seen.add(key);
    return projected;
  });
}

export function parseSupportMessages(value: unknown): SupportMessage[] {
  if (!Array.isArray(value) || value.length > SUPPORT_MESSAGE_LIMIT)
    throw new Error("Invalid support conversation");
  return value.map(row => {
    if (!row || typeof row !== "object" ||
        (row.author_scope !== "platform" && row.author_scope !== "company") ||
        !isText(row.body, 4000) || !isDate(row.sent_at)) throw new Error("Invalid support message");
    return { author_scope: row.author_scope, body: row.body, sent_at: row.sent_at };
  });
}
