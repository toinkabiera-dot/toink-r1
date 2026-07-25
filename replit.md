# R1 Loyalty System

A full-stack fuel-station loyalty platform built as a pnpm monorepo.

## Stack

| Layer | Tech |
|---|---|
| API | Express 5, TypeScript, Drizzle ORM, PostgreSQL |
| Admin web | React + Vite (`/admin/`) |
| Customer web | React + Vite (`/customer/`) |
| Mobile/Station web | React + Vite (`/`) |
| Auth | bcrypt (cost 12) + JWT (station tokens) |

## Artifacts & preview paths

| Artifact | Preview path | Workflow name |
|---|---|---|
| Mobile / Station app | `/` | `artifacts/mobile: web` |
| Admin dashboard | `/admin/` | `artifacts/admin: web` |
| Customer portal | `/customer/` | `artifacts/customer: web` |
| API server | `/api` | `artifacts/api-server: API Server` |

## Running locally on Replit

All workflows are managed by Replit. They start automatically. To restart one manually:

```
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/admin run dev
pnpm --filter @workspace/customer run dev
pnpm --filter @workspace/mobile run dev
```

The available previews are:

- Station / mobile app: `/`
- Admin dashboard: `/admin/`
- Customer portal: `/customer/`
- API health check: `/api/healthz`

For a fresh import, install the locked workspace dependencies before starting
the workflows:

```
pnpm install --frozen-lockfile
pnpm --filter @workspace/db run push
```

## Database

Uses Replit's managed PostgreSQL. The schema lives in `lib/db/src/schema/`.

To push schema changes to the dev database:

```
pnpm --filter @workspace/db run push
```

## Default credentials

- **Master admin**: username `admin` — password is bcrypt-seeded on first API server boot (see `artifacts/api-server/src/lib/seed-admin.ts`).
- Station accounts are created via the admin dashboard.

## Project structure

```
artifacts/
  api-server/   Express API
  admin/        Admin React app
  customer/     Customer React app
  mobile/       Station/mobile React app
  mockup-sandbox/ Canvas/design sandbox
lib/
  db/           Drizzle schema & migrations
  api-zod/      Shared Zod schemas
```

## User preferences

<!-- Agent: add remembered user preferences below this line -->
