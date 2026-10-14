---
name: Analytics points-given metrics
description: Admin Analytics distinguishes gross earned points, all-station monthly points given, and net station metrics.
---

The Admin Analytics summary card labeled “Points Earned” is gross earned transaction points for the selected station and date range. It excludes redemptions and admin adjustments. The all-station monthly performance chart is cumulative gross points given: earn transactions plus recorded imports and positive admin adjustments, without subtracting redemptions. Per-station period breakdowns remain net points.

The first metric in each per-station Analytics card is lifetime gross points credited to that station: earned transaction points, positive admin adjustments, and Excel-import points recorded by station. Redemptions do not reduce it. Excel imports made before import totals were recorded need a verified baseline to be included.

The per-station Reward Pesos metric is calculated as (lifetime points given minus lifetime points redeemed) multiplied by that station’s editable Points price. This display-only conversion does not change customer balances.

The per-station “Pts Redeemed · All Time” value sums every redeem transaction attributed to that station from the beginning, independently of the selected analytics date range.

**Why:** The user distinguishes gross points earned, gross points given, and net point movement. The chart should show all-station points issued by month, while other net metrics retain their existing meanings.

**How to apply:** Preserve the gross-versus-net distinction if editing Analytics metrics, labels, or chart behavior. Keep each label explicit; preserve station attribution for imports and redemptions, calculate Reward Pesos from lifetime net points using the station’s own Points price, and keep all-time station totals independent of date filters.
