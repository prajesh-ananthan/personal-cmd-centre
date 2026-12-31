# Personal Command Centre — Implementation Plan

> **Reference Prototype:** [ref/Personal_Command_Centre.html](ref/Personal_Command_Centre.html)  
> **Target:** Private, read-only v1 Personal OS daily dashboard combining TickTick tasks and Google Calendar schedules, deployed on Google Cloud Run.

---

## 1. Product Vision & Principles

- **One daily workspace, zero duplication:** TickTick remains the source of truth for tasks; Google Calendar remains the source of truth for committed time. The Command Centre brings them together into a calm, action-oriented daily view.
- **Strictly read-only integrations in v1:** No automatic or manual writes back to TickTick or Google Calendar. Deep links open the native apps whenever edits or completions are needed.
- **Honest integration health:** Every data source surfaces its own live status, last successful sync timestamp, and failure/auth-expiry states. A failed read **never** masquerades as an empty task or event list; the UI falls back to the last-good cached snapshot with clear staleness indicators.
- **Cross-device private state:** Pinned "Top 3 priorities", calendar selection, and timezone preferences sync across desktop and phone via Cloud Firestore, protected behind single-user Google Sign-In.

---

## 2. Scope

### v1 (Confirmed Scope)
- **Authentication & Access:** App-level Google Sign-In (OAuth 2.0) restricted to a strict single-email allowlist (`ALLOWED_GOOGLE_EMAIL`) with signed `HttpOnly` session cookies.
- **Hero / Daily Overview:**
  - Active date & timezone display (defaults to `Asia/Kuala_Lumpur` / MYT, configurable in settings).
  - Deterministic rule-based daily summary sentence (fast, zero LLM cost/latency).
  - 4 KPI cards: `Due today`, `Overdue`, `Today's events`, `Tasks in next 7 days`.
  - Quick-open deep links to TickTick and Google Calendar, plus a global **Refresh** action and live freshness pill.
- **My Tasks (TickTick — Read-Only):**
  - Pending dated tasks filtered into **Today**, **Overdue**, and **Upcoming (next 7 days)** based on the active timezone.
  - Sorted by due date ascending, then priority (`high > medium > low > none`).
  - Priority indicator dot and pin toggle (`☆` / `★`).
- **My Schedule (Google Calendar — Read-Only):**
  - 8-day rolling agenda (`Today` through `Today + 7 days`) with `←` / `→` controls and clickable 8-day weekstrip with event indicator dots.
  - All-day events visually separated from timed events; multi-day all-day ranges preserved accurately; recurring instances expanded; cancelled events excluded.
  - **In-app Google Calendar picker** (defaults to calendars marked `selected` in Google Calendar; overrides persisted in Firestore).
- **My Top 3 Priorities (Synced Personal Planning Layer):**
  - Pin up to 3 tasks from any task filter.
  - Persisted in Firestore for desktop + mobile sync.
  - Supports **reordering** (up/down) and manual removal.
  - **Auto-clears** a pinned task once it is no longer returned as pending from a successful TickTick sync (i.e., completed or deleted in TickTick).
- **Connected Sources Panel:**
  - Per-source health cards for TickTick and Google Calendar showing connection status (`LIVE`, `STALE`, `AUTH EXPIRED`, `ERROR`, `NOT CONNECTED`), last verified sync timestamp, synced counts, scope, Connect/Reconnect button, and external app link.
- **Visual Design & Mobile PWA:**
  - Faithfully preserves the dark/light aesthetic, typography, layout, and responsive breakpoints of [ref/Personal_Command_Centre.html](ref/Personal_Command_Centre.html), **excluding** the prototype's design annotations sidebar, inline `01–06` badges, static snapshot warning banner, and implementation build notes.
  - Lightweight PWA support (Web App Manifest, `J/` app icons, theme-color meta tags, safe-area insets) for "Add to Home Screen" on mobile.
- **Deployment & CI/CD:**
  - Single-container Node.js + React service on **Google Cloud Run** (`asia-southeast1`), starting on the default `*.run.app` URL.
  - Automated deploy pipeline via **GitHub Actions** on push to `main`.

### Non-Goals for v1 (Kept Extensible for v2+)
- Writing back to TickTick (completing tasks, quick-add, rescheduling).
- Creating or editing Google Calendar events (e.g., time-blocking tasks).
- Additional external sources (Notion, Gmail, habits, weather).
- Undated / Inbox-only TickTick task views.
- Multi-user accounts / tenant management.
- Custom domain mapping (planned as a later Cloud Run mapping step).

