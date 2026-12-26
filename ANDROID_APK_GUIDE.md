# Panduan Build APK — Auto Reach Engine

Karena file APK membutuhkan **Android SDK**, **Gradle**, dan **Java JDK**, ada 2 cara termudah untuk menjadikannya `.apk`:

## Cara 1: Otomatis via GitHub Actions (Tanpa Install Android Studio / Bisa dari HP)

1. Ekstrak zip ini dan upload seluruh isinya ke repository GitHub baru.
2. Buka tab **Actions** di repository GitHub Anda.
3. Pilih workflow **Build Android APK (Auto Reach Engine)** lalu klik **Run workflow**.
4. Tunggu sekitar 3–5 menit sampai selesai (centang hijau).
5. Unduh file **`auto-reach-engine-debug-apk`** (`app-debug.apk`) dari bagian **Artifacts** lalu install di HP Android.

## Cara 2: Lokal via Android Studio (Laptop/PC)

```bash
cd client
npm install
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Di Android Studio: pilih **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

## Catatan Backend API

- APK membungkus antarmuka **React + TypeScript** (`client/`).
- Agar fitur analisis URL, job queue, dan tracker `/r/:slug` berjalan penuh dari HP, deploy folder `server/` ke server Node.js (mis. Railway, Render, atau VPS) lalu arahkan request API ke URL backend publik Anda.
