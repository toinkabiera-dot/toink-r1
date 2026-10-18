---
name: Express 5 route testing
description: Mounting Express 5 routers in HTTP tests
---

When exercising an Express 5 router over HTTP, mount it in an Express app (for example, with `app.use(router)`) before passing the app to `node:http`. Passing the router directly as the server listener omits Express's required completion callback and response helpers.

**Why:** Express 5's Router function expects a callback when called directly; the server's `(req, res)` listener signature does not provide one.

**How to apply:** Use an Express app wrapper in route-level tests and include JSON middleware when the handler expects `req.body`. If a test bundles a router and leaves package imports external, write the temporary bundle beneath the package directory so Node resolves that package's dependencies.

**Why:** Node resolves external imports relative to the importing bundle; a bundle under `/tmp` cannot find dependencies installed under the workspace package.
