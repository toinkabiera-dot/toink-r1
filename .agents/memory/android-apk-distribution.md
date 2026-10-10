---
name: Android APK distribution
description: Access policy for distributing the Android installer from the R1 Loyalty admin application.
---

The Admin APK download in Admin Settings is intended for admins only, not customers. The separate POS APK is available to authenticated station users in Mobile Web Settings.

**Why:** The user selected admins-only for the Admin APK, then explicitly requested the POS APK below Device ID in Mobile Web Settings.

**How to apply:** Keep the Admin APK behind admin authentication and the POS APK behind station authentication; store both privately. Do not add a public customer-facing APK link unless the user explicitly requests that change.
