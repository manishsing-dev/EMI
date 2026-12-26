#!/usr/bin/env bash
set -euo pipefail
apk="${1:?APK path required}"
aab="${2:?AAB path required}"
package="${3:?expected package required}"
expected_signer="${4:-}"
build_tools="$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
test -x "$build_tools/apksigner" && test -x "$build_tools/aapt2"
signer="$("$build_tools/apksigner" verify --print-certs "$apk" | awk -F': ' '/Signer #1 certificate SHA-256 digest:/{print $2; exit}')"
test -n "$signer"
if [[ -n "$expected_signer" && "${signer,,}" != "${expected_signer,,}" ]]; then
  echo "::error::APK signer differs from the configured release certificate."
  exit 1
fi
badging="$("$build_tools/aapt2" dump badging "$apk")"
grep -Fq "package: name='$package'" <<<"$badging"
if grep -Fq "application-debuggable" <<<"$badging"; then
  echo "::error::Release APK unexpectedly debuggable."
  exit 1
fi
jarsigner -verify "$aab" | grep -Fq "jar verified."
printf 'Package: %s\nSigner SHA256: %s\nNon-debuggable: yes\n' "$package" "$signer"
sha256sum "$apk" "$aab"
