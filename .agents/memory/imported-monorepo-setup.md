---
name: Imported monorepo setup
description: Durable setup constraints for imported pnpm workspaces with Replit-managed artifact workflows and PostgreSQL.
---

Imported pnpm monorepos can arrive with a valid lockfile but no `node_modules`, causing every managed artifact workflow to fail with missing binaries. Their development PostgreSQL database may also be provisioned but have no tables yet.

**Why:** Workflow startup and browser smoke tests are misleading until dependencies are installed and the repository's existing Drizzle schema is applied to the development database.

**How to apply:** Install from the lockfile without restructuring the workspace, run the repository's existing database schema push for development, restart managed artifact workflows, then run typecheck, API health, and visual preview checks. For standalone Vite builds, pass the managed `PORT` and `BASE_PATH` values because the imported configs require them. Keep runtime customer-import backups ignored and out of source control because they can contain personal data.