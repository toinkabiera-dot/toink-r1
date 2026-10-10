---
name: Subaccount access policy
description: User-approved scope for R1 Loyalty admin subaccounts.
---

All current and future subaccounts should have admin access across all stations and admin features. Keep station creation, station deletion, station-token editing, and Subaccounts management master-only. Subaccounts may delete transaction/customer records and reset station passwords.

**Why:** The user explicitly requested full subaccount access and confirmed the sensitive delete/password-reset actions, while separately keeping station creation, deletion, token editing, and account management master-only.

**How to apply:** Enforce this consistently in both API authorization and admin UI visibility. Do not rely on saved per-account station/permission assignments to narrow subaccount access.
