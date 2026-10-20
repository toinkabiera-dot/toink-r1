---
name: Offline sync idempotency
description: How earn/redeem prevent double-entries when offline devices reconnect and retry
---

# Offline Sync Idempotency

## Rule
The `transactions` table has an optional `idempotencyKey` column (unique, nullable). Clients supply a stable UUID per transaction attempt in the request body as `idempotencyKey`.

If the server sees a key it already has, it returns the original transaction with `{ deduplicated: true }` instead of inserting a new row.

**Why:** Without this, a network timeout followed by a retry would credit the customer twice.

**How to apply:** Clients should generate a UUID per transaction attempt and cache it locally. On retry, send the same key. The server handles deduplication transparently.

**Rule:** Keep an SMS-redemption idempotency key while the request outcome is uncertain, including after a page reload or canceling the current code-entry screen. Clear it only after the server confirms the redemption or the request is known not to have committed.

**Why:** A network failure can happen after the server has consumed the OTP and deducted points. Replacing the key in that state can turn a safe retry into a second redemption.

**How to apply:** Persist the request key with the pending redemption intent. Check for a matching committed transaction before OTP revalidation so a retry can recover the original result after the code has been consumed.

## Mobile offline scope
**Rule:** The mobile web caches only customer records already loaded or used on that station device. Offline earns are queued with a stable idempotency key and sent when online. Offline earning is allowed only with a staff session whose PIN was verified online for that station; no PIN or PIN hash is stored. Redemptions require internet because they require an SMS code.

**Why:** The user chose a limited per-device cache, asked to keep redemptions online-only because SMS cannot be sent offline, and selected a previously verified station-bound staff session for offline earns instead of storing a PIN.

**How to apply:** Keep offline customer results visibly marked as potentially stale; never report an earn as complete until the server confirms it; preserve the same key when retrying and clear staff authorization when the station logs out.

**Rule:** Tag a cached customer with the active station that loaded it, not the station where the customer was first registered.

**Why:** Customer stationId is audit-only in the universal customer model; using it as offline cache ownership hides records loaded by other stations.

**How to apply:** When writing a customer to the device cache, override the cached station scope with the active station ID; offline reads must filter by that scope.
