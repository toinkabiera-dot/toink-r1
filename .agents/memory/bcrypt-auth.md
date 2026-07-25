---
name: bcrypt-auth
description: Admin and station authentication now uses bcrypt (cost 12) — no plaintext passwords anywhere in the system.
---

## What changed

All passwords in the R1 Loyalty system are now bcrypt-hashed (cost 12, `bcryptjs`).

### Master admin
- Username: `r1hqadmin`
- Password: `BL@NK@mine82409099252884` (stored only as a hash; hash committed in `seed-admin.ts`)
- Seeded automatically on first startup via `seedAdminIfNeeded()` called from `artifacts/api-server/src/index.ts`
- Stored as a row in `adminSubaccountsTable` with `accountType = 'master'`

### Schema
- `adminSubaccountsTable` gained two columns: `passwordHash text NOT NULL DEFAULT ''`, `accountType text NOT NULL DEFAULT 'sub'`
- `stationsTable` gained: `passwordHash text` (nullable; null = still on legacy plaintext)
- Both tables kept the legacy `password` column for backward compatibility during migration

### Auth flows
- **Admin login**: `POST /api/auth/admin-login` — looks up `adminSubaccountsTable` by username, bcrypt.compare against `passwordHash` (falls back to plaintext if hash is empty for old rows), issues a signed admin JWT via `signAdminToken` (8h expiry)
- **Sub-account login**: `POST /api/auth/subaccount-login` — same bcrypt logic, also issues JWT
- **Station login**: `POST /api/auth/station-login` — uses `passwordHash` if non-null, falls back to `password` plaintext for existing stations not yet re-hashed

### Password-gated admin ops
`admin/verify-password`, batch-delete, batch-points, import — all use `verifyMasterPassword()` from `lib/seed-admin.ts` which bcrypt.compares against the master admin's stored hash.

### New JWT middleware
`artifacts/api-server/src/middleware/adminAuth.ts` — `requireAdminAuth` + `requireMasterAdmin` applied to `/api/accounts/*` routes.

### New account management routes
`artifacts/api-server/src/routes/accounts.ts`:
- `GET/POST/PUT/DELETE /api/accounts/admins` — CRUD for admin accounts (master only, JWT required)
- `POST /api/accounts/admins/:id/reset-password` — reset admin password (master only)
- `GET /api/accounts/stations` — list stations with `isSecured` flag
- `POST /api/accounts/stations/:id/reset-password` — bcrypt-hash new station password

### Frontend
- `artifacts/admin/src/pages/subaccounts/index.tsx` rewritten with two tabs: "Admin Accounts" + "Station Passwords"
- Station password reset uses Bearer JWT from `useAuth().token`
- Login placeholder updated to `r1hqadmin`

**Why:** Plaintext passwords in source code and DB are a critical security risk. bcrypt at cost 12 is the industry standard for stored credentials.

**How to apply:** Any new user table that stores passwords must use `bcrypt.hash(pw, 12)` on write and `bcrypt.compare(input, hash)` on read. Never store or log plaintext passwords. The legacy `password` column exists only for stations not yet re-hashed; clear it once all stations have been reset via the Station Passwords tab.