---

## 3. System Architecture

```mermaid
flowchart LR
    User["Browser / Mobile PWA"]

    subgraph CR["Cloud Run Service (Node.js + TypeScript)"]
        Static["React + Vite Static Bundle"]
        API["REST API + Auth Middleware"]
        Orchestrator["Dashboard Sync & Cache Service"]
        TTAdapter["TickTick Adapter (TaskProvider)"]
        GCalAdapter["Google Calendar Adapter (CalendarProvider)"]
    end

    User -->|"HTTPS + Session Cookie"| Static
    User -->|"HTTPS + Session Cookie"| API
    API --> Orchestrator
    Orchestrator --> TTAdapter
    Orchestrator --> GCalAdapter

    TTAdapter -->|"OAuth 2.0 Read-Only"| TickTick["TickTick Open API"]
    GCalAdapter -->|"OAuth 2.0 Read-Only"| GCal["Google Calendar API v3"]

    API -->|"Encrypted Tokens, Settings, Pins, Last-Good Cache"| FS["Cloud Firestore (Native Mode)"]
    SM["GCP Secret Manager"] -.->|"Mounted Env Secrets"| CR
```

### Tech Stack
| Layer | Technology | Rationale |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite | Matches prototype notes, fast dev loop, strict typing |
| Styling | Vanilla CSS with CSS Custom Properties | Zero-overhead exact parity with prototype dark/light tokens |
| Backend | Node.js 22 + TypeScript + Fastify (or Express 5) + Zod | Full-stack TypeScript, runtime schema validation for external APIs |
| Database | Cloud Firestore (Native mode) | Free tier easily covers single-user state & cached snapshots |
| Secrets | GCP Secret Manager | Native Cloud Run secret injection; zero secrets in repo or frontend |
| Hosting | Google Cloud Run (`asia-southeast1`) | Low latency to MYT, scales to zero, single container serves UI + API |
| CI/CD | GitHub Actions + Workload Identity Federation | Keyless GCP auth, test + build + deploy on push to `main` |

---

## 4. Repository Structure

```text
personal-cmd-centre/
├── .github/
│   └── workflows/
│       └── deploy.yml              # CI (lint, typecheck, test) + Cloud Run deploy on main
├── ref/
│   └── Personal_Command_Centre.html # Original reference prototype (keep repo private!)
├── shared/
│   └── src/
│       └── types.ts                # Shared DTOs (DashboardResponse, NormalizedTask, NormalizedEvent, etc.)
├── server/
│   ├── src/
│   │   ├── index.ts                # Server entry point (API + static asset serving)
│   │   ├── config.ts               # Validated env config (Zod)
│   │   ├── auth/
│   │   │   ├── session.ts          # Signed HttpOnly cookie session management
│   │   │   ├── googleAuth.ts       # App sign-in OAuth + single-email allowlist check
│   │   │   └── middleware.ts       # requireAuth + CSRF origin check
│   │   ├── crypto/
│   │   │   └── tokens.ts           # AES-256-GCM encrypt/decrypt for stored OAuth tokens
│   │   ├── db/
│   │   │   ├── firestore.ts        # Firestore client initialization
│   │   │   └── repositories.ts     # Settings, Priorities, Integrations, Cache repos
│   │   ├── adapters/
│   │   │   ├── types.ts            # Extensible SourceAdapter / TaskProvider / CalendarProvider interfaces
│   │   │   ├── ticktick.ts         # TickTick OAuth + Open API read adapter
│   │   │   └── googleCalendar.ts   # Google Calendar OAuth + v3 read adapter
│   │   ├── services/
│   │   │   ├── dashboard.ts        # Smart refresh (5-min stale TTL), parallel fetch, cache fallback
│   │   │   ├── heroSummary.ts      # Deterministic rule-based Hero summary generator
│   │   │   └── priorities.ts       # Pin cap (3), reordering, auto-clear reconciliation
│   │   └── routes/
│   │       ├── auth.ts             # /auth/google/*, /auth/ticktick/*, /auth/logout
│   │       ├── dashboard.ts        # GET /api/dashboard, POST /api/dashboard/refresh
│   │       ├── priorities.ts       # PUT /api/priorities (pin, unpin, reorder)
│   │       ├── calendars.ts        # GET /api/calendars, PUT /api/calendars/selection
│   │       └── settings.ts         # GET/PATCH /api/settings (timezone)
│   └── package.json
├── client/
│   ├── public/
│   │   ├── manifest.webmanifest    # PWA manifest
│   │   └── icons/                  # 192x192, 512x512, apple-touch-icon (J/ mark)
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── styles/
│   │   │   ├── tokens.css          # Exact dark/light CSS variables from prototype
│   │   │   └── layout.css          # Responsive grid, panel, mobile, print styles
│   │   ├── api/
│   │   │   └── client.ts           # Typed fetch wrapper with credentials + error handling
│   │   ├── components/
│   │   │   ├── Header.tsx          # Brand (J/), Refresh button, Settings trigger, Theme toggle
│   │   │   ├── HeroPanel.tsx       # Date, rule-based summary, 4 KPI stats, external links
│   │   │   ├── TasksPanel.tsx      # Today/Overdue/Upcoming tabs, priority dots, star pin
│   │   │   ├── SchedulePanel.tsx   # 8-day weekstrip, prev/next, all-day & timed events
│   │   │   ├── PrioritiesPanel.tsx # Top 3 list with up/down reorder & remove controls
│   │   │   ├── SourcesPanel.tsx    # Per-source health, freshness, Connect/Reconnect
│   │   │   ├── SettingsModal.tsx   # Google Calendar picker + Timezone selector
│   │   │   └── LoginView.tsx       # Private sign-in screen when unauthenticated
│   │   └── utils/
│   │       └── dates.ts            # Timezone-safe formatting helpers
│   ├── index.html                  # Includes zero-flash theme init script & PWA meta tags
│   └── package.json
├── Dockerfile                      # Multi-stage build (client + server -> minimal Node runtime)
├── .dockerignore
├── .gitignore
├── package.json                    # npm/pnpm workspaces root scripts
└── plan.md
```

