# Dependency security maintenance

Run `pnpm test:dependency-security` after dependency changes, followed by
`pnpm run typecheck`. When upgrading Orval, run
`pnpm --filter @workspace/api-spec run codegen` before typechecking.

## Whole-tree verification

The dependency regression suite walks the filesystem, including untracked and
nested manifests, pruning dependency, VCS, and build-output directories before
descending. It checks every discovered JavaScript manifest, workspace catalog,
and lockfile for all originally reported vulnerable package/version pairs, in
addition to checking patched version floors in the resolved workspace graph.

The 2026-12-02 inventory found 18 JavaScript manifests: 11 workspace projects
sharing the root pnpm lockfile and seven inactive skill templates. Running
`pnpm audit --fix` from each of those 18 directories made no additional changes.
The templates have no independent lockfiles or installed application dependency
graphs. The remaining manifest is an inactive Windows .NET skill template; it
does not reference any package in the reported findings.

The pnpm registry audit reports zero vulnerabilities. The independent OSV scan
reports the two SheetJS classification discrepancies explained below; this is
not a claim that every scanner reports zero findings.

The workspace keeps its one-day minimum release age policy. Scoped overrides
are limited to vulnerable pins still present in the latest parent packages:
Firebase's gRPC client, Babel's browser targets, and Tailwind's source-map and
selector parsers. Remove each override when its parent uses a patched release.

## SheetJS advisory classification

The abandoned npm `xlsx@0.18.5` has been replaced with the vendor's official
`xlsx@0.20.3` tarball, with an integrity hash recorded in the lockfile. This
preserves both legacy `.xls` and modern `.xlsx` import/export support.

Two OSV records describe **all npm versions** as vulnerable and have no fixed
version in their machine-readable ranges. Consequently, the dependency scanner
also flags the official CDN release even though its own advisory descriptions
and the vendor specify patched versions:

| Advisory | Vendor's first patched release | Installed release |
| --- | --- | --- |
| GHSA-4r6h-8v6p-xvw6 / CVE-2023-30533 | 0.19.3 | 0.20.3 |
| GHSA-5pgg-2g8v-p4x9 / CVE-2024-22363 | 0.20.2 | 0.20.3 |

Vendor evidence:
- https://cdn.sheetjs.com/advisories/CVE-2023-30533
- https://cdn.sheetjs.com/advisories/CVE-2024-22363
- https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz

These two residual alerts are documented false positives, **not suppressed
findings or accepted vulnerabilities**. Do not return to the npm release to
make installation simpler, and do not replace the package with a renamed fork
just to evade detection. The regression checks exercise customer-style data
through `.xlsx`, `.xls`, and CSV round trips and check the installed source.
