---
trigger: glob
globs: "shared/**/*.ts"
description: "Conventions for @pcc/shared isomorphic TypeScript DTOs."
---

# Shared Rules (`@pcc/shared`)

- **Isomorphic Only:** Keep `@pcc/shared` free of Node.js-only or browser-only APIs and runtime dependencies.
- **Cross-Workspace Impact:** Any change to exported types or contracts in `shared/` must be verified by running `npm run build` and `npm run typecheck` across all workspaces (`shared`, `server`, and `client`).
