---
name: verify-and-test
description: Runs the full verification pipeline (build, typecheck, lint, and Vitest) across all workspaces. Use before finalizing any code change or when verifying a fix.
---

# Verify and Test

Run the repository's full verification suite in order so build artifacts (especially `@pcc/shared`) are up to date before typechecking and testing.

## Steps
1. **Build all workspaces:**
   ```bash
   npm run build
   ```
2. **Run strict TypeScript checks:**
   ```bash
   npm run typecheck
   ```
3. **Run ESLint:**
   ```bash
   npm run lint
   ```
4. **Run the Vitest test suite:**
   ```bash
   npm test
   ```

## Handling Failures
- Fix all reported build, type, lint, or test errors before re-running.
- If formatting issues are flagged, run `npm run format` and re-check `npm run lint`.
- Report the exact command results and any remaining issues clearly.
