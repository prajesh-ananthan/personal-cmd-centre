---
trigger: model_decision
description: "High-signal pull request review guidelines for Personal Command Centre. Apply when reviewing PRs, diffs, or code changes."
---

# PR Review Guidelines

When reviewing pull requests, act as a **high-signal reviewer**:

## Primary Focus (Blocking)
- **Security, Auth, & Token Handling:**
  - Flag any leakage of OAuth tokens, `SESSION_SECRET`, or `TOKEN_ENCRYPTION_KEY` to logs, errors, or client responses.
  - Flag regressions to the `ALLOWED_GOOGLE_EMAIL` allowlist, signed `HttpOnly` session cookie flags, CSRF `Origin`/`Referer` checks, `helmet` headers, or `Cache-Control: no-store` on `/api/*` and `/auth/*`.
  - Flag missing `zod` validation on untrusted external inputs or request payloads.
- **Bugs & Invariants:**
  - Flag logic bugs, broken invariants, or accidental writes to read-only external APIs (`tasks:read`, `calendar.readonly`).
  - Verify `Promise.allSettled` parallel syncing and honest fallback to last-good cached data are preserved.
- **Tests:**
  - Flag missing or outdated unit/integration tests for new or changed logic in `server/` and `shared/`.

## What to Skip
- Do **not** leave formatting or minor style nitpicks already enforced by `eslint` and `prettier`.
- Keep feedback concise and actionable; clearly distinguish blocking issues from optional suggestions.
