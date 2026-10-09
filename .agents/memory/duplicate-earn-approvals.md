---
name: Duplicate earn approvals
description: Business rule and audit expectations for repeat fuel earn requests.
---

A repeat earn from the same customer, station, staff member, fuel type, and liter amount within 10 minutes stays pending and earns no points until a reviewer approves it. Master admins can review all stations; subaccounts are limited to assigned stations. Approval or rejection must record the deciding account's identity. Exact retries using the same idempotency key must not create extra queue entries.

**Why:** The user chose to hold repeat earns until approval to prevent accidental duplicate point credits, while requiring admin and subaccount review with an auditable reviewer name.

**How to apply:** Keep the matching rule and pending/no-credit behavior consistent across station earn flows, admin review, and transaction reporting. Never accept the reviewer identity from client input.
