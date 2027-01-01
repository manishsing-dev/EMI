export const SETUP_STEP_IDS = ["profile", "organization", "people", "assets", "disclosure"] as const;
export type SetupStep = typeof SETUP_STEP_IDS[number];
export type SetupProgress = Record<SetupStep, boolean> & {
  step: SetupStep | "review";
  completed_at: string | null;
  membership_manage: boolean;
};
export const NOTICE_LABELS = {
  licenses_expiring: "License allocations expiring in 30 days",
  credential_attention: "Device credentials expired or due in 7 days",
  reservations: "Active enrollment reservations",
  support_open: "Open support cases",
} as const;
export type CompanyNotice = { kind: keyof typeof NOTICE_LABELS; item_count: number; earliest: string };
export const COMPANY_ROLES = [
  ["company_admin", "Company administrator"], ["it_admin", "IT administrator"],
  ["hr_manager", "HR manager"], ["asset_manager", "Asset manager"], ["auditor", "Auditor"], ["viewer", "Viewer"],
] as const;
export type CompanyMember = { actor_id: string; email: string; role: string; revoked: boolean };
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const date = (x: unknown): x is string => typeof x === "string" && x.length <= 50 && Number.isFinite(Date.parse(x));
function record(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("Invalid company setup response");
  return x as Record<string, unknown>;
}
export function parseSetupProgress(x: unknown): SetupProgress {
  const r=record(x);
  if (![...SETUP_STEP_IDS,"review"].includes(r.step as SetupProgress["step"]) ||
      !(r.completed_at===null || date(r.completed_at)) || typeof r.membership_manage!=="boolean" ||
      !SETUP_STEP_IDS.every(k=>typeof r[k]==="boolean")) throw new Error("Invalid setup progress");
  return { step:r.step as SetupProgress["step"], completed_at:r.completed_at, membership_manage:r.membership_manage,
    profile:r.profile as boolean, organization:r.organization as boolean, people:r.people as boolean,
    assets:r.assets as boolean, disclosure:r.disclosure as boolean };
}
export function parseCompanyNotices(x: unknown): CompanyNotice[] {
  if (!Array.isArray(x) || x.length>Object.keys(NOTICE_LABELS).length) throw new Error("Invalid company notices");
  const seen=new Set<string>();
  return x.map(row=>{
    const r=record(row),kind=r.kind as keyof typeof NOTICE_LABELS;
    const count=typeof r.item_count==="string"&&/^\d+$/.test(r.item_count)?Number(r.item_count):r.item_count;
    if (!Object.hasOwn(NOTICE_LABELS,kind)||seen.has(kind)||typeof count!=="number"||!Number.isSafeInteger(count)||count<=0||!date(r.earliest))throw new Error("Invalid company notice");
    seen.add(kind);return {kind,item_count:count,earliest:r.earliest};
  });
}
export function parseCompanyMembers(x: unknown): CompanyMember[] {
  if (!Array.isArray(x)||x.length>100)throw new Error("Invalid member directory");
  const seen=new Set<string>();
  return x.map(row=>{
    const r=record(row);
    if(typeof r.actor_id!=="string"||!uuid.test(r.actor_id)||seen.has(r.actor_id)||
       !(r.email===null||(typeof r.email==="string"&&r.email.length<=254))||
       typeof r.revoked!=="boolean"||
       !(r.role==="company_owner"||COMPANY_ROLES.some(([k])=>k===r.role)))throw new Error("Invalid company member");
    seen.add(r.actor_id);return {actor_id:r.actor_id,email:r.email||"No email · "+r.actor_id.slice(-8),role:r.role as string,revoked:r.revoked};
  });
}

export function parseInventoryExport(x: unknown): unknown[][] {
  if(!Array.isArray(x)||x.length>1000)throw new Error("Invalid inventory export");
  const seen=new Set<string>();
  return x.map(row=>{
    const r=record(row);
    if(typeof r.asset_tag!=="string"||!r.asset_tag||seen.has(r.asset_tag)||
       typeof r.device_name!=="string"||!(r.branch_name===null||typeof r.branch_name==="string")||
       typeof r.assigned!=="boolean"||!["enrolled","reserved","inventory"].includes(String(r.enrollment_state)))
      throw new Error("Invalid inventory row");
    seen.add(r.asset_tag);
    return [r.asset_tag,r.device_name,r.branch_name,r.assigned,r.enrollment_state];
  });
}
