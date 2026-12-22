import { createHash, timingSafeEqual } from "node:crypto";

export function workerAuthorized(value:string, digest:string, legacy:string) {
  if (value.length < 32 || value.length > 512) return false;
  const hash = (input:string) => createHash("sha256").update(input).digest("hex");
  const expected = digest || (legacy.length >= 32 ? hash(legacy) : "");
  if (!/^[a-f0-9]{64}$/.test(expected)) return false;
  const encode = new TextEncoder();
  return timingSafeEqual(encode.encode(hash(value)), encode.encode(expected));
}
