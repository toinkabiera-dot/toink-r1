# R1 Loyalty

A fuel-station loyalty system: staff use the Mobile Web app at each station to scan/enroll customers and record fuel purchases for points, while HQ uses the Admin Web app to manage stations, customers, and analytics network-wide.

## Run & Operate

Workflows (managed by Replit — restart via the workflow panel or `WorkflowsRestart`):
- `artifacts/api-server: API Server` — Express API, binds to `$PORT`
- `artifacts/admin: web` — HQ Admin Web (Vite dev server), preview at `/admin/`
- `artifacts/mobile: web` — Station Mobile Web (Vite dev server), preview at `/`
- `artifacts/customer: web` — Customer Web (Vite dev server), preview at `/customer/`

Other useful commands:
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter db run push` — push DB schema changes to dev database (drizzle-kit push)

Environment:
- `DATABASE_URL` — runtime-managed by Replit (PostgreSQL, auto-provisioned; do not set manually)
- `SESSION_SECRET` — secret, already set
- `UNISMS_API_KEY` — secret needed for SMS redemption flows (set via Replit Secrets)
- `SMS_PIN_EXPIRE_MIN` / `UNISOFTSMS_SENDER_ID` — shared env vars, already set

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/admin` — HQ Admin Web (React + Vite, served at `/admin/`): Dashboard, Stations, Customers, Analytics, Settings.
- `artifacts/mobile` — Station Mobile Web (React + Vite, served at `/`): staff login/PIN, scan, earn/redeem, customer lookup.
- `artifacts/api-server` — Express API, all routes under `/api`. Admin-only routes live in `src/routes/admin.ts`.
- `lib/db` — Drizzle schema (`src/schema/index.ts`) — source of truth for `stations`, `customers`, `staff`, `transactions` tables.
- `lib/api-spec/openapi.yaml` — source-of-truth API contract; run `pnpm --filter @workspace/api-spec run codegen` after editing it to regenerate Zod schemas + React Query hooks.

## Architecture decisions

- Points rule is LOCKED: Unleaded ×1, Diesel ×1, Premium ×2 — do not change without explicit instruction.
- HQ admin batch actions (delete/add/minus points on Customers page) are gated by a two-step password modal: step 1 calls `POST /admin/verify-password` for immediate UX feedback, step 2 submits the actual batch mutation which re-validates the password server-side (`ADMIN_PASSWORD` const, duplicated in `auth.ts` and `admin.ts` — keep in sync).
- CSV import is chunked client-side into ≤100-row batches (`AdminImportCustomersBody.rows` maxItems 100) and calls `/admin/customers/import` per chunk; a JSON backup of the target station's customers is written to `backups/` before each import.
- CSV export (`GET /admin/customers/export`) does not require a password — it's read-only.

## Product

- Mobile Web (station staff): PIN login, scan/enroll customers, record earn/redeem transactions, offline sync.
- Admin Web (HQ): dashboard, station management, network-wide customer directory with batch actions, analytics, and a Settings page (Import/Export CSV, About, Account).

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- After editing `artifacts/api-server/src/routes/*.ts`, restart the `artifacts/api-server: API Server` workflow before testing — the dev script only rebuilds the esbuild bundle (`dist/index.mjs`) on workflow (re)start, not on save.
- Do not modify Dashboard/Stations/POS/staff login/PIN/offline-sync/DB tables/station isolation/live feed/transaction logic without explicit instruction — these are considered stable, locked areas.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
