#!/usr/bin/env bash
# Archive the Safari apps and upload them to App Store Connect.
# Exits 0 with a notice when the signing secrets are not configured.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "${PUBLISH:-true}" == "false" ]]; then
  echo "::notice title=App Store upload skipped::This run was dispatched with publish set to false."
  exit 0
fi

REQUIRED=(
  APPLE_TEAM_ID
  ASC_API_KEY_ID
  ASC_API_ISSUER_ID
  ASC_API_KEY_P8
  APPLE_CERTIFICATE_P12_BASE64
  APPLE_CERTIFICATE_PASSWORD
)
MISSING=()
for name in "${REQUIRED[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    MISSING+=("$name")
  fi
done
if ((${#MISSING[@]} > 0)); then
  echo "::notice title=App Store upload skipped::Missing GitHub Actions secrets: ${MISSING[*]}. The unsigned macOS and iOS builds already verify the project. Add the secrets and the App Store Connect app records, then re-run. See docs/release.md."
  exit 0
fi

if [[ ! -f dist/safari/manifest.json ]]; then
  echo "error: dist/safari/manifest.json is missing. Run: node scripts/build.mjs" >&2
  exit 1
fi

WORK="${RUNNER_TEMP:-/tmp}/riseup-signing-$$"
rm -rf "$WORK"
mkdir -p "$WORK/private_keys"
chmod 700 "$WORK" "$WORK/private_keys"
KEYCHAIN="$WORK/signing.keychain-db"

cleanup() {
  if [[ -f "$KEYCHAIN" || -d "$KEYCHAIN" ]]; then
    security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true
  fi
  if [[ -n "${ASC_API_KEY_ID:-}" ]]; then
    rm -f "${HOME}/.appstoreconnect/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"
    rm -f "${HOME}/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

KEYCHAIN_PASSWORD="$(openssl rand -base64 32)"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings -lut 21600 "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security list-keychains -d user -s "$KEYCHAIN"
security default-keychain -s "$KEYCHAIN"

printf '%s' "$APPLE_CERTIFICATE_P12_BASE64" | base64 --decode > "$WORK/distribution.p12"
security import "$WORK/distribution.p12" \
  -k "$KEYCHAIN" \
  -P "$APPLE_CERTIFICATE_PASSWORD" \
  -T /usr/bin/codesign \
  -T /usr/bin/security >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null

if [[ -n "${APPLE_MAC_INSTALLER_CERTIFICATE_P12_BASE64:-}" ]]; then
  printf '%s' "$APPLE_MAC_INSTALLER_CERTIFICATE_P12_BASE64" | base64 --decode > "$WORK/installer.p12"
  security import "$WORK/installer.p12" \
    -k "$KEYCHAIN" \
    -P "${APPLE_MAC_INSTALLER_CERTIFICATE_PASSWORD:-$APPLE_CERTIFICATE_PASSWORD}" \
    -T /usr/bin/productbuild \
    -T /usr/bin/security >/dev/null
  security set-key-partition-list -S apple-tool:,apple:,productbuild:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null
fi

KEY_PATH="$WORK/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"
if [[ "$ASC_API_KEY_P8" == *"BEGIN PRIVATE KEY"* ]]; then
  printf '%s\n' "$ASC_API_KEY_P8" > "$KEY_PATH"
else
  printf '%s' "$ASC_API_KEY_P8" | base64 --decode > "$KEY_PATH"
fi
chmod 600 "$KEY_PATH"
mkdir -p "${HOME}/.appstoreconnect/private_keys" "${HOME}/private_keys"
cp "$KEY_PATH" "${HOME}/.appstoreconnect/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"
cp "$KEY_PATH" "${HOME}/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"
chmod 600 "${HOME}/.appstoreconnect/private_keys/AuthKey_${ASC_API_KEY_ID}.p8" "${HOME}/private_keys/AuthKey_${ASC_API_KEY_ID}.p8"

echo "Code signing identities available to this job:"
security find-identity -v -p codesigning "$KEYCHAIN"

write_export_plist() {
  cat > "$1" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>destination</key>
  <string>export</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>teamID</key>
  <string>${APPLE_TEAM_ID}</string>
  <key>uploadSymbols</key>
  <false/>
</dict>
</plist>
EOF
}

archive_and_export() {
  local scheme="$1"
  local destination="$2"
  local archive="$3"
  local export_dir="$4"
  xcodebuild \
    -project safari/RiseupCashflow.xcodeproj \
    -scheme "$scheme" \
    -configuration Release \
    -destination "$destination" \
    -archivePath "$archive" \
    -allowProvisioningUpdates \
    -authenticationKeyPath "$KEY_PATH" \
    -authenticationKeyID "$ASC_API_KEY_ID" \
    -authenticationKeyIssuerID "$ASC_API_ISSUER_ID" \
    DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
    CODE_SIGN_STYLE=Automatic \
    archive
  mkdir -p "$export_dir"
  write_export_plist "$export_dir/ExportOptions.plist"
  xcodebuild \
    -exportArchive \
    -archivePath "$archive" \
    -exportPath "$export_dir" \
    -exportOptionsPlist "$export_dir/ExportOptions.plist" \
    -allowProvisioningUpdates \
    -authenticationKeyPath "$KEY_PATH" \
    -authenticationKeyID "$ASC_API_KEY_ID" \
    -authenticationKeyIssuerID "$ASC_API_ISSUER_ID"
}

upload_app() {
  local file="$1"
  local type="$2"
  if xcrun --find altool >/dev/null 2>&1; then
    xcrun altool --upload-app --file "$file" --type "$type" --apiKey "$ASC_API_KEY_ID" --apiIssuer "$ASC_API_ISSUER_ID"
    return
  fi
  xcrun iTMSTransporter -m upload -assetFile "$file" -apiKey "$ASC_API_KEY_ID" -apiIssuer "$ASC_API_ISSUER_ID"
}

archive_and_export "RiseupCashflow-iOS" "generic/platform=iOS" "$WORK/ios.xcarchive" "$WORK/ios-export"
IPA="$(find "$WORK/ios-export" -name '*.ipa' -print -quit)"
if [[ -z "$IPA" ]]; then
  echo "error: the iOS export did not produce an .ipa" >&2
  exit 1
fi
upload_app "$IPA" ios
echo "Uploaded the iOS build to App Store Connect. It appears in TestFlight after processing."

if [[ -z "${APPLE_MAC_INSTALLER_CERTIFICATE_P12_BASE64:-}" ]]; then
  echo "::notice title=Mac App Store upload skipped::APPLE_MAC_INSTALLER_CERTIFICATE_P12_BASE64 is not set, so the macOS installer package cannot be signed. The iOS upload above still ran. Add the Mac Installer Distribution certificate to upload the Mac app."
  exit 0
fi

archive_and_export "RiseupCashflow-macOS" "generic/platform=macOS" "$WORK/macos.xcarchive" "$WORK/mac-export"
PKG="$(find "$WORK/mac-export" -name '*.pkg' -print -quit)"
if [[ -z "$PKG" ]]; then
  echo "error: the macOS export did not produce a .pkg" >&2
  exit 1
fi
upload_app "$PKG" macos
echo "Uploaded the macOS build to App Store Connect."
