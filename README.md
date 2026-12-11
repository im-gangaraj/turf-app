# MCE Turf Booking App (Web App + PWA + Android APK Packaging + Firebase Backend)

Dedicated turf slot booking application for **Mahendra College of Engineering (MCE)** students and separated admin roles (`Principal`, `Turf Coordinator`, `Accounts`).

## Project Structure

- `web/` — Complete, runnable Web Application & PWA (`index.html`, `styles.css`, `js/app.js`, `js/store.js`, `js/qr.js`, `js/firebase-adapter.js`, `manifest.webmanifest`, `sw.js`)
- `firebase/` — Production Firestore Security Rules (`firestore.rules`), composite indexes (`firestore.indexes.json`), Hosting config (`firebase.json`), and Cloud Functions (`functions/index.js`) with atomic slot locking and Razorpay HMAC/webhook verification
- `android-apk/` — Capacitor Android project configuration (`in.edu.mce.turfbooking`) wrapping `web/` into a private Android APK
- `.github/workflows/build-apk.yml` — Automated GitHub Actions workflow that compiles a downloadable `.apk` in the cloud without needing a local Android SDK

## 1. Running the Web Application Immediately

1. Open `web/index.html` directly in Chrome or Edge (works offline via `file://`), **or** serve the `web/` folder over HTTPS/localhost (which also enables PWA "Add to Home Screen" installation on Android).
2. Use the built-in quick demo presets on the login screen to test:
   - **Active Student** (`611423104001` — Arun Kumar S)
   - **Suspended Student** (`611421105044` — Santhosh V, blocked from login)
   - **Principal** (`principal@mce.edu.in` — full admin access)
   - **Turf Coordinator** (`turf@mce.edu.in` — slot management & QR check-in only)
   - **Accounts** (`accounts@mce.edu.in` — payment verification, refunds & CSV reports only)

## 2. Producing the Ready-to-Install Android `.apk`

Because compiling a binary `.apk` requires Node.js, JDK 17, Gradle, and the Android SDK (`ANDROID_HOME`), choose one of the two paths below:

### Option A — Automated Cloud APK Build (No Local Android SDK Needed)
1. Push this `mce-turf-booking/` directory to a GitHub repository.
2. Open the **Actions** tab and run **Build MCE Turf Android APK**.
3. Download the generated `MCE-Turf-Booking-v1.0-debug.apk` artifact (or configure keystore signing in `android/app/build.gradle` for `assembleRelease`) and distribute via MCE's private Google Drive / college portal.

### Option B — Local Windows Build
Install **Node.js 20+**, **JDK 17**, and **Android Studio / Android SDK**, then run inside `android-apk/`:
```powershell
npm install
npx cap add android
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```
The APK will be output at `android-apk/android/app/build/outputs/apk/debug/app-debug.apk`.

## 3. Deploying Live Firebase + Razorpay UPI Backend

1. Create a Firebase project and enable **Authentication** + **Firestore** + **Cloud Functions** (`asia-south1`).
2. Set Razorpay secrets (never store secret keys in the client app):
   ```powershell
   firebase functions:secrets:set RAZORPAY_KEY_ID
   firebase functions:secrets:set RAZORPAY_KEY_SECRET
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   ```
3. Deploy rules, functions, and web hosting from `firebase/`:
   ```powershell
   cd firebase\functions
   npm install
   cd ..
   firebase deploy
   ```
4. In the web app under **Profile -> Configure Firebase / Razorpay**, enable Live Mode with your Firebase Project ID, Web API Key, Cloud Functions URL, and Razorpay Public Key ID.
