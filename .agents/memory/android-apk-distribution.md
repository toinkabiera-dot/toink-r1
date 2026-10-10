---
name: Android APK distribution
description: Access policy for distributing the Android installer from the R1 Loyalty admin application.
---

The Admin APK download in Admin Settings is intended for admins only, not customers. The separate POS APK is available to authenticated station users in Mobile Web Settings.

The Admin and POS APKs are WebView wrappers that load their matching live web apps. Web-only releases do not need an APK update; native wrapper updates do. Users may defer a release reminder, and APK installation still requires Android's confirmation UI.

**Why:** The user selected admins-only for the Admin APK, requested the POS APK below Device ID in Mobile Web Settings, then asked for optional update prompts. Android updates can replace an installed app in place only when package identity and signing certificate match and the APK has a higher versionCode.

**How to apply:** Keep the Admin APK behind admin authentication and the POS APK behind station authentication; store both privately. For release updates, increment the Android versionCode and keep the same package/signing identity. Do not add a public customer-facing APK link unless the user explicitly requests that change.
