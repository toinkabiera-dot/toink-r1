---
name: Persistent station sessions / refresh-token flow
description: How the R1 Loyalty station PWA handles login persistence and force-logout
---

# Persistent sessions — refresh-token flow

## Architecture

- **Access token** (JWT, 60 min) signed with SESSION_SECRET — stored as `session.token` in localStorage key `stationSession`
- **Refresh token** (96-char hex, 1 year, rotating) — raw token stored in localStorage as `session.refreshToken`; SHA-256 digest stored in DB table `station_sessions`
- `station_sessions` columns: `id, stationId, deviceId, refreshTokenHash (unique), expiresAt, lastUsedAt, createdAt, isRevoked`

## API routes (all in `artifacts/api-server/src/routes/auth.ts`)
- `POST /api/auth/station-login` — creates session row, returns `{ station, accessToken, refreshToken }`
- `POST /api/auth/station-refresh` — validates hash, rotates token (extends 1 yr), returns new `{ accessToken, refreshToken }`
- `POST /api/auth/station-logout` — marks session `isRevoked = true`

## Mobile flow (`artifacts/mobile/src/components/Layout.tsx`)
- On every mount: if `session.refreshToken` exists, calls `tryRefreshSession()` (in `lib/session.ts`)
- Shows splash screen during init to prevent flash
- If refresh returns 401/403 → clears localStorage → redirects to /login (force-logout works)
- Old sessions without `refreshToken` field trusted as-is until natural expiry

## Admin force-logout (`artifacts/api-server/src/routes/new-features.ts`)
- `POST /api/admin/devices/force-logout` now also sets `isRevoked = true` in `station_sessions`
- GET `/api/admin/devices` enriched with `hasActiveSession` and `sessionLastUsed` per device

## Mobile Settings page
- Route: `/settings` — accessed via gear icon in dashboard top bar
- Contains: station info card, device ID, About section, Log Out button (with confirmation dialog)
- Logout calls `POST /api/auth/station-logout` then clears localStorage

**Why:** Without server-side session revocation, force-logout only prevented re-login but couldn't kick an active JWT. The refresh-token system adds server-side revocation that takes effect on the next app open.

**How to apply:** Any new protected route in the mobile app should call `logoutStation()` from `lib/session.ts` for logout (not just `clearStationSession()`).
