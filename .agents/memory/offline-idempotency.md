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

## Mobile offline scope
**Rule:** The mobile web caches only customer records already loaded or used on that station device. Offline earns are queued with a stable idempotency key and sent when online. Offline redemptions stay pending until internet is available, SMS verification is completed, and the server validates the current balance.

**Why:** The user chose a limited per-device cache and pending validation for redemptions. Cached balances can be stale, and the existing SMS verification must not be bypassed.

**How to apply:** Keep offline customer results visibly marked as potentially stale; never report an earn or redemption as complete until the server confirms it; preserve the same key when retrying an action.

**Rule:** Tag a cached customer with the active station that loaded it, not the station where the customer was first registered.

**Why:** Customer stationId is audit-only in the universal customer model; using it as offline cache ownership hides records loaded by other stations.

**How to apply:** When writing a customer to the device cache, override the cached station scope with the active station ID; offline reads must filter by that scope.
