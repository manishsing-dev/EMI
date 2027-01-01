#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
apk="${1:?APK path required}"
aab="${2:?AAB path required}"
package="${3:?expected package required}"
expected_signer="${4:-}"
fail() { printf '::error::%s\n' "$1" >&2; exit 1; }
[[ -s "$apk" ]] || fail "APK missing or empty."
[[ -s "$aab" ]] || fail "AAB missing or empty."
build_tools=""
while IFS= read -r candidate; do
  if [[ -x "$candidate/apksigner" && -x "$candidate/aapt2" ]]; then
    build_tools="$candidate"
    break
  fi
done < <(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -Vr)
[[ -n "$build_tools" ]] || fail "No SDK build-tools version has apksigner and aapt2."
# Capture complete producer output before filtering; early exits can SIGPIPE.
certs="$("$build_tools/apksigner" verify --print-certs "$apk")" || fail "APK signature verification failed."
signer="$(awk -F': ' '/Signer #1 certificate SHA-256 digest:/{ if (!seen++) print $2 }' <<<"$certs")"
[[ "$signer" =~ ^[0-9A-Fa-f]{64}$ ]] || fail "APK signing certificate fingerprint missing or invalid."
if [[ -n "$expected_signer" && "${signer,,}" != "${expected_signer,,}" ]]; then
  fail "APK signer differs from the configured release certificate."
fi
badging="$("$build_tools/aapt2" dump badging "$apk")" || fail "APK package metadata unreadable."
grep -Fq "package: name='$package'" <<<"$badging" || fail "APK package differs from expected application ID."
if grep -Fq "application-debuggable" <<<"$badging"; then
  fail "Release APK unexpectedly debuggable."
fi
verification="$(jarsigner -verify "$aab")" || fail "AAB signature verification command failed."
grep -Fq "jar verified." <<<"$verification" || fail "AAB is not reported as signed and verified."
printf 'Package: %s\nSigner SHA256: %s\nNon-debuggable: yes\n' "$package" "$signer"
sha256sum "$apk" "$aab"
