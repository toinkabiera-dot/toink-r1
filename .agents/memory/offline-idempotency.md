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
**Rule:** The mobile web caches only customer records already loaded or used on that station device. Offline earns are queued with a stable idempotency key and sent when online. Redemptions are online-only because they require an SMS code.

**Why:** The user chose a limited per-device cache and explicitly asked to cancel offline redemptions because SMS cannot be sent without internet.

**How to apply:** Keep offline customer results visibly marked as potentially stale; never queue or report an offline redemption as complete; preserve the same idempotency key for offline earn retries.
