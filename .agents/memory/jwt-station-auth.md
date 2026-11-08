---
name: JWT station auth
description: How station authentication tokens work — signing, verification, and how stationId is enforced on writes
---

# JWT Station Auth

## Rule
Station login (`POST /auth/station-login`) issues a signed access JWT via `signStationToken(stationId, stationName)` in `artifacts/api-server/src/lib/jwt.ts`. The access JWT lasts 60 minutes; the rotating refresh session has no inactivity expiry and remains revocable.

The `requireStation` middleware in `artifacts/api-server/src/middleware/requireStation.ts` verifies every earn/redeem/add-customer request. It extracts `req.verifiedStation.stationId` from the token. Handlers MUST NOT read stationId from the request body.

**Why:** Without token verification, a station could POST a fake stationId and assign transactions to any other branch. The user also requires sessions to survive inactivity until explicit logout or revocation.

**How to apply:** Any new route that writes station-scoped data must use `requireStation` middleware and read `req.verifiedStation!.stationId` instead of `req.body.stationId` or `req.params.stationId`.

The mobile app sets `setAuthTokenGetter(() => getStationSession()?.token ?? null)` in `App.tsx` so all API client calls automatically send `Authorization: Bearer <jwt>`.
