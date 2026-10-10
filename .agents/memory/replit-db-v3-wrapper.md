---
name: Replit DB v3 get() wrapper
description: "@replit/database v3 wraps get() results in {ok, value} — must unwrap before parsing"
---
`@replit/database` v3 (`^3.0.1`) wraps `get()` results instead of returning the raw value. Missing keys can return `{ ok: false, error: { statusCode: 404 } }`.

**Why:** Treating the wrapper as the stored JSON silently produces objects with all-undefined fields — comparisons fail 100% of the time with no error. A missing optional key is a normal 404, not a backend failure; treating it as fatal disabled fallback APK downloads.

**How to apply:** Unwrap successful results via `.value`. For optional records, map `ok:false` with `error.statusCode === 404` to `null`; treat other failures as errors. Required keys should still fail explicitly when absent.
