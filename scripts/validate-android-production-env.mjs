// Checks only presence and safe public configuration; never print credentials.
const kind = process.argv[2];
if (!["customer", "admin"].includes(kind)) throw new Error("Use customer or admin.");
const env = process.env;
const prefix = kind === "admin" ? "EMIGUARD_ADMIN_" : "EMIGUARD_";
const urlName = kind === "admin" ? "EMIGUARD_ADMIN_PRODUCTION_URL" : "EMIGUARD_BACKEND_URL";
const keyName = kind === "admin" ? "EMIGUARD_ADMIN_PRODUCTION_KEY" : "EMIGUARD_PUBLISHABLE_KEY";
const required = ["EMIGUARD_PRODUCTION_ORIGIN", urlName, keyName, prefix + "KEYSTORE_BASE64_INPUT",
    prefix + "STORE_PASSWORD", prefix + "KEY_ALIAS", prefix + "KEY_PASSWORD"];
if (kind === "customer") required.push(...["APP_ID","API_KEY","PROJECT_ID","SENDER_ID"].map(k => "EMIGUARD_FIREBASE_" + k));
const missing = required.filter(k => !env[k]?.trim());
if (missing.length) {
    console.error("Missing protected release configuration: " + missing.join(", "));
    process.exit(1);
}
function origin(value) {
    if (!/^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?\/?$/.test(value)) throw new Error("Release requires an explicit HTTPS origin.");
    return new URL(value).origin;
}
const approved = origin(env.EMIGUARD_PRODUCTION_ORIGIN);
const target = origin(env[urlName]);
if (approved !== target || /ci-fixture|placeholder|zemqoiraiiuchmfukirf/i.test(target) ||
    (env.EMIGUARD_STAGING_BACKEND_URL && target === origin(env.EMIGUARD_STAGING_BACKEND_URL))) {
    throw new Error("Release requires the distinct, approved production origin; staging and fixtures are prohibited.");
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env[keyName]) || env[keyName] === "sb_publishable_ci_fixture_key") {
    throw new Error("Only the production publishable client key is accepted.");
}
if (kind === "customer" && (/staging/i.test(env.EMIGUARD_FIREBASE_PROJECT_ID) ||
    (env.EMIGUARD_STAGING_FIREBASE_PROJECT_ID && env.EMIGUARD_FIREBASE_PROJECT_ID === env.EMIGUARD_STAGING_FIREBASE_PROJECT_ID))) {
    throw new Error("Production Firebase must be distinct from staging.");
}
console.log("Protected release inputs present; approved production origin selected.");
