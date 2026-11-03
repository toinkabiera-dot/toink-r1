---
name: Monthly sales boundaries
description: Distinguishes calendar-month sales reporting from the daily 1 PM Philippines business cutoff.
---

Dashboard monthly sales belong to the Philippine calendar month in which the sale occurred. Do not roll final-day sales after 1 PM into the following month.

Analytics calendar drilldowns also use Philippine midnight-to-midnight dates; do not reuse the 1 PM business-day filter for a selected calendar day.

**Why:** The 1 PM cutoff defines daily operating periods, but applying it to month truncation moves late sales on the final calendar day into the wrong reporting month.

**How to apply:** Convert stored timestamps to Philippine local time for calendar-month and calendar-day reporting. Continue using the 1 PM cutoff for daily business-period views unless their requirements explicitly say otherwise.