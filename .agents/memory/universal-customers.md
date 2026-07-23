---
name: Universal customer model
description: Customers are global — all stations can access any customer; stationId on customer is audit-only
---

# Universal Customer Model

## Rule
`GET /stations/:stationId/customers` returns ALL customers (no stationId filter). The stationId URL param is accepted for backwards compat but ignored for filtering.

`GET /customers/search/:phone` searches all customers globally (no stationId query param needed).

The `stationId` column on the `customers` table records which station originally registered the customer — audit only. It does NOT restrict access from other stations.

**Why:** The loyalty system is universal — one profile works at any station.

**How to apply:** Never add a stationId WHERE clause to customer read queries. Only use stationId when writing (registration records who created the row, enforced from JWT not body).
