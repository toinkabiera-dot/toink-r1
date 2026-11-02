# Dependency security verification

## Manifest coverage

The filesystem inventory used a real `find` walk with directory pruning (not
`git ls-files`). It included untracked files and excluded dependency, VCS, and
generated-output directories before descending into them.

The JavaScript application is one pnpm workspace with a shared
`pnpm-lock.yaml`. `pnpm audit --fix` was run from **each** of these directories:

- `.`
- `artifacts/admin`
- `artifacts/api-server`
- `artifacts/customer`
- `artifacts/mobile`
- `artifacts/mockup-sandbox`
- `lib/api-client-react`
- `lib/api-spec`
- `lib/api-zod`
- `lib/db`
- `scripts`

The walk also found seven unused package templates under `.local/skills/`:
Anthropic, Gemini, OpenAI React, OpenAI server, OpenRouter, object storage web,
and Replit Auth web. The fix command was run from each template directory too;
pnpm located the shared workspace. These templates have no independent lockfiles
and none directly pins a reported vulnerable package. They are tooling templates,
not installed application workspace members.

The two remaining manifests are `android-wrappers/build.gradle.kts` and
`android-wrappers/app/build.gradle.kts`. They use Gradle, which has no built-in
audit auto-fix. They do not reference any of the reported npm dependencies and
needed no changes for these findings.

## Upgrade decisions

- Shared overrides enforce patched transitive versions across all workspace
  packages. The one-day minimum release age remains enabled.
- Zod is on the patched v4 line. React Hook Form resolvers were upgraded for v4
  support. The API schemas and React Query client were regenerated with patched
  Orval; generator configuration explicitly targets React Query v5.
- UUID stays on patched v11, which supports the CommonJS imports in Google SDKs.
  Undici stays on patched v6/v8 lines rather than forcing one major across both.
- SheetJS uses the official, versioned **0.20.3** release tarball:
  <https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz>.
  Its integrity is recorded in the pnpm lockfile.

## SheetJS scanner discrepancy

The npm registry's `xlsx` package ends at vulnerable 0.18.5. SheetJS publishes
patched releases through its own CDN, as documented here:
<https://docs.sheetjs.com/docs/getting-started/installation/nodejs/>.

The separate dependency scanner currently reports two findings even against
0.20.3 because its npm affected-version ranges have no fixed endpoint:

- **GHSA-4r6h-8v6p-xvw6 / CVE-2023-30533**: the advisory text explicitly says
  releases through 0.19.2 are affected; the fix is 0.19.3.
- **GHSA-5pgg-2g8v-p4x9 / CVE-2024-22363**: the advisory text explicitly says
  releases before 0.20.2 are affected; the fix is 0.20.2.

Both fixes are included in the installed official 0.20.3 release. This is a
scanner metadata mismatch, not an unpatched code path. No audit exclusions or
scanner suppressions were added. Excel import is reachable and remains enabled;
regression tests cover reading/writing both `.xls` and `.xlsx`.

## Reproduce verification

```sh
pnpm install --frozen-lockfile
pnpm audit
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck
pnpm -r --if-present test
```

Build each web artifact using the `PORT` and `BASE_PATH` configured by its
managed workflow. The API build is
`pnpm --filter @workspace/api-server run build`. Do not change database schemas
or authentication settings to verify dependency upgrades.
