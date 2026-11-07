---
name: Subaccount station scope
description: The intended meaning of empty and populated station assignments for R1 Loyalty subaccounts.
---

For R1 Loyalty subaccounts, an empty `allowedStations` list means access to all stations. A populated list limits the subaccount to those stations.

**Why:** the user chose all stations as the default when no stations are assigned.

Subaccounts may void transactions within their station scope. Restoring voided transactions and permanently deleting transactions remain master-admin-only.

**Why:** the user approved transaction voids for subaccounts while keeping restoration and permanent deletion restricted.

**How to apply:** Keep server-side route checks and admin UI actions aligned with station scope. Do not treat an empty list as zero access.
