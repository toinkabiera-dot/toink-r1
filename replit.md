# R1 Loyalty

A loyalty management system for gas stations. Customers earn and redeem points on fuel purchases. Station staff manage transactions via a mobile interface; station owners use an admin dashboard.

## Architecture

pnpm monorepo with four running services:

| Service | Path | Preview |
|---|---|---|
| API Server (Express) | `artifacts/api-server` | `/api` |
| Admin Dashboard (React/Vite) | `artifacts/admin` | `/admin/` |
| Customer Portal (React/Vite) | `artifacts/customer` | `/customer/` |
| Mobile Web (React/Vite) | `artifacts/mobile` | `/` |

Shared libraries in `lib/`:
- `lib/db` — Drizzle ORM schema + PostgreSQL connection
- `lib/api-spec` — OpenAPI definition (`openapi.yaml`)
- `lib/api-client-react` — Generated React Query hooks (Orval)
- `lib/api-zod` — Generated Zod validation schemas

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Shadcn UI, Wouter (routing)
- **Backend:** Node.js, Express, TypeScript, esbuild
- **Database:** PostgreSQL (Replit built-in) with Drizzle ORM
- **Validation:** Zod, OpenAPI/Swagger spec-first

## Environment Variables

| Variable | Required by | Notes |
|---|---|---|
| `DATABASE_URL` | API Server, lib/db | Replit built-in PostgreSQL — auto-provided |
| `SESSION_SECRET` | API Server | Set as Replit secret |
| `PORT` | API Server | Set automatically per workflow |

## Running the project

All workflows start automatically. To restart manually:

```
pnpm --filter @workspace/api-server run dev   # API server (builds then starts)
pnpm --filter @workspace/admin run dev        # Admin dashboard
pnpm --filter @workspace/customer run dev     # Customer portal
pnpm --filter @workspace/mobile run dev       # Mobile web
```

## Database

Schema lives in `lib/db/src/schema/index.ts`. Push changes to the dev DB:

```
cd lib/db && npx drizzle-kit push
```

## User preferences
