---
name: Persistent sessions / refresh-token flow
description: User-approved 10-year remembered login for admin and station web apps, with short-lived revocable access tokens
---

# Persistent sessions — refresh-token flow

Both admin and station web sessions use short-lived 60-minute access JWTs held in JavaScript memory and per-session, Secure/HttpOnly/SameSite=Lax refresh cookies with a 30-day rolling Max-Age. The server stores only SHA-256 hashes of refresh tokens. The absolute session lifetime remains fixed at 10 calendar years from creation; refreshing the cookie does not extend that deadline. Cookie names are scoped by session ID so master, subaccount, and station sessions remain separate.

Station sessions are tied to a station/device. Station force-logout and admin account-session revocation invalidate the linked access JWT on its next protected API request. Admin sign-out revokes that browser session; password reset, deactivation, or deletion revokes all sessions for that admin account.

**Why:** The user requested session expiry exactly 10 years after first login, not a rolling inactivity window, and expects forced logout to apply across devices. Production logs showed overlapping admin refreshes 32 ms apart: one succeeded and one returned 401, followed by a fresh login. The refresh handler must distinguish a stale concurrent request from a revoked session. Master and subaccount sessions also need independent client state.

**How to apply:** Keep access JWTs short-lived and session-bound; rotate refresh tokens without moving the original 10-year deadline; scope cookies and client locks to the server session ID; and never clear a valid session after a temporary network/5xx failure. Validate the server-side session on protected requests so revocations take effect immediately. A 30-day cookie means a user absent longer than 30 days must sign in again.

## Station device limits
Station device counts and login limits are based on distinct, unrevoked, unexpired station/device sessions—not just registered device rows. Normal logout and detected expiry should deactivate the device record and free its slot.

**Why:** The user wants a logged-out or expired device to stop counting immediately so another device can connect.

**How to apply:** When changing station login, logout, refresh, or device settings, keep the session-based count and device-record state aligned; the Admin page refreshes its connected count periodically.
