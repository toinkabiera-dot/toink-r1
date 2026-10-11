---
name: Analytics gross earned-points card
description: The Admin Analytics summary card reports gross earned points, while the performance chart remains net.
---

The Admin Analytics summary card labeled “Points Earned” is gross earned points for the selected station and date range. It excludes redemptions and admin adjustments. The performance chart and station breakdowns remain net points.

The first metric in each per-station Analytics card is lifetime gross points credited to that station: earned transaction points, positive admin adjustments, and Excel-import points recorded by station. Redemptions do not reduce it. Excel imports made before import totals were recorded need a verified baseline to be included.

The per-station Reward Pesos metric is calculated as (lifetime points given minus lifetime points redeemed) multiplied by that station’s editable Points price. This display-only conversion does not change customer balances.

The per-station “Pts Redeemed · All Time” value sums every redeem transaction attributed to that station from the beginning, independently of the selected analytics date range.

**Why:** The user asked the summary card to show earned points only; redemption totals are available in a separate card.

**How to apply:** Preserve the gross-versus-net distinction if editing Analytics metrics, labels, or chart behavior. Keep each label explicit so the card is not mistaken for net balance movement; preserve station attribution for import credits and redemptions, calculate Reward Pesos from lifetime net points using the station’s own Points price, and keep all-time station totals independent of date filters.