---

## 5. Data Models & Firestore Schema

Single-user workspace keyed under `users/{userId}` (using the verified Google `sub` ID).

### 5.1 Firestore Documents

1. **`users/{userId}/meta/settings`**
   ```ts
   interface UserSettings {
     email: string;
     timezone: string;                  // Default: "Asia/Kuala_Lumpur"
     selectedCalendarIds: string[] | null; // null = default to Google's selected=true calendars
     updatedAt: string;                 // ISO 8601
   }
   ```

2. **`users/{userId}/meta/priorities`**
   ```ts
   interface PinnedPriority {
     taskId: string;                    // Source task ID (namespaced e.g. "ticktick:<id>")
     provider: "ticktick";
     pinnedAt: string;                  // ISO 8601
     // Cached display fallback if TickTick is temporarily unreachable:
     snapshot: {
       title: string;
       dueDate: string;                 // YYYY-MM-DD in active timezone
       dueTime?: string;                // e.g. "7:00 PM"
       priority: "high" | "medium" | "low" | "none";
     };
   }

   interface PrioritiesDoc {
     items: PinnedPriority[];           // Max length 3; array order = priority rank 01..03
     lastAutoCleared?: Array<{
       taskId: string;
       title: string;
       clearedAt: string;
     }>;
     updatedAt: string;
   }
   ```

3. **`users/{userId}/integrations/{provider}`** (`provider` ∈ `"ticktick" | "google_calendar"`)
   ```ts
   interface IntegrationDoc {
     provider: string;
     connected: boolean;
     scopes: string[];
     encryptedAccessToken: string;      // AES-256-GCM ciphertext (iv:tag:data)
     encryptedRefreshToken?: string;    // AES-256-GCM ciphertext (if issued)
     tokenExpiresAt?: string;           // ISO 8601
     status: "live" | "stale" | "auth_expired" | "error" | "disconnected";
     lastSuccessAt?: string;            // ISO 8601
     lastAttemptAt?: string;            // ISO 8601
     lastError?: string;                // Sanitized error summary (no tokens/secrets)
   }
   ```

4. **`users/{userId}/cache/{provider}`**
   ```ts
   interface SourceCacheDoc<T> {
     provider: string;
     fetchedAt: string;                 // ISO 8601
     timezone: string;                  // Timezone used when bucketing
     meta: {
       itemCount: number;
       calendarsChecked?: number;
       windowStart?: string;            // YYYY-MM-DD
       windowEnd?: string;              // YYYY-MM-DD
     };
     data: T;                           // NormalizedTask[] or { calendars, events }
   }
   ```

