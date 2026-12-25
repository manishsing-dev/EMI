import crypto from "node:crypto";

/**
 * Pure Node.js RFC 6238 TOTP helper (SHA-1, 6 digits, 30s step).
 * Zero external dependencies.
 */
export function generateTotpSecret(): string {
  return crypto.randomBytes(20).toString("hex");
}

function hotp(secretHex: string, counter: number): string {
  const key = Buffer.from(secretHex, "hex");
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotp(secretHex: string, token: string, window = 1): boolean {
  const step = Math.floor(Date.now() / 30_000);
  for (let delta = -window; delta <= window; delta++) {
    if (hotp(secretHex, step + delta) === token.trim()) return true;
  }
  return false;
}
