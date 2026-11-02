---
name: Dependency security decisions
description: Patched upstream SheetJS versus npm scanner metadata, and major-version compatibility constraints
---

Use the official SheetJS CDN release, not the abandoned npm `xlsx` release.
The npm advisory ranges can flag even patched CDN releases; compare the actual
installed version with the fixed versions in the advisory text.

**Why:** The application needs both legacy `.xls` and modern `.xlsx` imports.
The official 0.20.3 release fixes the issues, but the separate scanner's npm
metadata has no fixed endpoint and still flags it. Switching libraries just to
change the package name risks losing legacy import behavior.

**How to apply:** Preserve the versioned upstream URL and lockfile integrity.
Keep scanner discrepancies explicit rather than suppressing audits. See
`docs/dependency-security.md` for sources and reproduction commands.

After a Zod major upgrade, regenerate API schemas and check module loading,
not just incremental TypeScript checks.

**Why:** Old generated string-format chains can throw during module import
even if stale declaration outputs allow the API's typecheck to pass.

**How to apply:** Run code generation with the patched generator, then test
the generated validators and form resolver against the installed Zod version.
