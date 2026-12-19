# Apni Dukaan mobile

Android: build a test APK with `bash mobile/build.sh` using JDK 17, Android SDK platform 35 and build-tools 35.0.0. The GitHub Actions Android APK workflow builds an installable debug APK. This is not a Play Store release. Keep a stable private signing key for distribution and updates.

iPhone: open the live HTTPS site in Safari, Share, Add to Home Screen, Open as Web App (if shown), Add. No paid membership or App Store listing is required for the web app. Native iOS distribution requires Apple signing and usually paid developer membership. The web app is online-only; authenticated data is not cached offline. Both clients use the existing store database.

Payment verification is not provided by the app wrapper; existing server-side payment rules apply.
