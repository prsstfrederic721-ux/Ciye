#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source .tools/env
mkdir -p .tools/smoke
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
jar="$ANDROID_HOME/platforms/android-35/android.jar"
work=$PWD/.tools/smoke
javac --release 11 -classpath "$jar" -d "$work" tests/device/Smoke.java
d8 --lib "$jar" --min-api 26 --output "$work" "$work/cn/ciye/smoke/Smoke.class"
aapt2 link --manifest tests/device/AndroidManifest.xml -I "$jar" -o "$work/test.apk"
(cd "$work" && zip -q -u test.apk classes.dex)
apksigner sign --ks .keys/ciye.p12 --ks-pass file:.keys/pass "$work/test.apk"
adb install --no-incremental -r "$work/test.apk"
result=$(adb shell am instrument -w cn.ciye.smoke/.Smoke)
printf '%s\n' "$result"
grep -q 'INSTRUMENTATION_RESULT: result=PASS' <<<"$result"

