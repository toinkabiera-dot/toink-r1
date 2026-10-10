---
name: Duplicate earn approvals
description: Business rule and audit expectations for repeat fuel earn requests.
---

A repeat earn from the same customer, station, staff member, fuel type, and liter amount within 10 minutes stays pending and earns no points until a reviewer approves it. Explain this as a points rule: for example, Ana earns 5 points, then the same station and staff member record another 5-point earn 5–10 minutes later; an admin or any subaccount can approve it, making those pending points valid. Admins and subaccounts can review all stations. Approval or rejection must record the deciding account's identity. Exact retries using the same idempotency key must not create extra queue entries.

**Why:** The user clarified that duplicate approvals concern repeated point earns and confirmed that any subaccount may approve them across stations.

**How to apply:** Keep the matching rule and pending/no-credit behavior consistent across station earn flows, admin review, and transaction reporting. Never accept the reviewer identity from client input.
