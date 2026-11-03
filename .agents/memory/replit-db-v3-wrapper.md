---
name: Replit DB v3 get() wrapper
description: "@replit/database v3 wraps get() results in {ok, value} — must unwrap before parsing"
---
`@replit/database` v3 (`^3.0.1`) returns `{ ok: true, value: <stored string> }` from `get()`, not the raw stored value.

**Why:** Treating the wrapper as the stored JSON silently produces objects with all-undefined fields — comparisons fail 100% of the time with no error. This caused the OTP "Invalid verification code" and false "concurrent request" errors in the redeem flow.

**How to apply:** Any read from Replit DB must unwrap: if the result is an object with an `ok` key, use `.value` (and bail if `!ok`). Verified fix lives in `getPin()` in the api-server sms-verification lib; reuse that pattern for any new Replit DB reads.
