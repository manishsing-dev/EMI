import { createHmac } from "node:crypto";

/**
 * Generates the daily-rotating, per-device offline emergency unlock code
 * matching DevicePolicyEngine.computeEmergencyUnlockCode(...) on Android.
 * Use ONLY when a borrower must be unlocked at the shop counter while internet
 * or the backend is unreachable. Record the unlock in compliance logs once back online.
 *
 * Usage:
 *   $env:EMIGUARD_ENROLLMENT_TOKEN = "<one-time-token-saved-at-provisioning>"
 *   node scripts/emergency-unlock-code.mjs <loan-uuid> [YYYY-MM-DD-UTC]
 */
const token = process.env.EMIGUARD_ENROLLMENT_TOKEN?.trim();
const loanId = process.argv[2]?.trim();
const utcDate = process.argv[3]?.trim() || new Date().toISOString().slice(0, 10);

if (!token || !loanId) {
  console.error(
    "Set EMIGUARD_ENROLLMENT_TOKEN and pass <loan-uuid> [YYYY-MM-DD-UTC].",
  );
  process.exit(1);
}

const code = createHmac("sha256", token)
  .update(`EMERGENCY_UNLOCK:${loanId}:${utcDate}`)
  .digest("hex")
  .slice(0, 8)
  .toUpperCase();

console.log(`UTC Date: ${utcDate}`);
console.log(`Offline emergency unlock code: ${code}`);
