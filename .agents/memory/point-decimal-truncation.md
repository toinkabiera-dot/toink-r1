---
name: Loyalty point decimal truncation
description: Loyalty point values use at most three counted decimal places and must never round the fourth decimal upward.
---

Loyalty points must be truncated toward zero to three decimal places, not rounded. For example, `1.3334` counts as `1.333`, never `1.334`.

**Why:** The business rule explicitly excludes every digit after the third decimal from the customer's counted balance.

**How to apply:** Enforce truncation on authoritative point writes and use the same truncation before formatting point balances, previews, and transaction amounts.