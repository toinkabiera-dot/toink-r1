---
name: SheetJS security classification
description: Why patched official SheetJS releases can still appear vulnerable in dependency scans.
---

Keep official patched SheetJS releases and preserve legacy Excel import support.
Do not swap to an unofficial renamed fork merely to eliminate scanner alerts.

**Why:** The two SheetJS advisories use machine-readable ranges without a fixed
npm version because npm publication was abandoned. They consequently flag official
CDN releases that the same advisories and vendor explicitly identify as patched.
Replacing SheetJS with a modern-XLSX-only library would remove existing `.xls`
support.

**How to apply:** Verify the installed tarball against the vendor's advisory
thresholds and document the discrepancy openly. Do not suppress the findings or
claim that the raw scan reports zero alerts. Evidence and maintenance guidance are
in `docs/dependency-security.md`.
