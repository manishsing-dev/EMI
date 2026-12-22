import { readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";

/**
 * Uploads an APK artifact to a Telegram chat using environment variables only.
 * NEVER hardcode or commit TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID.
 *
 * Usage:
 *   $env:TELEGRAM_BOT_TOKEN = "<new-rotated-token>"
 *   $env:TELEGRAM_CHAT_ID   = "<your-numeric-chat-id>"
 *   node scripts/send-apk-telegram.mjs android-app/build/outputs/apk/debug/EMIGuard-debug.apk
 */
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
const apkArg =
  process.argv[2] ||
  "android-app/build/outputs/apk/debug/EMIGuard-debug.apk";

if (!token || !chatId) {
  console.error(
    "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID environment variables.\n" +
      "Set both in your shell (never commit them or paste tokens into chat) and re-run.",
  );
  process.exit(1);
}

const apkPath = resolve(apkArg);
const sizeBytes = statSync(apkPath).size;
const maxBotApiBytes = 50 * 1024 * 1024;
if (sizeBytes === 0 || sizeBytes > maxBotApiBytes) {
  console.error(
    `APK size (${sizeBytes} bytes) is outside Telegram Bot API limit (1..50 MB).`,
  );
  process.exit(1);
}

const form = new FormData();
form.append("chat_id", chatId);
form.append(
  "caption",
  `EMIGuard build: ${basename(apkPath)} (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB)`,
);
form.append(
  "document",
  new Blob([readFileSync(apkPath)], {
    type: "application/vnd.android.package-archive",
  }),
  basename(apkPath),
);

const response = await fetch(
  `https://api.telegram.org/bot${token}/sendDocument`,
  { method: "POST", body: form },
);

if (!response.ok) {
  console.error(`Telegram upload failed with HTTP ${response.status}.`);
  process.exit(1);
}

const payload = await response.json();
if (!payload?.ok) {
  console.error("Telegram API rejected the upload:", payload?.description || "unknown error");
  process.exit(1);
}

console.log(`Uploaded ${basename(apkPath)} to Telegram chat successfully.`);
