# Personal Command Centre

A private, read-only daily Personal OS dashboard combining **TickTick** tasks and **Google Calendar** schedules within a responsive workspace.

---

## Architecture

```mermaid
flowchart LR
    User["Browser / Mobile PWA"] -->|HTTPS + Session Cookie| CR["Google Cloud Run (Single Container)"]

    subgraph CR ["Cloud Run (Node.js 22 + Express + React 19)"]
        Static["React + Vite Static Bundle"]
        API["REST API + Auth Middleware"]
        Sync["Dashboard Sync & Smart Cache"]
        TT["TickTick Adapter (tasks:read)"]
        GCal["Google Calendar Adapter (calendar.readonly)"]
    end

    API --> Static
    API --> Sync
    Sync --> TT
    Sync --> GCal

    TT -->|OAuth 2.0| TickTick["TickTick Open API v1"]
    GCal -->|OAuth 2.0| GoogleCal["Google Calendar API v3"]

    API -->|Encrypted Tokens, Settings, Pins, Cache| FS["Cloud Firestore (Native Mode)"]
    CR -.->|Env Secrets| SM["GCP Secret Manager"]
```

### Tech Stack
| Layer | Stack |
|---|---|
| Frontend | React 19, TypeScript, Vite, CSS custom properties, PWA manifest |
| Backend | Node.js 22, TypeScript, Express, Zod, Helmet |
| Database | Cloud Firestore (Native mode) — or in-memory store for local testing (`STORE_MODE=memory`) |
| Secrets | GCP Secret Manager (6 active secrets) |
| Hosting & CI/CD | Google Cloud Run + Artifact Registry + Google Cloud Build |
| Testing | Vitest |

---


## Local Development

### Prerequisites
- Node.js **22+** and npm
- A Google Cloud OAuth 2.0 Web Application client (`openid email profile` + `calendar.readonly`)
- A TickTick Developer app ([developer.ticktick.com](https://developer.ticktick.com/)) for task sync (`tasks:read`)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `server/.env.example` to `server/.env` and fill in your values:

```bash
cp server/.env.example server/.env
```

Generate random 32-byte keys for `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY`:

```bash
node -e "const c=require('crypto'); console.log('SESSION_SECRET='+c.randomBytes(32).toString('hex')); console.log('TOKEN_ENCRYPTION_KEY='+c.randomBytes(32).toString('hex'));"
```

Register these local OAuth callback URLs:
- Google Sign-In: `http://localhost:3000/auth/google/callback`
- Google Calendar: `http://localhost:3000/auth/google/calendar/callback`
- TickTick: `http://localhost:3000/auth/ticktick/callback`

Use `STORE_MODE=memory` in `server/.env` to run locally without connecting to Firestore (or set `STORE_MODE=firestore` with `FIRESTORE_EMULATOR_HOST` / GCP credentials).

### 3. Run dev servers
Start the API and frontend in two terminals:

```bash
npm run dev:server   # API at http://localhost:3000
npm run dev          # UI at http://localhost:5173 (proxies /api and /auth)
```

In development mode, the login screen also includes a **Preview UI with mock data** option.

---

## Verification Scripts

```bash
npm run build        # Build shared, server, and client workspaces
npm run typecheck    # Strict TypeScript checks across all workspaces
npm run lint         # ESLint
npm test             # Vitest unit & integration test suite
```

---

## CI/CD Notifications

Automated **Google Cloud Build → Slack** Success & Failure notifications are supported via an OIDC-authenticated Pub/Sub push webhook (`POST /webhooks/cloud-build`) while staying within the GCP Always Free tier. See [docs/cloud-build-slack-notifications.md](./docs/cloud-build-slack-notifications.md) for setup instructions.

---

## Roadmap (v2+)
- Explicit opt-in write actions (mark TickTick task complete, quick-add task, create Google Calendar time block) via the existing `SourceCapabilities` / adapter interfaces.
- Additional read-only providers (e.g., Notion, Gmail, habits).
- Optional custom domain mapping on Cloud Run.
