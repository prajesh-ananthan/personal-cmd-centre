---
trigger: glob
globs: "client/**/*.ts, client/**/*.tsx, client/**/*.css"
description: "Frontend conventions for @pcc/client (React 19, TypeScript, Vite, CSS custom properties, PWA)."
---

# Client Rules (`@pcc/client`)

- **TypeScript & React 19:** Keep strict TypeScript types; avoid `any`. Import API DTOs from `@pcc/shared`.
- **Styling & Theming:**
  - Use existing CSS custom properties so both dark and light themes remain consistent and zero-flash theme initialization is preserved.
  - Maintain responsive mobile PWA layout and print styles.
- **API & Auth Boundaries:**
  - Communicate with the backend via relative `/api/*` and `/auth/*` paths (proxied by Vite in dev, served by Express in production).
  - Never expect or store OAuth tokens in `localStorage`, `sessionStorage`, or client state; rely on `HttpOnly` session cookies.
- **Honest UI States:** Surface stale-data indicators and per-source sync errors clearly instead of rendering empty states as if there were no tasks/events.
