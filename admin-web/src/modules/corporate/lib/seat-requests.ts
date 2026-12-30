const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const boundedText = (
  value: unknown,
  min: number,
  max: number,
): value is string =>
  typeof value === "string" &&
  Array.from(value).length >= min &&
  Array.from(value).length <= max;
export const SEAT_REQUEST_LIMIT = 50;
export type SeatRequest = {
  id: string;
  company_id: string;
  company_name: string;
  seats: number;
  reason: string;
  state: "pending" | "approved" | "declined";
  response: string | null;
};
export function parseSeatRequests(
  value: unknown,
  company?: string,
): SeatRequest[] {
  if (
    !Array.isArray(value) ||
    value.length > SEAT_REQUEST_LIMIT ||
    (company !== undefined && !uuid(company))
  )
    throw Error("Invalid seat request list");
  const ids = new Set<string>(),
    pendingCompanies = new Set<string>();
  return value.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      !uuid(row.id) ||
      !uuid(row.company_id) ||
      ids.has(row.id.toLowerCase()) ||
      (company && row.company_id.toLowerCase() !== company.toLowerCase()) ||
      (!company && row.state !== "pending") ||
      !["pending", "approved", "declined"].includes(row.state) ||
      !Number.isInteger(row.seats) ||
      row.seats < 1 ||
      row.seats > 100000 ||
      !boundedText(row.company_name, 1, 1000) ||
      !boundedText(row.reason, 5, 500) ||
      !(row.response === null || boundedText(row.response, 5, 500)) ||
      (row.state === "pending" &&
        (row.response !== null ||
          pendingCompanies.has(row.company_id.toLowerCase())))
    )
      throw Error("Invalid seat request row");
    ids.add(row.id.toLowerCase());
    if (row.state === "pending")
      pendingCompanies.add(row.company_id.toLowerCase());
    return {
      id: row.id,
      company_id: row.company_id,
      company_name: row.company_name,
      seats: row.seats,
      reason: row.reason,
      state: row.state,
      response: row.response,
    };
  });
}
export function parseSeatRequestForm(fields: FormData) {
  const quantity = fields.get("quantity"),
    reason = fields.get("reason");
  if (
    typeof quantity !== "string" ||
    !/^[0-9]{1,6}$/.test(quantity) ||
    Number(quantity) < 1 ||
    Number(quantity) > 100000 ||
    typeof reason !== "string" ||
    !boundedText(reason.trim(), 5, 500)
  )
    throw Error("Enter 1–100,000 seats and a reason of 5–500 characters.");
  return { seats: Number(quantity), reason: reason.trim() };
}
export function parseSeatReviewForm(fields: FormData) {
  const decision = fields.get("decision"),
    response = fields.get("response");
  if (
    typeof decision !== "string" ||
    !["monthly", "annual", "declined"].includes(decision) ||
    typeof response !== "string" ||
    !boundedText(response.trim(), 5, 500)
  )
    throw Error("Choose a decision and enter a response of 5–500 characters.");
  return { decision, response: response.trim() };
}
