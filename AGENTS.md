# AGENTS.md

Instructions for AI coding agents working in **Personal Command Centre** (`personal-cmd-centre`).

## Project Overview
A private, read-only daily Personal OS dashboard combining **TickTick** tasks and **Google Calendar** schedules, deployed as a single Node.js container on **Google Cloud Run** (Always Free tier).

- **Runtime & Package Manager:** Node.js 22+, `npm` (npm workspaces: `shared`, `server`, `client`)
- **Stack:** React 19 + Vite (`client`), Express + Zod + Helmet (`server`), Shared TypeScript DTOs (`shared`), Cloud Firestore or in-memory store (`STORE_MODE=memory`), Vitest

## Repository Map
- `shared/` (`@pcc/shared`): Isomorphic TypeScript DTOs shared by `server` and `client`.
- `server/` (`@pcc/server`): Express API, OAuth 2.0 + PKCE, AES-256-GCM token encryption, read-only adapters (`src/adapters/`), Firestore/memory repos (`src/db/`), routes (`src/routes/`), sync services (`src/services/`).
- `client/` (`@pcc/client`): React 19 + Vite SPA, CSS custom properties (dark/light theme), PWA manifest.
- `Dockerfile` & `cloudbuild.yaml`: Multi-stage `node:22-alpine` build and Cloud Run deployment pipeline.
- `plan.md`: Architecture notes and phased roadmap.

## Commands
```bash
# Install dependencies
npm install

# Local development (run in separate terminals)
npm run dev:server   # Express API at http://localhost:3000
npm run dev          # Vite UI at http://localhost:5173 (proxies /api and /auth)

# Verification (run before finalizing changes)
npm run build        # Build shared -> server -> client
npm run typecheck    # Strict TypeScript checks across all workspaces
npm run lint         # ESLint across repository
npm run format       # Prettier formatting
npm test             # Vitest unit & integration tests
```

## Core Guardrails
1. **Security & Privacy:**
   - Never commit `.env` files, credentials, or keys.
   - Never expose TickTick or Google OAuth tokens to the browser; tokens must remain AES-256-GCM encrypted at rest in Firestore.
   - Preserve single-user `ALLOWED_GOOGLE_EMAIL` allowlist, signed `HttpOnly` session cookies, CSRF `Origin`/`Referer` checks, and `Cache-Control: no-store` on `/api/*` and `/auth/*`.
2. **Read-Only External Integrations:** Keep TickTick (`tasks:read`) and Google Calendar (`calendar.readonly`) adapters strictly read-only unless explicitly implementing an opted-in v2+ write feature.
3. **Honest Error Handling:** Maintain `Promise.allSettled` parallel syncing and fall back to last-good cached data rather than faking empty lists on upstream failure.
4. **Local Testing:** Use `STORE_MODE=memory` for local runs without Firestore.
5. **Always Free Tier:** Do not introduce changes that break Cloud Run (`min-instances=0`, `max-instances=1`), increase Secret Manager active versions beyond 6, or add paid GCP services.

## Additional Context
- Scoped rules for `server/`, `client/`, and `shared/` live in `.agents/rules/`.
- Pull request review guidelines live in `.agents/rules/pr-review.md`.
- Reusable workflows live in `.agents/skills/` (e.g., `verify-and-test`).
