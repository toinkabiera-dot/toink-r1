---
name: Subaccount station scope
description: The intended meaning of empty and populated station assignments for R1 Loyalty subaccounts.
---

For R1 Loyalty subaccounts, an empty `allowedStations` list means access to all stations. A populated list limits the subaccount to those stations.

**Why:** the user chose all stations as the default when no stations are assigned.

**How to apply:** Keep server-side route filters and admin UI labels consistent with this rule. Do not treat an empty list as zero access.
