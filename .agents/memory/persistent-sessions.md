---
name: Persistent sessions / refresh-token flow
description: User-approved 10-year remembered login for admin and station web apps, with short-lived revocable access tokens
---

# Persistent sessions — refresh-token flow

Both admin and station web sessions use short-lived 60-minute access JWTs and rotating refresh tokens with a rolling 10-year expiry. Refresh token values are stored client-side; the server stores only SHA-256 hashes. Refreshing rotates the token and extends its expiry. The clients refresh on app open, foregrounding, and a 45-minute cadence.

Station sessions are tied to a station/device and support server-side revocation, including the existing device force-logout flow. Admin sessions can be revoked on logout and when an admin account is password-reset, deactivated, or deleted. A lost browser/device can remain signed in until its session is revoked or its stored browser data is cleared.

**Why:** The user explicitly requested long-lasting login for both admin and station web apps. Short-lived access JWTs preserve that convenience while keeping the remembered session revocable.

**How to apply:** Keep access JWTs short-lived, rotate and extend refresh tokens on successful use, refresh clients before access-token expiry, and revoke server-side sessions on logout or account-security changes.

## Station device limits
Station device counts and login limits are based on distinct, unrevoked, unexpired station/device sessions—not just registered device rows. Normal logout and detected expiry should deactivate the device record and free its slot.

**Why:** The user wants a logged-out or expired device to stop counting immediately so another device can connect.

**How to apply:** When changing station login, logout, refresh, or device settings, keep the session-based count and device-record state aligned; the Admin page refreshes its connected count periodically.
