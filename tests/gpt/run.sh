#!/usr/bin/env bash
# Run in a fresh JVM. The first run fetches org.json unless already cached.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ -f .tools/env && -z "${ANDROID_HOME:-}" ]]; then
    source .tools/env
fi
android="${ANDROID_HOME:?Set ANDROID_HOME to an Android SDK containing platform 35}/platforms/android-35/android.jar"
cache=.tools/gpt-test
mkdir -p "$cache/classes"
json="$cache/json-20240303.jar"
if [[ ! -s "$json" ]]; then
    curl -fsSL --retry 2 --connect-timeout 10 \
        https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar \
        -o "$json.part"
    mv "$json.part" "$json"
fi
echo "3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed  $json" | sha256sum -c -
# Use real org.json ahead of the Android SDK stubs.
javac --release 17 -encoding UTF-8 -cp "$json:$android" -d "$cache/classes" \
    app/src/main/java/cn/ciye/words/Gpt.java tests/gpt/GptContractTest.java
java -cp "$cache/classes:$json:$android" cn.ciye.words.GptContractTest