### 5.2 Shared Normalized DTOs (`shared/src/types.ts`)

```ts
export type TaskPriority = "high" | "medium" | "low" | "none";

export interface NormalizedTask {
  id: string;                          // e.g. "ticktick:65a..."
  sourceId: string;
  provider: "ticktick";
  title: string;
  projectName?: string;
  dueDate: string;                     // YYYY-MM-DD in active timezone
  dueTime?: string;                    // Formatted time if timed, omitted if all-day/date-only
  isAllDay: boolean;
  priority: TaskPriority;
  bucket: "overdue" | "today" | "upcoming";
}

export interface NormalizedCalendar {
  id: string;
  summary: string;
  primary: boolean;
  googleSelected: boolean;             // Google Calendar's own `selected` flag
  included: boolean;                   // Effective selection in Command Centre
  backgroundColor?: string;
}

export interface NormalizedEvent {
  id: string;
  provider: "google_calendar";
  title: string;
  calendarId: string;
  calendarName: string;
  allDay: boolean;
  date: string;                        // YYYY-MM-DD (start date)
  exclusiveEnd?: string;               // YYYY-MM-DD (all-day events only)
  startTime?: string;                  // e.g. "9:00 PM" (timed events)
  endTime?: string;                    // e.g. "10:00 PM" (timed events)
  startIso: string;                    // For accurate sorting
}

export interface SourceHealth {
  provider: "ticktick" | "google_calendar";
  label: string;
  status: "live" | "stale" | "auth_expired" | "error" | "disconnected";
  connected: boolean;
  scopeLabel: string;                  // "Read-only"
  lastSuccessAt: string | null;
  summaryLine: string;                 // e.g. "12 pending dated tasks through 6 Jan"
  errorMessage?: string;
  manageUrl: string;
}
```

---

## 6. API Contract

All `/api/*` endpoints require an authenticated session cookie; state-changing endpoints (`POST`/`PUT`/`PATCH`/`DELETE`) also enforce CSRF Origin/Referer validation.

| Endpoint | Method | Purpose |
|---|---|---|
| `/auth/me` | `GET` | Returns current authenticated user summary or `401` |
| `/auth/google/login` | `GET` | Starts Google Sign-In OAuth flow (`openid email profile`, PKCE + `state`) |
| `/auth/google/callback` | `GET` | Verifies email against `ALLOWED_GOOGLE_EMAIL`, sets signed `HttpOnly` session cookie |
| `/auth/google/calendar/connect` | `GET` | Starts Google Calendar read-only OAuth (`calendar.readonly`, `access_type=offline`, `prompt=consent`) |
| `/auth/google/calendar/callback` | `GET` | Stores encrypted Google Calendar tokens in Firestore, triggers initial sync |
| `/auth/ticktick/connect` | `GET` | Starts TickTick OAuth 2.0 flow (`tasks:read`) |
| `/auth/ticktick/callback` | `GET` | Stores encrypted TickTick tokens in Firestore, triggers initial sync |
| `/auth/logout` | `POST` | Clears session cookie |
| `/api/dashboard` | `GET` | **Smart refresh:** returns cached data immediately; if any connected source is stale (`> 5 min`), returns `stale: true` so the client triggers background refresh (or optionally `?refresh=if_stale`) |
| `/api/dashboard/refresh` | `POST` | Forces live fetch from TickTick & Google Calendar in parallel (`Promise.allSettled`), updates cache, reconciles Top 3 priorities, returns updated dashboard payload. Rate-limited (e.g., 10s cooldown) |
| `/api/priorities` | `PUT` | Replaces ordered Top 3 pinned task IDs (validated: unique, max 3) |
| `/api/calendars` | `GET` | Lists available Google Calendars with current `included` state |
| `/api/calendars/selection` | `PUT` | Saves `selectedCalendarIds` (`string[] | null`) and refreshes calendar cache |
| `/api/settings` | `GET` / `PATCH` | Reads or updates `timezone` (validated IANA timezone string) |
| `/healthz` | `GET` | Unauthenticated Cloud Run liveness probe (`{ ok: true }`) |

