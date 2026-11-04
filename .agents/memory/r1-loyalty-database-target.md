---
name: R1 Loyalty database target
description: Which database environments contain the app's development and production data.
---

For R1 Loyalty, use the Replit-managed database environments as the source of truth for app data. The configured Neon MCP project is separate: it had a `production` branch but lacked the app tables, while the Replit development and production databases contained them.

**Why:** A wrong Neon target could be modified while leaving the app database unchanged.

**How to apply:** Check the requested tables in each Replit environment before database edits. Development supports writes; the production SQL interface available here is read-only.
