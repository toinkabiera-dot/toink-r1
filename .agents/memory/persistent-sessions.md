---
name: Persistent sessions / refresh-token flow
description: User-approved 10-year remembered login for admin and station web apps, with short-lived revocable access tokens
---

# Persistent sessions — refresh-token flow

Both admin and station web sessions use short-lived 60-minute access JWTs bound to a server-side session row, plus rotating refresh tokens. The maximum session lifetime is fixed at 10 calendar years from session creation; refreshing rotates the token but does not extend that deadline. Refresh token values are stored client-side; the server stores only SHA-256 hashes. The clients refresh on app open, foregrounding, and a 45-minute cadence. Browser-wide Web Locks prevent tabs from concurrently rotating the same one-use token.

Station sessions are tied to a station/device. Station force-logout and admin account-session revocation invalidate the linked access JWT on its next protected API request. Admin sign-out revokes that browser session; password reset, deactivation, or deletion revokes all sessions for that admin account.

**Why:** The user requested session expiry exactly 10 years after first login, not a rolling inactivity window, and expects forced logout to apply across devices. Production logs later showed overlapping admin refreshes 32 ms apart: one succeeded and one returned 401, followed by a fresh login. This is consistent with a one-use refresh-token race; current locking depends on browser Web Locks support, and the 401 handler may clear credentials even if another tab already rotated them. Production also contained older admin-session rows whose persisted expiry matched creation time, although current refresh code derives the absolute deadline from creation time.

**How to apply:** Keep access JWTs short-lived and session-bound; rotate refresh tokens without moving the original 10-year deadline; coordinate refreshes across tabs; and never clear a newer stored refresh token in response to a stale request's 401. Validate the server-side session on protected requests so revocations take effect immediately.

## Station device limits
Station device counts and login limits are based on distinct, unrevoked, unexpired station/device sessions—not just registered device rows. Normal logout and detected expiry should deactivate the device record and free its slot.

**Why:** The user wants a logged-out or expired device to stop counting immediately so another device can connect.

**How to apply:** When changing station login, logout, refresh, or device settings, keep the session-based count and device-record state aligned; the Admin page refreshes its connected count periodically.
