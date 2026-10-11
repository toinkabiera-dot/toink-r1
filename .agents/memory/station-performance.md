---
name: Station performance endpoint
description: Per-station transaction analytics — points given/redeemed/net, daily and monthly breakdowns
---

# Station Performance Endpoint

## Rule
`GET /stations/:stationId/performance?dateFrom=&dateTo=&staffId=&customerId=`

Returns summary (pointsGiven, pointsRedeemed, netPoints, counts) plus daily and monthly breakdowns. All data scoped strictly to that station's own transactions.

**Why:** Stations need their own performance data without seeing other branches.

**How to apply:** Endpoint in `artifacts/api-server/src/routes/transactions.ts`. Mobile UI in `artifacts/mobile/src/pages/performance.tsx`, linked from the dashboard.

## Admin station card transaction count
The Admin dashboard's “Tx Today” value must count only transaction rows assigned to that station, alongside the current business-day cutoff; it must not show the network-wide total. Station-authenticated Mobile/POS writes assign the station from the verified token.

**Why:** The user specified that each station card should show only that station's Mobile Web transactions.

**How to apply:** Preserve the stationId filter when changing station summaries, and never trust a stationId supplied by the client.
