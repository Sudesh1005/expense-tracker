# Expense Tracker (PWA, Google Drive storage)

A React + Vite PWA. There is no backend: each user's data is stored as a JSON file in **their own Google Drive**,
in the hidden app-specific folder (`appDataFolder`, scope `drive.appdata`). IndexedDB keeps a local copy so the app
works offline and syncs when back online.

## 1. Google Cloud setup (one time)

1. Go to https://console.cloud.google.com/ and create a project.
2. **APIs & Services → Library**: enable **Google Drive API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - User type: **External**
   - App name, support email, developer email
   - Scopes: add `.../auth/drive.appdata`, `openid`, `email`, `profile`
   - While in **Testing**, add the Google accounts that may sign in under **Test users** (max 100).
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:5173`, `http://localhost:4173` and later your production URL
     (for example `https://your-app.vercel.app`). No redirect URI is needed.
5. Copy the Client ID.

## 2. Run locally

```bash
cp .env.example .env.local      # then put your Client ID in it
npm install
npm run dev                     # http://localhost:5173
```

## 3. Build & deploy

```bash
npm run build                   # output in dist/
npm run preview                 # test the production build (service worker active)
```

### GitHub Pages (set up in this repo)

`.github/workflows/deploy.yml` builds and deploys on every push to `main`. It needs:

- Repository variable `VITE_GOOGLE_CLIENT_ID` (Settings → Secrets and variables → Actions → Variables)
- Settings → Pages → Source: **GitHub Actions**
- `https://<user>.github.io` added to the OAuth client's **Authorized JavaScript origins** (origin only, no path)

The workflow sets `BASE_PATH=/<repo-name>/` so the app and its service worker work under the sub-path.

Any other static HTTPS host (Vercel, Netlify, Cloudflare Pages) also works: build with `VITE_GOOGLE_CLIENT_ID`
set and add that host's URL to the authorized JavaScript origins.

To publish for everyone (beyond 100 test users), submit the OAuth consent screen for verification. You will need
a privacy policy URL and a verified domain. `drive.appdata` is not a restricted scope, so no security audit is required.

## How it works

| Piece | File |
|---|---|
| Google sign-in (GIS token client) | `src/auth/google.ts` |
| Drive REST calls (find/create/read/update JSON) | `src/drive/driveApi.ts` |
| Local database (Dexie / IndexedDB) | `src/db/localDb.ts`, `src/db/repo.ts` |
| Sync + merge | `src/sync/syncEngine.ts` |
| UI | `src/App.tsx`, `src/pages/*`, `src/components/*` |
| PWA (manifest + service worker) | `vite.config.ts` (vite-plugin-pwa) |

- **First open**: the app shows only "Connect your Google Drive". After consent it loads (or creates)
  `expense-tracker-data.json` in the user's Drive and then opens.
- **Offline-first**: all reads and writes go to IndexedDB. Changes are uploaded to Drive about 2 seconds later, and
  again on app start, when the app regains focus, when it comes back online, and every 5 minutes.
- **Merge**: every record has `updatedAt` and a `deleted` flag (soft delete). For each record id, the newest change
  wins, so the same account can be used on several devices.
- **Token expiry**: a frontend-only app gets a 1-hour access token and no refresh token. When it expires, the app
  keeps working locally and shows a **Reconnect** button. One tap renews the token, usually with no consent screen.
- **Disconnect** (Settings) revokes the token and clears this device. The Drive copy is kept.

Regenerate icons with `npm run icons`.

## Reminder notifications (optional)

`worker/` is a small Cloudflare Worker that sends "add your expenses" push notifications.
It stores only each device's push subscription and reminder settings (interval, active hours,
time zone, time of the last added expense) in Workers KV. Expense data never leaves Google Drive.

- Runs every 30 minutes (cron) and notifies devices whose interval is due within their active hours.
- Skips a reminder if an expense was added in the last 30 minutes.
- Deployed by `.github/workflows/worker.yml`, which needs:
  - secret `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers")
  - secret `VAPID_PRIVATE_KEY` (P-256 private key as JWK JSON)
  - variable `CLOUDFLARE_ACCOUNT_ID`
- The app build needs variables `VITE_REMINDER_API` (Worker URL) and `VITE_VAPID_PUBLIC_KEY`.
- On iPhone, notifications work only after "Add to Home Screen" (iOS 16.4+).
