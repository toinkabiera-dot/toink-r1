#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_SDK_PACKAGE="$(nix build --no-link --print-out-paths --impure --expr 'let pkgs = import <nixpkgs> { config.android_sdk.accept_license = true; }; sdk = pkgs.androidenv.composeAndroidPackages { platformVersions = [ "35" ]; buildToolsVersions = [ "35.0.0" ]; includeEmulator = false; includeCmake = false; }; in sdk.androidsdk')"
ANDROID_HOME="$ANDROID_SDK_PACKAGE/libexec/android-sdk"
JAVA_HOME="$(nix eval --impure --raw --expr '(import <nixpkgs> {}).jdk17.outPath')"

export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export JAVA_HOME
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.project.android.aapt2FromMavenOverride=$ANDROID_HOME/build-tools/35.0.0/aapt2"

if [[ ! -x "$ANDROID_HOME/build-tools/35.0.0/aapt2" ]]; then
  echo "Android SDK build tools are missing at $ANDROID_HOME/build-tools/35.0.0." >&2
  exit 1
fi

gradle --no-daemon -p "$ROOT_DIR/android-wrappers" \
  :app:assembleCustomerDebug \
  :app:assembleMobileDebug \
  :app:assembleAdminDebug

OUTPUT_DIR="$ROOT_DIR/dist/apk"
mkdir -p "$OUTPUT_DIR"
install -m 0644 \
  "$ROOT_DIR/android-wrappers/app/build/outputs/apk/customer/debug/app-customer-debug.apk" \
  "$OUTPUT_DIR/R1-Loyalty-Customer.apk"
install -m 0644 \
  "$ROOT_DIR/android-wrappers/app/build/outputs/apk/mobile/debug/app-mobile-debug.apk" \
  "$OUTPUT_DIR/R1-Loyalty-Mobile.apk"
install -m 0644 \
  "$ROOT_DIR/android-wrappers/app/build/outputs/apk/admin/debug/app-admin-debug.apk" \
  "$OUTPUT_DIR/R1-Loyalty-Admin.apk"

printf 'Built APKs:\\n'
ls -lh "$OUTPUT_DIR"/*.apk
