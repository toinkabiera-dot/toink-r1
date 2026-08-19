---
name: Lightweight Charts conditional scales
description: Safely managing optional custom price scales in interactive Lightweight Charts views.
---

When a legend hides every series assigned to a custom Lightweight Charts price scale, do not call `applyOptions` on that scale. Configure and adjust only scales that are backed by at least one currently visible series.

**Why:** Lightweight Charts does not retain an addressable custom scale after its final series is removed; applying options to that ID throws at runtime.

**How to apply:** Track the active price-scale IDs as series are created. Use that set for initial scale configuration, manual vertical adjustments, and reset-to-auto-scale actions. Normalize date-time API strings to the library's required `YYYY-MM-DD` form before setting line data.