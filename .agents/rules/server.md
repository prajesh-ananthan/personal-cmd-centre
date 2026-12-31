---
trigger: glob
globs: "server/**/*.ts"
description: "Backend conventions and security guardrails for @pcc/server (Express, Node.js 22, Zod, Firestore)."
---

# Server Rules (`@pcc/server`)

- **Validation:** Validate all external inputs and request payloads with `zod`.
- **Auth & Security:**
  - Never log or return raw OAuth access/refresh tokens, `SESSION_SECRET`, or `TOKEN_ENCRYPTION_KEY`.
  - Encrypt all stored OAuth tokens via `src/crypto/` (AES-256-GCM) before persisting.
  - Keep `helmet` security headers, `Cache-Control: no-store` on `/api/*` and `/auth/*`, and CSRF `Origin`/`Referer` checks intact on state-changing routes.
- **Storage Abstraction:** Implement data access through `src/db/` repository interfaces so both Cloud Firestore (`STORE_MODE=firestore`) and the local in-memory store (`STORE_MODE=memory`) stay in sync.
- **External Adapters (`src/adapters/`):**
  - Keep external API calls read-only unless explicitly requested.
  - Use `Promise.allSettled` in sync orchestrators so a failure in one provider does not break the other.
- **Shared Types:** Import API request/response DTOs from `@pcc/shared` rather than duplicating types.
