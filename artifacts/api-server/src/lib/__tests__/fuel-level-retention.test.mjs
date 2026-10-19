import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fuelLevelRetentionCutoff } from "../fuel-level-retention.ts";

describe("fuel-level retention", () => {
  it("uses a one-calendar-year cutoff", () => {
    const now = new Date(2026, 9, 19, 12);

    assert.equal(
      fuelLevelRetentionCutoff(now).getTime(),
      new Date(2025, 9, 19, 12).getTime(),
    );
  });

  it("clamps leap-day cutoffs to the last valid day", () => {
    const now = new Date(2024, 1, 29, 12);

    assert.equal(
      fuelLevelRetentionCutoff(now).getTime(),
      new Date(2023, 1, 28, 12).getTime(),
    );
  });
});
