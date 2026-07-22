# R1 Loyalty — Fuel Station Loyalty System

## Project Overview

A multi-app loyalty platform for R1 fuel stations. Customers earn points on fuel purchases and can redeem them for rewards. The system has three user-facing frontends and one shared API backend.

## Architecture

| Artifact | Path | Preview |
|---|---|---|
| Mobile Station Portal | `artifacts/mobile` | `/` |
| Admin HQ Command | `artifacts/admin` | `/admin/` |
| Customer Web | `artifacts/customer` | `/customer/` |
| API Server (Express) | `artifacts/api-server` | `/api` |
| Mockup Sandbox | `artifacts/mockup-sandbox` | `/__mockup` |

Shared libraries live under `lib/`:
- `lib/db` — Drizzle ORM schema + PostgreSQL connection (`@workspace/db`)
- `lib/api-client-react` — React Query hooks for the API
- `lib/api-zod` — Zod schemas for API validation
- `lib/api-spec` — OpenAPI spec

## Database

Uses Replit's built-in PostgreSQL. Schema is managed via Drizzle Kit:

```bash
cd lib/db && pnpm run push        # push schema to dev DB
cd lib/db && pnpm run push-force  # force push (destructive)
```

Schema is defined in `lib/db/src/schema/index.ts`. Tables:
- `stations`, `staff`, `customers`, `transactions`
- `point_rates`, `rewards`, `station_devices`, `station_settings`, `admin_subaccounts`
- `fuel_levels`, `station_tank_settings`

`DATABASE_URL` and all `PG*` env vars are runtime-managed by Replit — do not set manually.

## Running the Project

All workflows are configured. Start them via the Replit workflow panel or:

```bash
# API server (builds then runs)
pnpm --filter @workspace/api-server run dev

# Admin frontend
pnpm --filter @workspace/admin run dev

# Mobile/Station frontend
pnpm --filter @workspace/mobile run dev

# Customer frontend
pnpm --filter @workspace/customer run dev
```

## Key Notes

- Admin password is currently hardcoded in `artifacts/api-server/src/routes/new-features.ts` as `ADMIN_PASSWORD`
- Session secret is stored in the `SESSION_SECRET` environment secret
- SMS verification is in `artifacts/api-server/src/lib/sms-verification.ts`
- The API server rebuilds its bundle on every `dev` start (esbuild, ~350ms)

## User Preferences

(Add user preferences here as they are communicated.)
