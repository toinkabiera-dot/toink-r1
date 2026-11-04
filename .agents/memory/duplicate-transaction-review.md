---
name: Duplicate transaction review
description: Product rules for station-scoped possible-duplicate earning entries and their retention.
---

Possible duplicate earn entries are identified within the same station when the customer name and earned points match within five seconds. Hold the candidate points until staff approve the entry. Deleting an alert is a soft delete: keep it greyed out and restorable, then permanently purge it after 30 days.

**Why:** the user specified these station rules and the five-second window; pending points should not affect a customer's balance until approved.

**How to apply:** preserve the station boundary and five-second match when changing duplicate detection, review actions, or notification retention.
