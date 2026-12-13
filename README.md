# PhotoVault 60GB — Unified Multi-Account Google Drive Photo Sync & Vault (Web App)

A sleek, monochrome/dark-mode web application to unify multiple free 15 GB Google accounts into a single **60 GB+ deduplicated photo & video vault** backed by **Google Drive API** and **Neon PostgreSQL**.

## Project Architecture

```text
PhotoVault-Web/
├── README.md                 # Complete phase-by-phase setup & verification guide
├── .gitignore                # Keeps .env and node_modules out of Git
├── package.json              # Root convenience scripts (run client & server together)
├── server/                   # Node.js + Express + PostgreSQL + Google Drive API backend
│   ├── .env.example          # Copy to .env and paste your Neon DB + Google OAuth keys
│   ├── package.json
│   └── src/
│       ├── index.js          # Express server entry point
│       ├── config/
│       │   └── env.js        # Environment validation
│       ├── db/
│       │   ├── pool.js       # Neon PostgreSQL connection pool
│       │   └── schema.sql    # Run this in Neon SQL Editor to create tables
│       ├── routes/
│       │   ├── accounts.js   # Multi-account OAuth connect, quota & active target switch
│       │   ├── media.js      # Unified gallery, upload with SHA-256 dedup, move & delete
│       │   └── sync.js       # Duplicate scanner & health check endpoints
│       └── services/
│           ├── googleDrive.js # Google Drive API wrapper (folder, upload, stream, move, delete)
│           └── hasher.js      # Streaming SHA-256 hash generator
└── client/                   # React + Vite + Tailwind CSS + Lucide Icons frontend
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx           # Main layout, navigation, and state orchestration
        ├── lib/
        │   └── api.js        # Backend API client
        └── components/
            ├── Navbar.jsx        # Top bar with unified 60 GB meter & active account pill
            ├── GalleryView.jsx   # Unified media grid, account filter, lightbox & move/delete modal
            ├── StorageHub.jsx    # Per-account 15 GB quota bars, OAuth connect & target switcher
            └── SmartSyncView.jsx # Drag-and-drop deduplicated uploader & duplicate guard panel
```

---

## Step-by-Step Build & Verification Phases

### Phase 0: Git & Local Preview (Start Here!)
1. Extract `PhotoVault-Web.zip` and open the `PhotoVault-Web` folder in **Antigravity IDE** (or VS Code).
2. Open the integrated terminal and initialize Git:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Phase 0: PhotoVault Web complete architecture"
   ```
3. Install dependencies in root, server, and client:
   ```bash
   npm run install:all
   ```
4. Start the app in preview mode (works immediately with built-in demo data even before connecting Neon/Google):
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api/health`

---

### Phase 1: Free Cloud Database Setup (Neon PostgreSQL)
1. Go to [neon.tech](https://neon.tech) and create a free account + project named `photovault-60gb`.
2. Copy your **Connection String** (`postgresql://...neon.tech/neondb?sslmode=require`).
3. Copy `server/.env.example` to `server/.env` and paste it as `DATABASE_URL=...`.
4. Open the **SQL Editor** in your Neon dashboard, paste the contents of `server/src/db/schema.sql`, and click **Run**.
5. Restart the server and verify `http://localhost:5000/api/health` shows `"database": "connected"`.

---

### Phase 2: Google Cloud Console Setup (Free 15 GB x 4 = 60 GB)
1. Go to [console.cloud.google.com](https://console.cloud.google.com) -> Create Project `PhotoVault60GB`.
2. Go to **APIs & Services -> Library** -> Enable **Google Drive API**.
3. Go to **APIs & Services -> OAuth consent screen**:
   - Choose **External** -> Create.
   - Fill App Name (`PhotoVault 60GB`) and your email.
   - Under **Scopes**, add `https://www.googleapis.com/auth/drive.file` and `https://www.googleapis.com/auth/userinfo.email`.
   - Under **Test users**, add all 4 of your Gmail accounts.
   - *(Tip: Click **Publish App** so your refresh tokens do not expire every 7 days—`drive.file` does not require paid verification).*
4. Go to **Credentials -> Create Credentials -> OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URI: `http://localhost:5000/api/accounts/oauth/callback`
5. Paste `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into `server/.env`.
6. Click **+ Link Google Account** inside the web app's **60 GB Hub** tab to authorize all 4 Gmail accounts!

---

### Phase 3 & 4: Test Deduplicated Upload, Cross-Account Move & Delete
1. Go to **Smart Sync** -> Drop 5 photos (including 1 duplicate copy) -> Watch the SHA-256 Hash Guard upload the 4 unique files to your active account's `/PhotoVault` Google Drive folder and automatically skip the duplicate.
2. Go to **Unified Gallery** -> Click any photo -> Test moving it from Account #1 to Account #3 or deleting it cleanly from both Drive and Neon.
