/**
 * Cloudflare R2 (S3-compatible) storage configuration for employee photos,
 * signatures, and company logos. Zero secrets in code — read from env only.
 */
export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
}

export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY ?? "";
  const bucket = process.env.R2_BUCKET ?? "safety-guard-media";
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL ?? "";
  if (!accountId || !accessKeyId || !secretAccessKey) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, publicBaseUrl };
}

export function buildMediaKey(companyId: string, folder: "employees" | "branding" | "signatures", filename: string): string {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${companyId}/${folder}/${Date.now()}-${safeName}`;
}
