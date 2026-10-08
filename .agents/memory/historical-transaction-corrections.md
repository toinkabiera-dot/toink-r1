---
name: Historical transaction correction policy
description: Keeps customer balances accurate without rewriting original transaction balance snapshots.
---

Correcting a historical transaction changes only its reporting and ledger values: station, Philippines calendar date, fuel type, amount, and signed points. Preserve the customer, transaction type, staff attribution, source, and idempotency identity. Reconcile the customer's current balance by the difference between the old and corrected point values, using three-decimal truncation. Keep `balanceAfter` as the original point-in-time snapshot, and store complete before/after correction values in the audit log within the same database transaction.

**Why:** Earlier balance snapshots record what the customer balance was when each transaction was posted. Rewriting them during a later correction would change historical records rather than safely correcting the current balance and reporting fields.

**How to apply:** Follow this policy for future admin transaction corrections or reversals. Keep analytics dates in the Philippines calendar and apply point truncation toward zero.
