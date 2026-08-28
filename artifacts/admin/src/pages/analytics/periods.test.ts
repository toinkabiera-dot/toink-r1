//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import assert from "node:assert/strict";
import { philippinesToday, resolvePeriod } from "./periods.ts";

const beforeCutoff = new Date("2026-08-28T04:59:59.999Z");
const atCutoff = new Date("2026-08-28T05:00:00.000Z");

assert.equal(philippinesToday(beforeCutoff), "2026-08-28");
assert.equal(philippinesToday(atCutoff), "2026-08-29");

const base = {
  periodOffset: 0,
  customMonth: "2026-08",
  customFrom: "2026-08-20",
  customTo: "2026-08-22",
};

assert.deepEqual(resolvePeriod({ ...base, periodFilter: "today", now: beforeCutoff }), {
  from: "2026-08-28",
  to: "2026-08-28",
  granularity: "day",
});
assert.deepEqual(resolvePeriod({ ...base, periodFilter: "today", now: atCutoff }), {
  from: "2026-08-29",
  to: "2026-08-29",
  granularity: "day",
});
assert.deepEqual(resolvePeriod({ ...base, periodFilter: "yesterday", now: atCutoff }), {
  from: "2026-08-28",
  to: "2026-08-28",
  granularity: "day",
});
assert.deepEqual(resolvePeriod({ ...base, periodFilter: "weekly", now: atCutoff }), {
  from: "2026-08-23",
  to: "2026-08-29",
  granularity: "day",
});
assert.deepEqual(resolvePeriod({ ...base, periodFilter: "weekly", periodOffset: -1, now: atCutoff }), {
  from: "2026-08-16",
  to: "2026-08-22",
  granularity: "day",
});
assert.deepEqual(resolvePeriod({ ...base, periodFilter: "customRange", periodOffset: -1, now: atCutoff }), {
  from: "2026-08-17",
  to: "2026-08-19",
  granularity: "day",
});

console.log("Analytics period cutoff and navigation checks passed.");