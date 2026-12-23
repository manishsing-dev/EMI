import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const variant = process.argv[2] ?? "debug";
const tasks = {
  debug: ["testDebugUnitTest", "lintDebug", "assembleDebug"],
  staging: ["assembleStaging"],
  release: ["assembleRelease", "bundleRelease"],
};
if (!Object.hasOwn(tasks, variant)) throw new Error("Use debug, staging, or release.");

const repo = fileURLToPath(new URL("../", import.meta.url));
const output = join(repo, "dist-android", "admin", variant);
mkdirSync(output, { recursive: true });
const suffixes = variant === "release" ? ["apk", "aab"] : ["apk"];
const names = suffixes.map((extension) => "EMIGuard-Admin-" + variant + "." + extension);
for (const filename of [...names, "SHA256SUMS", "build-report.json"]) {
  rmSync(join(output, filename), { force: true });
}

const wrapperArgs = ["-p", "android-admin", ...tasks[variant], "--console=plain"];
const windows = process.platform === "win32";
const build = windows
  ? spawnSync("cmd.exe", ["/d", "/c", "android-app\\gradlew.bat", ...wrapperArgs], { cwd: repo, stdio: "inherit" })
  : spawnSync("bash", ["android-app/gradlew", ...wrapperArgs], { cwd: repo, stdio: "inherit" });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const buildOutput = join(repo, "android-admin", "build", "outputs");
const apkDir = join(buildOutput, "apk", variant);
const metadata = JSON.parse(readFileSync(join(apkDir, "output-metadata.json"), "utf8"));
if (metadata.elements.length !== 1 || metadata.variantName !== variant) {
  throw new Error("Unexpected APK variant or output count.");
}
const sources = [join(apkDir, metadata.elements[0].outputFile)];
if (variant === "release") sources.push(join(buildOutput, "bundle", "release", "EMIGuardAdmin-release.aab"));
const hashes = sources.map((source) => createHash("sha256").update(readFileSync(source)).digest("hex"));
for (const [index, filename] of names.entries()) copyFileSync(sources[index], join(output, filename));
writeFileSync(join(output, "SHA256SUMS"), names.map((name, index) => hashes[index] + "  " + name).join("\n") + "\n");
writeFileSync(join(output, "build-report.json"), JSON.stringify({
  variant, applicationId: metadata.applicationId, version: metadata.elements[0].versionName,
  tasks: tasks[variant], artifacts: names, builtAt: new Date().toISOString(),
}, null, 2) + "\n");

