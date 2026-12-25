import crypto from "node:crypto";

export function generateEd25519KeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function signRestoreCode(
  privateKeyPem: string,
  payload: { deviceId: string; companyId: string; expiresAtIso: string },
): string {
  const message = `${payload.companyId}|${payload.deviceId}|${payload.expiresAtIso}`;
  const sig = crypto.sign(null, Buffer.from(message, "utf8"), privateKeyPem);
  return `${Buffer.from(message, "utf8").toString("base64url")}.${sig.toString("base64url")}`;
}

export function verifyRestoreCode(publicKeyPem: string, code: string): { valid: boolean; expired?: boolean } {
  const parts = code.split(".");
  if (parts.length !== 2) return { valid: false };
  const [msgB64, sigB64] = parts;
  const msg = Buffer.from(msgB64, "base64url");
  const sig = Buffer.from(sigB64, "base64url");
  const ok = crypto.verify(null, msg, publicKeyPem, sig);
  if (!ok) return { valid: false };
  const expiresAtIso = msg.toString("utf8").split("|")[2] ?? "";
  const exp = Date.parse(expiresAtIso);
  if (!Number.isFinite(exp) || exp < Date.now()) return { valid: false, expired: true };
  return { valid: true };
}
