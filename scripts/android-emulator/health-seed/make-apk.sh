#!/usr/bin/env bash
# Builds the test-only Health Connect writer with plain SDK tools: make-apk.sh <output.apk>
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$1
SDK=${ANDROID_HOME:-$ANDROID_SDK_ROOT}
TOOLS=$(find "$SDK/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -n1)
JAR=$(find "$SDK/platforms" -name android.jar | sort -V | tail -n1)
WORK=$(mktemp -d)
javac -source 11 -target 11 -nowarn -classpath "$JAR" -d "$WORK/classes" "$HERE"/src/*.java
"$TOOLS/d8" --min-api 34 --lib "$JAR" --output "$WORK" $(find "$WORK/classes" -name '*.class')
"$TOOLS/aapt2" link -I "$JAR" --manifest "$HERE/AndroidManifest.xml" -o "$WORK/seed.apk"
(cd "$WORK" && zip -q seed.apk classes.dex)
"$TOOLS/zipalign" -f 4 "$WORK/seed.apk" "$WORK/aligned.apk"
keytool -genkeypair -keystore "$WORK/key.jks" -storepass android -alias seed -keyalg RSA -validity 30 -dname CN=seed 2>/dev/null
"$TOOLS/apksigner" sign --ks "$WORK/key.jks" --ks-pass pass:android --out "$OUT" "$WORK/aligned.apk"
