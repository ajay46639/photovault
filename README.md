<div align="center">

<img src="client/public/logo.png" alt="PhotoVault Logo" width="88" height="88" />

# PhotoVault

### *Unified Multi-Cloud Photo & File Vault*

[![Live Demo](https://img.shields.io/badge/Live_Demo-photovault--lake.vercel.app-4F46E5?style=for-the-badge&logo=vercel&logoColor=white)](https://photovault-lake.vercel.app/)
[![Download Android APK](https://img.shields.io/badge/Download_APK-PhotoVault_v1.0.0-10B981?style=for-the-badge&logo=android&logoColor=white)](https://photovault-lake.vercel.app/PhotoVault-v1.0.0.apk)
[![Portfolio](https://img.shields.io/badge/More_Projects-apcreationz.vercel.app-7C3AED?style=for-the-badge&logo=googlechrome&logoColor=white)](https://apcreationz.vercel.app)

<br />

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-Android_APK-119EFF?style=flat-square&logo=capacitor&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Google Cloud](https://img.shields.io/badge/Google_Cloud-Console-4285F4?style=flat-square&logo=googlecloud&logoColor=white)
![Google Drive API](https://img.shields.io/badge/Google_Drive_API-v3-4285F4?style=flat-square&logo=googledrive&logoColor=white)
![Google Photos Picker](https://img.shields.io/badge/Google_Photos-Picker_API-EA4335?style=flat-square&logo=googlephotos&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/Backend-Render-46E3B7?style=flat-square&logo=render&logoColor=black)

</div>

---

## The Real-World Problem & Story

Every Google account comes with 15 GB of free storage—and once you hit that ceiling across phones, 4K videos, PDFs, and Google Takeout archives, you are forced into scattered accounts, tedious manual file splitting, or recurring cloud storage subscriptions. Meanwhile, tighter Google Photos API restrictions have made third-party sync tools unreliable or read-only.

**PhotoVault** was built to solve this exact personal storage bottleneck: unifying multiple Google Drive accounts (whether 15 GB free accounts or 5 TB+ Workspace vaults) into a single, searchable, deduplicated personal cloud gallery and file manager—while running entirely on free-tier infrastructure.

### Engineering Highlights (Built for Free-Tier Limits)

- **Direct-to-Drive Resumable Uploads:** File bytes never pass through the Render backend. The browser hashes files locally with Web Crypto (`SHA-256`), asks the backend for a CORS-enabled Google Drive resumable session URL, and streams 8 MB chunks directly from the browser/phone to Google Drive—completely bypassing Render's 512 MB RAM and bandwidth caps for 20+ GB Takeout uploads.
- **Client-Side SHA-256 Deduplication:** Duplicate photos, videos, and files are detected *before* a single byte leaves your device, preventing wasted storage across all linked vaults.
- **Dynamic Per-Account Rollover:** Instead of brittle hardcoded thresholds, PhotoVault inspects each vault's real `storageQuota.limit` and applies a 5% safety buffer (capped at 500 MB), rolling over seamlessly across 5 GB, 15 GB, 1 TB, and 5 TB+ accounts.
- **Multi-User Tenant Isolation & AP Master Vault Guard:** Protected by bcrypt + JWT authentication, per-user scoped PostgreSQL queries, and remote app access control via AP Master Vault (`ACCESS_CONTROL_URL` / `APP_ID`).

### Built With & Credits

This project was conceptualized from an original idea to solve a real-world personal cloud storage problem, and engineered collaboratively with the help of **Antigravity IDE** and **Gemini**.

---

## Key Features

- **Multi-Vault Storage Pooling:** Link multiple Google Drive accounts (`Vault 1`, `Vault 2`, ...) with color-coded tags, live quota syncing, and automatic rollover.
- **Full-Drive Discovery & Indexing:** Scan and index all existing photos, videos, PDFs, ZIPs, APKs, and Google Workspace documents already stored in your linked Drive accounts.
- **Direct-to-Drive Bulk & Takeout Uploader:** Upload entire folders (`webkitdirectory`) with `.json` Takeout metadata filtering, 2 concurrent workers, Pause/Resume/Cancel/Retry Failed controls, and automatic exponential backoff retries.
- **Full-Screen Lightbox & File Manager:** Edge-to-edge photo zoom, HTML5 video streaming, category tabs (`Photos`, `Videos`, `Documents`, `Archives & Apps`, `Other`), search, sort (`Newest`, `Largest First`, `Name A-Z`), 3-dot quick actions (**Download**, **Share**, **Move to Vault**, **Delete**), and **Bulk Select Move & Delete**.
- **On-Device Android Gallery & Native Share (Capacitor APK):** Browse local phone photos/videos via `MediaStore`, filter by **Not Backed Up**, run one-tap duplicate-free backups, and share local or cloud files via the native Android Share sheet.
- **Light & Dark Themes:** Persistent `pv_theme` Light/Dark mode with responsive desktop glassmorphic navigation, themed custom dropdowns, and a mobile-first bottom tab bar.

### What's New in `v1.1.0`

- **Instant Local-First Android Launch:** The Android APK opens directly into **On Device** local photos without blocking on Render cold starts or forcing cloud login first.
- **Offline-Friendly Cached Startup:** Hydrates cached user/vault metadata immediately and registers a lightweight Service Worker shell cache (`sw.js`) while warming up the cloud backend in the background.
- **Brevo OTP Password Reset & UI Polish:** Added 6-digit email OTP password reset via Brevo's HTTPS API, password visibility toggles, themed custom dropdowns, Android back-button handling (`@capacitor/app`), and updated PhotoVault launcher/splash branding.

---

## Architecture & Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Web** | React 18, Vite 6, Tailwind CSS | Responsive Light/Dark UI, Lightbox, browser `crypto.subtle` SHA-256, 8 MB chunked uploader |
| **Mobile Wrapper** | Capacitor 6 (Android), App, MediaStore, Share, Filesystem | Native APK defaulting to on-device photos with hardware back navigation & native sharing |
| **Backend API** | Node.js, Express | JWT + bcrypt auth, 6-digit PIN gate, Drive OAuth/Picker/Thumbnail/Stream proxies |
| **Email API** | Brevo (Transactional Email HTTP API) | Sends 6-digit password-reset OTP emails over HTTPS from Render |
| **Database** | PostgreSQL (Neon) | `users`, `accounts`, and `media_items` with per-user unique constraints & automatic schema migration |
| **Cloud Storage** | Google Drive API v3 & Photos Picker API | Resumable direct uploads, full-drive indexing, cross-account file moves, quota inspection |
| **Hosting** | Vercel (Client) + Render (Server) | Zero-cost cloud deployment with automatic GitHub CI/CD |

---

## Local Setup & Environment Variables

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/ajay46639/photovault.git
cd photovault
npm run install:all
```

### 2. Configure Backend (`server/.env`)

Copy `server/.env.example` to `server/.env` and fill in your keys:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
JWT_SECRET=replace-with-a-long-random-secret
ACCESS_CONTROL_URL=https://project-admin-ashen.vercel.app
APP_ID=photovault

# Neon PostgreSQL connection string
DATABASE_URL=postgresql://user:password@ep-example.neon.tech/neondb?sslmode=require

# Google Cloud Console OAuth 2.0 Web Credentials
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/accounts/oauth/callback

# Brevo HTTP Email API (for Password Reset OTP)
BREVO_API_KEY=
BREVO_SENDER_EMAIL=
```

> **Google Cloud Console:** Enable **Google Drive API** and **Google Photos Picker API**, add `https://www.googleapis.com/auth/drive`, `https://www.googleapis.com/auth/userinfo.email`, and `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` scopes, and register your callback URI.

### 3. Run Locally

```bash
npm run dev
```

- **Web Client:** `http://localhost:5173` (Vite proxies `/api` to `http://localhost:5000`)
- **API Health Check:** `http://localhost:5000/api/health`
- **Production Frontend Build Env (`client/`):** Set `VITE_API_URL=https://your-render-backend.onrender.com` on Vercel.

---

## Android APK Build & Releases

### Option 1: Direct APK Download
Download `PhotoVault-v1.0.0.apk` directly from [photovault-lake.vercel.app/PhotoVault-v1.0.0.apk](https://photovault-lake.vercel.app/PhotoVault-v1.0.0.apk) (or from the **On Device** tab in the web app).

### Option 2: Build APK Locally with Capacitor & Gradle (JDK 17/21 + Android SDK)

```bash
cd client
npm run build
npx cap sync android
cd android
./gradlew assembleDebug    # On Windows PowerShell: .\gradlew.bat assembleDebug
```

The installable APK is generated at `client/android/app/build/outputs/apk/debug/app-debug.apk`.

---

<div align="center">

Built by **Ajay Prajapati** (**APCREATIONZ**) — explore more projects at [apcreationz.vercel.app](https://apcreationz.vercel.app)

**Contributors:** [Krishnapal Patidar](https://github.com/krishnapalpatidar660)

</div>