### Smart Refresh Flow (Fast Load + Fresh Data)
1. Client loads `/` and calls `GET /api/dashboard`.
2. Backend reads last-good snapshots from Firestore and responds immediately (~50–150ms), along with `needsRefresh: true` if any connected source's `fetchedAt` is older than **5 minutes** (or missing).
3. Client renders immediately (no blank loading screen on warm visits).
4. If `needsRefresh === true`, client automatically calls `POST /api/dashboard/refresh` in the background while showing a subtle syncing indicator on the Refresh button, then seamlessly updates state.
5. Clicking **Refresh** manually calls `POST /api/dashboard/refresh` at any time.
6. If one provider fails during refresh (network error, rate limit, expired token), the other provider still succeeds; the failed provider keeps serving its last-good cached data while marking its status `stale` / `error` / `auth_expired`.

---

## 7. Integration Adapters & Data Normalization

### 7.1 Extensible Adapter Interfaces (`server/src/adapters/types.ts`)
Designed so v2 write actions or additional sources (Notion, Gmail, habits) plug in cleanly without changing core orchestration:

```ts
export interface SourceCapabilities {
  canRead: true;
  canWrite: boolean; // false for all v1 adapters
}

export interface TaskProviderAdapter {
  readonly providerId: string;
  readonly capabilities: SourceCapabilities;
  fetchPendingTasks(ctx: AdapterContext): Promise<NormalizedTask[]>;
  // v2 optional hooks:
  // completeTask?(ctx: AdapterContext, sourceId: string): Promise<void>;
  // createTask?(ctx: AdapterContext, input: CreateTaskInput): Promise<NormalizedTask>;
}

export interface CalendarProviderAdapter {
  readonly providerId: string;
  readonly capabilities: SourceCapabilities;
  listCalendars(ctx: AdapterContext): Promise<NormalizedCalendar[]>;
  fetchEvents(ctx: AdapterContext, window: DateWindow, calendarIds: string[]): Promise<NormalizedEvent[]>;
  // v2 optional hooks:
  // createTimeBlock?(ctx: AdapterContext, input: TimeBlockInput): Promise<NormalizedEvent>;
}
```

### 7.2 TickTick Adapter (`server/src/adapters/ticktick.ts`)
- **Auth:** Standard TickTick Open API OAuth 2.0 (`https://ticktick.com/oauth/authorize`, `https://ticktick.com/oauth/token`), read-only scope `tasks:read`.
- **Endpoints to verify during setup:** Official Open API v1 (`https://api.ticktick.com/open/v1/project` and `/open/v1/project/{projectId}/data`, plus inbox project handling if supported in the developer portal). Strictly avoid undocumented/private web APIs.
- **Normalization rules:**
  - Include only incomplete tasks (`status === 0`) that have a `dueDate`.
  - Convert `dueDate` into the user's configured timezone (`Asia/Kuala_Lumpur` by default) to determine `YYYY-MM-DD`.
  - Respect `isAllDay` flag (omit time display when all-day; format local time e.g. `7:00 PM` when timed).
  - Map TickTick priority integers: `5 -> high`, `3 -> medium`, `1 -> low`, `0/other -> none`.
  - Bucket relative to `today` in active timezone:
    - `dueDate < today` → `overdue`
    - `dueDate === today` → `today`
    - `today < dueDate <= today + 7 days` → `upcoming`
    - Tasks beyond `today + 7 days` are excluded from the v1 dashboard window.
  - Handle HTTP `401` / `403` by updating integration status to `auth_expired` without wiping cached tasks.

### 7.3 Google Calendar Adapter (`server/src/adapters/googleCalendar.ts`)
- **Auth:** Google OAuth 2.0 with `https://www.googleapis.com/auth/calendar.readonly`, `access_type=offline`, and automatic access-token refresh using the encrypted refresh token. Handle `invalid_grant` by marking status `auth_expired`.
- **API calls:**
  1. `calendarList.list` — retrieve user's calendars. Active calendars = user's saved `selectedCalendarIds` (if configured) or calendars where `selected === true`.
  2. `events.list` per active calendar in parallel with:
     - `timeMin`: start of `today` (`00:00:00`) in active timezone (RFC 3339).
     - `timeMax`: end of `today + 7 days` (`23:59:59`) in active timezone (RFC 3339).
     - `singleEvents=true`, `orderBy=startTime`, `showDeleted=false`.
- **Normalization rules:**
  - Exclude events where `status === 'cancelled'`.
  - **All-day events** (`start.date` present): keep raw `YYYY-MM-DD` `date` and `exclusiveEnd` (`end.date`) without timezone shifting, matching the prototype's `date <= d && exclusiveEnd > d` check.
  - **Timed events** (`start.dateTime` present): convert to active timezone for `date`, `startTime`, and `endTime`; sort chronologically after all-day events for a given day.

