import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : "";
}

const dryRun = process.argv.includes("--dry-run");
const apkPath = arg("apk");
const downloadUrl = arg("url") || process.env.EMIGUARD_APK_DOWNLOAD_URL || "";
const shopId = arg("shop") || process.env.EMIGUARD_SHOP_ID || "";
const supabaseUrl = (arg("supabase-url") || process.env.SUPABASE_URL || process.env.EMIGUARD_BACKEND_URL || "").replace(/\/$/, "");
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!apkPath) {
  console.error("Usage: node scripts/update-apk-metadata.mjs --apk <path> --url <https-url> [--shop <uuid>] [--supabase-url <https-origin>] [--dry-run]");
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(downloadUrl);
} catch {
  console.error("Invalid --url: must be a valid HTTPS URL.");
  process.exit(1);
}
if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
  console.error("APK download URL must use HTTPS without embedded credentials.");
  process.exit(1);
}

const digest = createHash("sha256").update(readFileSync(apkPath)).digest();
const sha256Base64Url = digest.toString("base64url");
const sha256Hex = digest.toString("hex");

if (!/^[A-Za-z0-9_-]{43}$/.test(sha256Base64Url)) {
  console.error("Computed SHA-256 Base64URL checksum is not 43 characters.");
  process.exit(1);
}

const payload = {
  apk_download_url: parsedUrl.toString(),
  apk_sha256: sha256Base64Url,
  ...(supabaseUrl ? { api_base_url: supabaseUrl } : {}),
};

if (dryRun) {
  console.log(JSON.stringify({ dryRun: true, shopId: shopId || null, sha256Hex, ...payload }, null, 2));
  process.exit(0);
}

if (!shopId || !supabaseUrl || !serviceRoleKey) {
  console.error("Missing required env/args: --shop / EMIGUARD_SHOP_ID, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

let endpoint;
try {
  endpoint = new URL(supabaseUrl);
} catch {
  console.error("Invalid Supabase URL.");
  process.exit(1);
}
if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.pathname !== "/") {
  console.error("Supabase URL must be an HTTPS project origin.");
  process.exit(1);
}

const res = await fetch(`${endpoint.origin}/rest/v1/shops?id=eq.${encodeURIComponent(shopId)}`, {
  method: "PATCH",
  headers: {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    "content-type": "application/json",
    prefer: "return=representation",
  },
  body: JSON.stringify(payload),
  signal: AbortSignal.timeout(10000),
});

if (!res.ok) {
  const errText = await res.text().catch(() => "");
  console.error(`Failed to update public.shops (${res.status}): ${errText}`);
  process.exit(1);
}

const updated = await res.json();
if (!Array.isArray(updated) || updated.length !== 1) {
  console.error(`Expected 1 updated shop row for ${shopId}, got ${Array.isArray(updated) ? updated.length : 0}.`);
  process.exit(1);
}

console.log(JSON.stringify({
  updated: true,
  shopId,
  apk_download_url: updated[0].apk_download_url,
  apk_sha256: updated[0].apk_sha256,
  api_base_url: updated[0].api_base_url,
  sha256Hex,
}, null, 2));
