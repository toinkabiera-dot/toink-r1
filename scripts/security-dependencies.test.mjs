import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const admin = createRequire(new URL("../artifacts/admin/package.json", import.meta.url));
const root = new URL("../", import.meta.url);
const lock = readFileSync(new URL("pnpm-lock.yaml", root), "utf8");
const atLeast = (actual, minimum) => {
  const a = actual.split(".").map(Number);
  const b = minimum.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
};

// Walk the filesystem rather than Git's index so untracked nested manifests
// cannot silently escape this regression check. Prune before descending.
const prunedDirectories = new Set([
  "node_modules", ".git", "vendor", ".venv", "venv", "target",
  "dist", "build", ".next", ".cache",
]);
function dependencyFiles(directory = root) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = new URL(entry.name, directory);
    if (entry.isDirectory()) {
      return prunedDirectories.has(entry.name) ? [] : dependencyFiles(new URL(`${entry.name}/`, directory));
    }
    return entry.isFile() && [
      "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
      "package-lock.json", "npm-shrinkwrap.json", "yarn.lock",
    ].includes(entry.name) ? [path] : [];
  });
}

test("every nested manifest and lockfile excludes the originally reported versions", () => {
  const reported = {
    "@fastify/busboy": ["3.2.0"],
    "@grpc/grpc-js": ["1.14.4", "1.9.16"],
    "baseline-browser-mapping": ["2.10.38"],
    "body-parser": ["2.3.0"],
    "brace-expansion": ["2.1.3", "5.0.6"],
    "browserslist": ["4.28.2"],
    "cross-spawn": ["7.0.6"],
    "esbuild": ["0.27.3"],
    "fast-copy": ["4.0.3"],
    "fast-uri": ["3.1.2"],
    "fast-xml-parser": ["5.10.1"],
    "glob": ["10.5.0"],
    "js-yaml": ["4.2.0"],
    "linkify-it": ["5.0.1"],
    "markdown-it": ["14.2.0"],
    "minimatch": ["10.2.5", "9.0.9"],
    "nanoid": ["3.3.14"],
    "orval": ["8.18.0"],
    "postcss": ["8.5.15"],
    "postcss-selector-parser": ["6.0.10"],
    "proxy-addr": ["2.0.7"],
    "qs": ["6.15.2"],
    "source-map-js": ["1.2.1"],
    "undici": ["6.19.7"],
    "uuid": ["9.0.1"],
    "vite": ["7.3.5"],
    "websocket-driver": ["0.7.5"],
    "xlsx": ["0.18.5"],
    "zod": ["3.25.76"],
  };
  const files = dependencyFiles();
  assert.ok(files.filter(path => path.pathname.endsWith("/package.json")).length >= 18);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const [name, versions] of Object.entries(reported)) {
      for (const version of versions) {
        const pin = new RegExp(
          `(?:^|[\\s'"/])${escape(name)}(?:@|['"]?:\\s*['"]?[~^]?)${escape(version)}(?![\\d.])`,
          "m",
        );
        assert.ok(!pin.test(content), `${file.pathname} still references ${name}@${version}`);
      }
    }
  }
});

test("lockfile keeps reported dependencies on patched release lines", () => {
  const floors = {
    "@fastify/busboy": "3.2.2",
    "@grpc/grpc-js": "1.14.5",
    "baseline-browser-mapping": "2.11.0",
    "body-parser": "2.4.0",
    "browserslist": "4.28.7",
    "cross-spawn": "7.1.0",
    "esbuild": "0.28.1",
    "fast-copy": "4.1.0",
    "fast-uri": "3.1.9",
    "fast-xml-parser": "5.12.0",
    "glob": "13.0.7",
    "js-yaml": "4.3.2",
    "linkify-it": "5.0.2",
    "markdown-it": "14.3.3",
    "minimatch": "11.0.8",
    "orval": "8.22.0",
    "postcss": "8.5.23",
    "postcss-selector-parser": "6.1.5",
    "proxy-addr": "2.0.8",
    "qs": "6.16.1",
    "source-map-js": "1.2.2",
    "undici": "6.29.1",
    "uuid": "11.1.1",
    "vite": "7.3.7",
    "websocket-driver": "0.8.1",
    "zod": "4.6.6",
  };
  let checked = 0;
  for (const match of lock.matchAll(/^ {2}['"]?([^'"\n]+?)@(\d+\.\d+\.\d+)(?:\([^'\n]*\))?['"]?:\s*$/gm)) {
    const [, name, version] = match;
    const floor = name === "brace-expansion"
      ? (version.startsWith("2.") ? "2.1.7" : "5.0.12")
      : name === "nanoid"
        ? (version.startsWith("3.") ? "3.3.18" : "5.0.9")
        : floors[name];
    if (!floor) continue;
    assert.ok(atLeast(version, floor), `${name}@${version} must be >= ${floor}`);
    checked++;
  }
  assert.ok(checked >= 25, "must inspect the resolved dependency graph, not just manifest ranges");
  assert.ok(!lock.includes("xlsx@0.18.5"), "abandoned npm SheetJS must not return");
});

for (const bookType of ["xlsx", "xls", "csv"]) {
  test(`patched official SheetJS preserves ${bookType} import/export`, () => {
    const XLSX = admin("xlsx");
    assert.equal(XLSX.version, "0.20.3");
    const manifest = admin("./package.json");
    assert.equal(manifest.dependencies.xlsx, "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz");
    const rows = [
      ["Phone Number", "Customer Name", "Points"],
      ["09123456789", "Sample Customer", 125.5],
      ["09000000000", "Zero Points", 0],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Customers");
    const bytes = XLSX.write(book, { type: "buffer", bookType });
    const restored = XLSX.read(bytes, { type: "buffer", raw: true });
    assert.deepEqual(XLSX.utils.sheet_to_json(restored.Sheets.Customers ?? restored.Sheets[restored.SheetNames[0]], {
      header: 1,
      defval: "",
    }), bookType === "csv" ? rows.map(row => row.map(String)) : rows);
    assert.equal(XLSX.utils.format_cell(sheet.A2), "09123456789");
  });
}

test("Zod 4 and the form resolver still return login validation errors", async () => {
  const { z } = admin("zod");
  const { zodResolver } = admin("@hookform/resolvers/zod");
  const schema = z.object({
    username: z.string().min(1, "Username is required"),
    password: z.string().min(1, "Password is required"),
  });
  const resolve = zodResolver(schema);
  const options = { fields: {}, shouldUseNativeValidation: false };
  const invalid = await resolve({ username: "", password: "" }, {}, options);
  assert.equal(invalid.errors.username.message, "Username is required");
  assert.equal(invalid.errors.password.message, "Password is required");
  const values = { username: "sample", password: "not-a-real-password" };
  assert.deepEqual(await resolve(values, {}, options), { errors: {}, values });
});

test("regenerated API schemas retain request coercion and validation", async () => {
  const schemas = await import("../lib/api-zod/src/generated/api.ts");
  assert.equal(schemas.StationLoginBody.safeParse({ username: "sample" }).success, false);
  assert.equal(schemas.StationLoginBody.safeParse({ username: "sample", password: "sample" }).success, true);
  assert.equal(schemas.VerifyPinBody.safeParse({ stationId: 1, pin: "1234" }).success, true);
  assert.equal(schemas.VerifyPinBody.safeParse({ stationId: 1, pin: "12" }).success, false);
  assert.equal(schemas.GetStationTransactionsParams.parse({ stationId: "12" }).stationId, 12);
});
