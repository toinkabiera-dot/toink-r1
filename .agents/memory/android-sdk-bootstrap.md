---
name: Android SDK bootstrap in Replit
description: Workaround when the Replit dependency catalog lacks the Android SDK.
---

When the Android SDK package is absent from Replit's package catalog, the active Nixpkgs can still compose `androidenv.androidsdk` directly. License acceptance must be supplied through Nix configuration (`config.android_sdk.accept_license = true`), not as an argument to `composeAndroidPackages`.

**Why:** The package installer rejected the nested Android SDK attribute even though Nixpkgs provided the package. Explicit license acceptance is part of the build configuration.

**How to apply:** Ask for explicit Android SDK license acceptance, then use `nix build` with the Nix configuration and point Gradle at the composed SDK. Avoid repeatedly probing the Replit package catalog.
