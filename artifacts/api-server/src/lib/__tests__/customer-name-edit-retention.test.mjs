import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerNameEditRetentionCutoff } from "../customer-name-edit-retention.ts";

describe("customer name-change report retention", () => {
  it("uses a five-calendar-month cutoff and preserves the day where possible", () => {
    const now = new Date(2026, 9, 19, 12);

    assert.equal(
      customerNameEditRetentionCutoff(now).getTime(),
      new Date(2026, 4, 19, 12).getTime(),
    );
  });

  it("clamps to the last day when the target month is shorter", () => {
    const now = new Date(2026, 6, 31, 12);

    assert.equal(
      customerNameEditRetentionCutoff(now).getTime(),
      new Date(2026, 1, 28, 12).getTime(),
    );
  });
});
