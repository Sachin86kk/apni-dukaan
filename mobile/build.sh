#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${SDK:?Set ANDROID_HOME to Android SDK}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
mkdir -p out/classes out/dex res/drawable
cp ../public/icon-192.png res/drawable/app_icon.png
"$BT/aapt2" compile --dir res -o out/resources.zip
"$BT/aapt2" link -o out/base.apk -I "$JAR" --manifest AndroidManifest.xml out/resources.zip
javac --release 8 -classpath "$JAR" -d out/classes src/com/apnidukaan/shop/MainActivity.java
"$BT/d8" --lib "$JAR" --min-api 26 --output out/dex $(find out/classes -name '*.class')
(cd out/dex && zip -q -j ../base.apk classes.dex)
"$BT/zipalign" -f 4 out/base.apk out/aligned.apk
KEY="${APK_KEYSTORE:-$HOME/.android/debug.keystore}"
mkdir -p "$(dirname "$KEY")"
if [ ! -f "$KEY" ]; then keytool -genkeypair -keystore "$KEY" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"; fi
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out out/Apni-Dukaan-test.apk out/aligned.apk
"$BT/apksigner" verify --verbose out/Apni-Dukaan-test.apk
