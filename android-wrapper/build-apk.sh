#!/usr/bin/env bash
# Construit l'APK. Prérequis : Node 18+, JDK 17, Android SDK (ANDROID_HOME défini).
# Usage : ./build-apk.sh https://votre-serveur.tn
set -euo pipefail
URL="${1:?Indiquez l'URL HTTPS du serveur, ex. ./build-apk.sh https://evaluation.poste.tn}"
cd "$(dirname "$0")"
sed -i "s#\"url\": \".*\"#\"url\": \"${URL}\"#" capacitor.config.json
npm install
[ -d android ] || npx cap add android
# Permissions : internet + caméra (scan du QR code)
M=android/app/src/main/AndroidManifest.xml
grep -q 'android.permission.CAMERA' "$M" || sed -i 's#<uses-permission android:name="android.permission.INTERNET" />#&\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />#' "$M"
npx capacitor-assets generate --android --iconBackgroundColor '#0a4a9e' --splashBackgroundColor '#0a4a9e' || true
npx cap sync android
(cd android && ./gradlew assembleDebug)
mkdir -p ../dist && cp android/app/build/outputs/apk/debug/app-debug.apk ../dist/Evaluation-Formation-Poste.apk
echo "APK prêt : dist/Evaluation-Formation-Poste.apk"
