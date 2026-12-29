#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -s app/src/main/assets/large.pack ]; then python3 tools/large_dict.py; fi
npm run build
if command -v gradle >/dev/null; then gradle :app:assembleRelease; else ./gradlew :app:assembleRelease; fi
mkdir -p output
KEYS="${CIYE_KEYS:-.keys}"
if [ ! -e "$KEYS/ciye.p12" ] ; then
  mkdir -p "$KEYS"
  chmod 700 "$KEYS"
  (umask 077; openssl rand -hex 32 > "$KEYS/pass")
  keytool -genkeypair -alias ciye -keystore "$KEYS/ciye.p12" -storepass:file "$KEYS/pass" -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=Ciye Android, O=Personal Learning"
fi
TOOLS="$ANDROID_HOME/build-tools/35.0.0"
"$TOOLS/apksigner" sign --ks "$KEYS/ciye.p12" --ks-pass "file:$KEYS/pass" --out output/Ciye.apk app/build/outputs/apk/release/app-release-unsigned.apk
"$TOOLS/apksigner" verify --verbose --print-certs output/Ciye.apk
"$TOOLS/zipalign" -c -P 16 4 output/Ciye.apk
python3 tools/check_release.py output/Ciye.apk
