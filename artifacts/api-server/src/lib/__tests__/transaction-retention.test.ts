import assert from "node:assert/strict";
import test from "node:test";
import {
  getTransactionRestoreCutoff,
  isTransactionRestorable,
  TRANSACTION_RESTORE_WINDOW_MS,
} from "../transaction-retention.ts";

test("transaction restore window lasts 30 days", () => {
  const now = new Date("2026-11-05T00:00:00.000Z");
  const cutoff = getTransactionRestoreCutoff(now);

  assert.equal(now.getTime() - cutoff.getTime(), TRANSACTION_RESTORE_WINDOW_MS);
});

test("restore is allowed before the 30-day cutoff but not at or after expiry", () => {
  const now = new Date("2026-11-05T00:00:00.000Z");
  const cutoff = getTransactionRestoreCutoff(now);

  assert.equal(isTransactionRestorable(new Date(cutoff.getTime() + 1), now), true);
  assert.equal(isTransactionRestorable(cutoff, now), false);
  assert.equal(isTransactionRestorable(new Date(cutoff.getTime() - 1), now), false);
});
