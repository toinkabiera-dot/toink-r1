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
