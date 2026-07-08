---
name: API server stale dist after route edits
description: Why newly added Express routes 404 with "Cannot POST/GET" even though the source code looks correct
---

The api-server dev workflow runs `build && start` (esbuild bundles `src` into `dist/index.mjs`) only when the workflow process (re)starts. Editing route files in `src/routes/*.ts` while the workflow is already running does NOT hot-reload the bundle — the running process keeps serving the old `dist` output.

**Why:** Spent time debugging "Cannot POST /api/admin/verify-password" / "Cannot GET /api/admin/customers/export" even though the routes were clearly present in `admin.ts` and typechecked fine — the mounted router just hadn't been rebuilt since the last workflow start.

**How to apply:** After adding/editing backend routes, restart the `api-server` workflow before curl-testing or verifying via the UI. A quick sanity check is `grep -c "<route-fragment>" artifacts/api-server/dist/index.mjs` to confirm the bundle actually contains the new code before assuming a logic bug.
