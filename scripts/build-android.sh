#!/usr/bin/env bash
set -euo pipefail

# Reproducible EMIGuard Android Build Script (Linux / macOS)
# Usage:
#   ./scripts/build-android.sh debug
#   ./scripts/build-android.sh release
#
# Signing credentials MUST be supplied via environment variables for release builds:
#   EMIGUARD_KEYSTORE, EMIGUARD_STORE_PASSWORD, EMIGUARD_KEY_ALIAS, EMIGUARD_KEY_PASSWORD
#   EMIGUARD_BACKEND_URL, EMIGUARD_PRODUCTION_ORIGIN, EMIGUARD_PUBLISHABLE_KEY

MODE="${1:-debug}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/android-app"
OUT_DIR="$ROOT_DIR/dist-android"

if ! command -v java >/dev/null 2>&1; then
  echo "Error: JDK 17+ is required but 'java' was not found in PATH." >&2
  exit 1
fi

if [[ ! -x "$APP_DIR/gradlew" ]]; then
  chmod +x "$APP_DIR/gradlew"
fi

mkdir -p "$OUT_DIR"

echo "Running secret pattern scan..."
if grep -rnE "sb_secret_|service_role.*eyJ|[0-9]{8,12}:AA[A-Za-z0-9_-]{30,}" \
  "$APP_DIR/src" "$ROOT_DIR/admin-web" "$ROOT_DIR/customer-web"; then
  echo "Error: Potential secret detected. Aborting build." >&2
  exit 1
fi

pushd "$APP_DIR" >/dev/null

if [[ "$MODE" == "debug" ]]; then
  export EMIGUARD_ENABLE_REAL_RESTRICTIONS="${EMIGUARD_ENABLE_REAL_RESTRICTIONS:-false}"
  ./gradlew --no-daemon testDebugUnitTest assembleDebug lintDebug --stacktrace
  outputs=(build/outputs/apk/debug/*.apk)
  [[ ${#outputs[@]} == 1 && -f "${outputs[0]}" ]] || { echo "Expected one debug APK"; exit 1; }
  ARTIFACT="${outputs[0]}"
  cp "$ARTIFACT" "$OUT_DIR/EMIGuard-debug.apk"
  artifacts=("$OUT_DIR/EMIGuard-debug.apk")
  echo "Built: $OUT_DIR/EMIGuard-debug.apk"
elif [[ "$MODE" == "release" ]]; then
  for var in EMIGUARD_KEYSTORE EMIGUARD_STORE_PASSWORD EMIGUARD_KEY_ALIAS EMIGUARD_KEY_PASSWORD EMIGUARD_BACKEND_URL EMIGUARD_PRODUCTION_ORIGIN EMIGUARD_PUBLISHABLE_KEY; do
    if [[ -z "${!var:-}" ]]; then
      echo "Error: Required release environment variable '$var' is not set." >&2
      exit 1
    fi
  done
  ./gradlew --no-daemon testReleaseUnitTest assembleRelease bundleRelease lintRelease --stacktrace
  apks=(build/outputs/apk/release/*.apk)
  bundles=(build/outputs/bundle/release/*.aab)
  [[ ${#apks[@]} == 1 && ${#bundles[@]} == 1 && -f "${apks[0]}" && -f "${bundles[0]}" ]] || { echo "Expected one release APK and one bundle"; exit 1; }
  APK="${apks[0]}"
  AAB="${bundles[0]}"
  cp "$APK" "$OUT_DIR/EMIGuard-release.apk"
  cp "$AAB" "$OUT_DIR/EMIGuard-release.aab"
  artifacts=("$OUT_DIR/EMIGuard-release.apk" "$OUT_DIR/EMIGuard-release.aab")
  echo "Built: $OUT_DIR/EMIGuard-release.apk and $OUT_DIR/EMIGuard-release.aab"
else
  echo "Usage: $0 [debug|release]" >&2
  exit 1
fi

popd >/dev/null

for f in "${artifacts[@]}"; do
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$f" > "$f.sha256"
  else
    shasum -a 256 "$f" > "$f.sha256"
  fi
  echo "Checksum written: $f.sha256"
  if [[ "$f" == *.apk ]]; then
    echo -n "Android QR provisioning SHA-256 (Base64URL): "
    node "$ROOT_DIR/scripts/compute-apk-checksum.mjs" "$f"
  fi
done
