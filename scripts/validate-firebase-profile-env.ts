import { resolve } from "node:path";

type Profile = "production" | "staging";
type Env = Record<string, string | undefined>;

function required(env: Env, name: string, format: RegExp): string {
  const value = env[name];
  // Configuration values are intentionally never included in error messages.
  if (!value || value !== value.trim() || !format.test(value)) throw Error(`Missing or invalid Firebase configuration: ${name}.`);
  return value;
}

/** Offline build gate. The selected runtime tuple must have explicit, distinct profile markers. */
export function assertFirebaseProfileEnv(env: Env, profile: Profile) {
  if (profile !== "production" && profile !== "staging") throw Error("Use production or staging Firebase configuration.");
  const projectFormat = /^[a-z][a-z0-9-]*[a-z0-9]$/;
  const senderFormat = /^[1-9][0-9]*$/;
  const project = required(env, "EMIGUARD_FIREBASE_PROJECT_ID", projectFormat);
  const sender = required(env, "EMIGUARD_FIREBASE_SENDER_ID", senderFormat);
  const app = required(env, "EMIGUARD_FIREBASE_APP_ID", /^1:[1-9][0-9]*:android:[A-Za-z0-9_-]+$/);
  required(env, "EMIGUARD_FIREBASE_API_KEY", /^[A-Za-z0-9_-]+$/);
  const production = required(env, "EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID", projectFormat);
  const staging = required(env, "EMIGUARD_STAGING_FIREBASE_PROJECT_ID", projectFormat);
  const productionSender = required(env, "EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID", senderFormat);
  const stagingSender = required(env, "EMIGUARD_STAGING_FIREBASE_SENDER_ID", senderFormat);
  if (production === staging || productionSender === stagingSender || /staging/i.test(production)) {
    throw Error("Production and staging Firebase project and sender IDs must be distinct; staging cannot be labeled production.");
  }
  if (project !== (profile === "production" ? production : staging) ||
      sender !== (profile === "production" ? productionSender : stagingSender)) {
    throw Error(`Selected Android Firebase project and sender IDs must match the explicit ${profile} markers.`);
  }
  if (!app.startsWith(`1:${sender}:android:`)) {
    throw Error("Firebase Android app ID must contain the selected sender ID.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const profile = process.argv[2];
  if (process.argv.length !== 3 || (profile !== "production" && profile !== "staging")) {
    throw Error("Use validate-firebase-profile-env.ts production or staging.");
  }
  assertFirebaseProfileEnv(process.env, profile);
  console.log("Firebase profile configuration is explicit and distinct (offline check).");
}
