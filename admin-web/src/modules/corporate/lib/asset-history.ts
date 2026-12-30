export const ASSIGNMENT_HISTORY_LIMIT = 50;
export type AssignmentHistoryEntry = {
  employee_code: string;
  assigned_at: string;
  returned_at: string | null;
};
const date = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 50 && Number.isFinite(Date.parse(value));
export function parseAssignmentHistory(value: unknown): AssignmentHistoryEntry[] {
  if (!Array.isArray(value) || value.length > ASSIGNMENT_HISTORY_LIMIT) throw Error("Invalid assignment history");
  let previous = Infinity;
  return value.map(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        typeof row.employee_code !== "string" || row.employee_code.trim().length === 0 ||
        Array.from(row.employee_code.trim()).length > 40 || row.employee_code.length > 160 ||
        !date(row.assigned_at) || !(row.returned_at === null || date(row.returned_at))) throw Error("Invalid assignment history row");
    const assigned = Date.parse(row.assigned_at);
    if (assigned > previous || (row.returned_at !== null && Date.parse(row.returned_at) < assigned)) throw Error("Invalid assignment chronology");
    previous = assigned;
    return {employee_code: row.employee_code, assigned_at: row.assigned_at, returned_at: row.returned_at};
  });
}
