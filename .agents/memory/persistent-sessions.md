---
name: Persistent station sessions / refresh-token flow
description: How the R1 Loyalty station PWA handles login persistence and force-logout
---

# Persistent sessions — no inactivity timeout

## Architecture

- **Mobile access token** (JWT, 60 min) signed with SESSION_SECRET — stored as `session.token` in localStorage key `stationSession`
- **Mobile refresh token** (96-char hex, rotating with no inactivity expiry) — raw token stored in localStorage as `session.refreshToken`; SHA-256 digest stored in DB table `station_sessions`
- `station_sessions` columns: `id, stationId, deviceId, refreshTokenHash (unique), expiresAt, lastUsedAt, createdAt, isRevoked`
- Mobile refresh runs on app open, when connectivity returns, and periodically while online. Network failures preserve local login; server revocation still logs out.
- Admin web uses a non-expiring signed JWT tied to a per-login `admin_sessions` row. Manual logout revokes that row; legacy admin JWTs remain accepted for compatibility.
- Both web apps store their session locally so authentication state survives closing the app and offline periods. Offline access still depends on data already available on the device.

## API routes (all in `artifacts/api-server/src/routes/auth.ts`)
- `POST /api/auth/station-login` — creates session row, returns `{ station, accessToken, refreshToken }`
- `POST /api/auth/station-refresh` — validates hash, rotates token (extends 1 yr), returns new `{ accessToken, refreshToken }`
- `POST /api/auth/station-logout` — marks session `isRevoked = true`

## Mobile flow (`artifacts/mobile/src/components/Layout.tsx`)
- On every mount: if `session.refreshToken` exists, calls `tryRefreshSession()` (in `lib/session.ts`)
- Shows splash screen during init to prevent flash
- If refresh returns 401/403 → clears localStorage → redirects to /login (force-logout works)
- Old sessions without `refreshToken` field trusted as-is until natural expiry

## Session revocation
- Mobile station sessions can be revoked by logout or the existing device force-logout action.
- Admin web sessions are revoked on explicit logout through `admin_sessions`.

## Mobile Settings page
- Route: `/settings` — accessed via gear icon in dashboard top bar
- Contains: station info card, device ID, About section, Log Out button (with confirmation dialog)
- Logout calls `POST /api/auth/station-logout` then clears localStorage

**Why:** The user requested that mobile and admin web remain signed in across inactivity and offline periods, with logout only by an explicit device logout or session revocation.

**How to apply:** Preserve local sessions on offline/network errors. Keep refresh tokens rotatable and server-revocable; do not add inactivity expiry. New mobile logout flows should call `logoutStation()` rather than only clearing local storage.
