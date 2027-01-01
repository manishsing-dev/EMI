export const BRANDING_BUCKET = "corporate-private-media";
export type CompanyBrandingData = { logo_path: string | null; accent_color: string | null };
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function isCompanyLogoPath(company: string, path: unknown): path is string {
  return uuid.test(company) && typeof path === "string" &&
    ["png", "jpg", "webp"].some(ext => path === company + "/branding/logo." + ext);
}

/** Reject foreign, malformed, or ambiguous logo references even if the
 * provider accidentally returns them. Absence is different from denial. */
export function parseCompanyBranding(company: string, data: unknown): CompanyBrandingData {
  if (!uuid.test(company) || !Array.isArray(data) || data.length > 1)
    throw new Error("Invalid branding response");
  if (data.length === 0) return { logo_path: null, accent_color: null };
  const row = data[0];
  if (!row || typeof row !== "object" ||
      !(row.logo_path === null || isCompanyLogoPath(company, row.logo_path)) ||
      !(row.accent_color === null || (typeof row.accent_color === "string" && /^#[a-f0-9]{6}$/i.test(row.accent_color))))
    throw new Error("Invalid branding response");
  return { logo_path: row.logo_path, accent_color: row.accent_color };
}

/** Accept only the configured Storage-compatible origin and the exact logo
 * requested. Never expose signed credentials or arbitrary remote image URLs. */
export function isScopedBrandingPreview(origin: string, company: string, path: string, value: unknown): value is string {
  if (!isCompanyLogoPath(company, path) || typeof value !== "string" || !origin) return false;
  try {
    const url = new URL(value);
    return url.origin === new URL(origin).origin && !url.username && !url.password && !url.hash &&
      url.pathname === "/storage/v1/object/sign/" + BRANDING_BUCKET + "/" + path &&
      !!url.searchParams.get("token") && url.searchParams.getAll("token").length === 1;
  } catch { return false; }
}