### 7.4 Deterministic Rule-Based Hero Summary (`server/src/services/heroSummary.ts`)
Generates a concise, human-readable line similar to the prototype:
- Combines today's event count (noting morning/afternoon/evening timing when 1 event), today's due task count, overdue count, and whether Top 3 priorities are already set.
- Example outputs:
  - *"1 evening appointment and 1 task due today. Review 7 overdue items, then pin up to three priorities."*
  - *"Clear calendar today with 2 tasks due. Your top 3 priorities are locked in."*
  - *"TickTick needs reconnection—showing your last synced snapshot alongside today's 2 calendar events."*

### 7.5 Top 3 Priorities Reconciliation (`server/src/services/priorities.ts`)
- Runs **only after a successful live TickTick sync** (never on a failed/stale sync, so temporary errors don't wipe pins).
- Checks each pinned `taskId` against the full set of pending TickTick tasks returned (not just the 7-day window, in case a user rescheduled a pinned task further out—if it's still pending, update its cached `snapshot` due date/title; if it's no longer pending, auto-remove it and record a transient `lastAutoCleared` notice).

---

## 8. Security, Privacy & Threat Model

1. **Single-user lockdown:**
   - Every `/api/*` request validates a server-side signed `HttpOnly`, `Secure`, `SameSite=Lax` cookie tied to `ALLOWED_GOOGLE_EMAIL`.
   - Any Google account not matching `ALLOWED_GOOGLE_EMAIL` is immediately rejected at `/auth/google/callback` with `403 Forbidden`.
2. **OAuth hardening:**
   - Per-request cryptographic `state` nonce (stored in short-lived signed `HttpOnly` cookie) + PKCE (`code_verifier` / `code_challenge`) for Google OAuth.
   - Strict `redirect_uri` allowlist matching the deployed Cloud Run URL.
3. **Token protection at rest:**
   - TickTick & Google refresh/access tokens are encrypted with **AES-256-GCM** using a 32-byte `TOKEN_ENCRYPTION_KEY` from GCP Secret Manager before writing to Firestore.
   - Tokens are **never** sent to the frontend, logged, or included in error responses.
4. **CSRF & HTTP security headers:**
   - Check `Origin` / `Referer` on all non-GET requests.
   - Set `Helmet` / security headers: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
   - `Cache-Control: no-store` on `/api/*` and `/auth/*` responses so sensitive personal schedule/task data is never cached by proxies.
5. **Repo privacy note:**
   - [ref/Personal_Command_Centre.html](ref/Personal_Command_Centre.html) contains real personal task/event titles from the snapshot. Keep the GitHub repository **private**, and remove or scrub `ref/Personal_Command_Centre.html` if the repo is ever shared.

---

## 9. Frontend Architecture, Design System & PWA

- **Visual Parity:** Port all CSS custom properties from [ref/Personal_Command_Centre.html](ref/Personal_Command_Centre.html) (`--bg`, `--surface`, `--surface2`, `--inset`, `--border`, `--text`, `--muted`, `--accent`, `--violet`, `--danger`, `--amber`, dark/light themes, typography, radii, shadows, responsive breakpoints at `1100px` and `760px`, and `prefers-reduced-motion` support).
- **Production Cleanup:** Omit `.annotations`, `.mark`, `.build-note`, and the static snapshot `.notice` banner. Replace the static `SNAPSHOT · 30 DEC` pill with a dynamic sync status pill (`LIVE · 4:41 PM` / `SYNCING…` / `STALE`) and add a compact **Refresh** button + **Settings** button in the header.
- **Accessibility:** Maintain `role="switch"`, `aria-pressed`, `aria-live="polite"` status announcements (for pin limits, reordering, auto-cleared pins, and refresh feedback), 44px minimum touch targets on mobile, and `:focus-visible` outlines.
- **Top 3 Priorities UX:** Each pinned row displays rank (`01`–`03`), title, due metadata, move up (`↑`), move down (`↓`), and remove (`×`) buttons, with optimistic UI updates and rollback on error.
- **Settings Modal:** Lightweight accessible modal containing:
  - **Google Calendars:** Checkboxes for each calendar returned by `calendarList.list`, plus a "Reset to Google defaults" button.
  - **Timezone:** Dropdown of common IANA timezones (default `Asia/Kuala_Lumpur`).
- **PWA Setup:**
  - `client/public/manifest.webmanifest` (`display: "standalone"`, `name: "Personal Command Centre"`, `short_name: "Command"`, matching `#0b1017` dark background/theme color).
  - Vector-derived PNG icons (`192x192`, `512x512`, Apple touch icon) featuring the `J/` monogram.
  - No aggressive offline service-worker caching of `/api/*` (keep API network-first / no-store so auth & freshness remain truthful).

---

## 10. External Setup Checklists

### 10.1 Google Cloud Project (GCP)
- [ ] Create (or select) a GCP project (e.g., `personal-cmd-centre`) and link billing (Cloud Run, Firestore, and Secret Manager all stay within or near free tier for single-user traffic).
- [ ] Enable required APIs:
  - Cloud Run Admin API (`run.googleapis.com`)
  - Artifact Registry API (`artifactregistry.googleapis.com`)
  - Cloud Firestore API (`firestore.googleapis.com`)
  - Secret Manager API (`secretmanager.googleapis.com`)
  - Google Calendar API (`calendar-json.googleapis.com`)
- [ ] Create a **Firestore (Native mode)** database in `asia-southeast1` (Singapore).
- [ ] Create an **Artifact Registry** Docker repository in `asia-southeast1` (e.g., `personal-cmd-centre`).
- [ ] Create a dedicated Cloud Run runtime **Service Account** with least-privilege roles:
  - `roles/datastore.user` (Firestore read/write)
  - `roles/secretmanager.secretAccessor` (Secret Manager read)

### 10.2 Google OAuth 2.0 Credentials
- [ ] Configure the **Google Auth Platform / OAuth Consent Screen**:
  - User Type: **External** (kept in **Testing** mode, which is free and avoids verification).
  - Add your own Google email under **Test users** (note: in Testing mode, refresh tokens expire after 7 days unless the app is published or uses Workspace Internal; we'll note this behavior and ensure one-click Reconnect is smooth—or discuss publishing later if desired).
  - Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/calendar.readonly`.
- [ ] Create an **OAuth 2.0 Client ID** (Web application):
  - Authorized JavaScript origins: `http://localhost:5173`, `https://<your-cloud-run-url>`
  - Authorized redirect URIs:
    - `http://localhost:3000/auth/google/callback`
    - `http://localhost:3000/auth/google/calendar/callback`
    - `https://<your-cloud-run-url>/auth/google/callback`
    - `https://<your-cloud-run-url>/auth/google/calendar/callback`
- [ ] Save `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into GCP Secret Manager (and local `.env` for dev).

### 10.3 TickTick Developer Portal
- [ ] Sign in to [developer.ticktick.com](https://developer.ticktick.com/) and register a new app (e.g., `Personal Command Centre`).
- [ ] Set OAuth Redirect URLs:
  - `http://localhost:3000/auth/ticktick/callback`
  - `https://<your-cloud-run-url>/auth/ticktick/callback`
- [ ] Confirm available read-only scopes (`tasks:read`) and verify exact endpoints for fetching all active projects and Inbox tasks in the official API docs.
- [ ] Save `TICKTICK_CLIENT_ID` and `TICKTICK_CLIENT_SECRET` into GCP Secret Manager (and local `.env` for dev).

### 10.4 App Secrets & GitHub Actions CI/CD
- [ ] Generate cryptographically random secrets and store in GCP Secret Manager:
  - `SESSION_SECRET` (32+ bytes hex)
  - `TOKEN_ENCRYPTION_KEY` (32 bytes base64/hex for AES-256-GCM)
- [ ] Set up **Workload Identity Federation (WIF)** between GitHub and GCP (no long-lived JSON keys):
  - Create Workload Identity Pool + GitHub OIDC Provider restricted to your private repo.
  - Grant deploy service account `roles/run.admin`, `roles/artifactregistry.writer`, and `roles/iam.serviceAccountUser` on the Cloud Run runtime service account.
- [ ] Add GitHub repository variables/secrets (`GCP_PROJECT_ID`, `GCP_REGION`, `WIF_PROVIDER`, `WIF_SERVICE_ACCOUNT`, `ALLOWED_GOOGLE_EMAIL`, `APP_BASE_URL`).

---

## 11. Phased Implementation Roadmap

### Phase 1: Project Scaffolding & Design System Parity
- Initialize TypeScript workspace (`shared/`, `server/`, `client/`) with strict `tsconfig`, ESLint/Prettier, and Vitest.
- Port the exact visual design tokens, layout, light/dark toggle, and responsive CSS from [ref/Personal_Command_Centre.html](ref/Personal_Command_Centre.html) into React components backed by typed mock data.
- Add PWA manifest, icons, and zero-flash theme initialization.
- **Done when:** Local dev server renders the full production-style UI (without annotations/build notes) matching the prototype across desktop and mobile viewports.

### Phase 2: Backend Core, Auth, Crypto & Firestore
- Build the Node/TypeScript API server with `/healthz`, Zod env validation, security headers, and static asset serving for `client/dist`.
- Implement Google Sign-In OAuth (`openid email profile`), `ALLOWED_GOOGLE_EMAIL` gate, signed `HttpOnly` session cookies, and CSRF origin checks.
- Implement AES-256-GCM token encryption and Firestore repositories (`settings`, `priorities`, `integrations`, `cache`).
- Build the `LoginView` and authenticated app shell.
- **Done when:** You can sign in locally with your Google account, unauthorized Google accounts get `403`, and settings/priorities persist in Firestore (or Firestore emulator).

### Phase 3: Google Calendar Read-Only Integration
- Implement `/auth/google/calendar/connect` & `/callback` with `calendar.readonly` and offline refresh token storage.
- Implement `googleCalendar.ts` adapter (`calendarList.list`, `events.list`, recurring expansion, all-day preservation, timezone conversion, cancelled event exclusion).
- Wire `/api/calendars` and `/api/calendars/selection` + the in-app **Settings Modal** calendar picker and timezone selector.
- **Done when:** Real Google Calendar events render accurately in MYT across the 8-day weekstrip, and toggling calendars updates the schedule immediately.

### Phase 4: TickTick Read-Only Integration & Top 3 Reconciliation
- Implement `/auth/ticktick/connect` & `/callback` (`tasks:read`).
- Implement `ticktick.ts` adapter (project/task retrieval, priority mapping, MYT date bucketing into `Overdue`, `Today`, `Upcoming 7d`).
- Wire `dashboard.ts` smart refresh (5-min stale TTL, `Promise.allSettled`, last-good cache fallback, per-source health reporting) and deterministic `heroSummary.ts`.
- Implement Top 3 Priorities pinning, up/down reordering, and automatic clearing when a pinned task is completed in TickTick.
- **Done when:** Both TickTick and Google Calendar sync live, partial failures degrade gracefully to cached data with clear status badges, and Top 3 pins sync across browsers and auto-clear on completion.

### Phase 5: Containerization, Cloud Run Deploy & CI/CD
- Create multi-stage `Dockerfile` and verify local container build & run.
- Configure `.github/workflows/deploy.yml` (typecheck → unit/integration tests → Docker build/push → Cloud Run deploy with Secret Manager bindings).
- Update OAuth redirect URIs with the live `*.run.app` URL and perform end-to-end verification on desktop and mobile PWA ("Add to Home Screen").
- **Done when:** Pushing to `main` deploys cleanly to Cloud Run, and the live app works end-to-end on both desktop and phone.

---

## 12. Testing & Verification Strategy

- **Unit Tests (Vitest):**
  - TickTick normalization & timezone edge cases (e.g., midnight MYT boundary, overdue vs today vs upcoming+7d, priority mapping, undated task exclusion).
  - Google Calendar normalization (multi-day all-day events, exclusive end dates, timed events crossing midnight, cancelled events excluded).
  - Top 3 Priorities rules (max 3 cap, reorder bounds, auto-clear on successful sync vs. preservation on failed sync).
  - Deterministic Hero summary phrasing across edge cases (0 tasks/0 events, overdue only, disconnected source).
  - AES-256-GCM token encryption/decryption roundtrip and tampered-ciphertext rejection.
- **API & Auth Integration Tests:**
  - Unauthenticated requests to `/api/*` return `401`.
  - Non-allowlisted Google email returns `403`.
  - Partial failure test: TickTick returns `401` while Google Calendar succeeds → response keeps cached TickTick tasks, marks TickTick `auth_expired`, and shows live Google Calendar data.
- **Manual End-to-End Verification Checklist:**
  - Light/dark mode toggle persists across reloads with no theme flash.
  - Responsive layout & touch targets checked on mobile viewport + installed mobile PWA.
  - Confirm zero secrets or tokens appear in browser network responses, HTML source, or client bundle.
