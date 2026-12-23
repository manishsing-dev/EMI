import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const target = process.argv[2];
if (!target) {
  console.error(
    "Usage: node scripts/compute-apk-checksum.mjs <path-to-signed-apk>",
  );
  process.exit(1);
}

const fullPath = resolve(target);
const bytes = readFileSync(fullPath);
const base64Url = createHash("sha256")
  .update(bytes)
  .digest("base64")
  .replaceAll("+", "-")
  .replaceAll("/", "_")
  .replace(/=+$/, "");

writeFileSync(fullPath + ".sha256-base64url", base64Url);
console.log("APK file:", fullPath);
console.log("PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM (file SHA-256):", base64Url);
console.log(
  "\nNote: For Android Enterprise QR provisioning with signing-certificate pinning,",
  "\nyou can also compute PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM via:",
  "\n  apksigner verify --print-certs <signed.apk>",
  "\nthen SHA-256 + URL-safe Base64 encode the signer certificate DER bytes.",
);
