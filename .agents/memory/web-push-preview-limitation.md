---
name: Web-push preview limitation
description: Browser push registration can be blocked by the preview/test browser even when Firebase configuration is valid.
---

Treat `AbortError: Registration failed - permission denied` with Chrome's incognito Push API warning as a browser-environment limitation, not proof that Firebase or the application server is broken.

**Why:** The automated Replit browser runs in an environment where Chrome may disable the Push API. Firebase web configuration and service-account authentication can still be valid while no registration token is created.

**How to apply:** Verify service-worker delivery and server credentials independently, then perform the final browser-token and push-delivery test in a normal, non-incognito, top-level browser window (preferably the published app rather than an embedded preview).