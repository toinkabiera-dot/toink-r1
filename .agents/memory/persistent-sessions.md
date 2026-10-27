---
name: Persistent sessions / refresh-token flow
description: User-approved 10-year remembered login for admin and station web apps, with short-lived revocable access tokens
---

# Persistent sessions — refresh-token flow

Admin sessions use short-lived access JWTs in JavaScript memory and per-session, Secure/HttpOnly/SameSite=Lax refresh cookies. Mobile station sessions persist their access and rotating refresh tokens in localStorage for APK/WebView restart compatibility; the API also sets the refresh cookie as a fallback. The server stores only SHA-256 hashes of refresh tokens. Both session types retain the fixed 10-calendar-year maximum age from creation.

Station sessions are tied to a station/device. Station force-logout and admin account-session revocation invalidate the linked access JWT on its next protected API request. Admin sign-out revokes that browser session; password reset, deactivation, or deletion revokes all sessions for that admin account.

**Why:** The user requested session expiry exactly 10 years after first login, not a rolling inactivity window, and expects forced logout to apply across devices. Production logs showed overlapping admin refreshes 32 ms apart: one succeeded and one returned 401, followed by a fresh login. The user separately requested localStorage persistence for Mobile Web tokens to support APK/WebView restarts, accepting the increased exposure of refresh tokens to page scripts.

**How to apply:** Keep Admin on its cookie-based flow unless asked otherwise. For Mobile/APK, persist both tokens in localStorage, rotate the refresh token, lock refreshes per session, and avoid clearing credentials after temporary network/5xx failures. Keep the server-side session bound to its original 10-year deadline and validate it on protected requests.

## Station device limits
Station device counts and login limits are based on distinct, unrevoked, unexpired station/device sessions—not just registered device rows. Normal logout and detected expiry should deactivate the device record and free its slot.

**Why:** The user wants a logged-out or expired device to stop counting immediately so another device can connect.

**How to apply:** When changing station login, logout, refresh, or device settings, keep the session-based count and device-record state aligned; the Admin page refreshes its connected count periodically.
