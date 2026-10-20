import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tenYearSessionExpiry } from "../session-expiry.ts";

describe("fixed session expiration", () => {
  it("expires exactly ten calendar years after session creation", () => {
    const startedAt = new Date("2026-10-20T12:00:00.000Z");
    assert.equal(
      tenYearSessionExpiry(startedAt).toISOString(),
      "2036-10-20T12:00:00.000Z",
    );
  });

  it("clamps leap-day logins to the last valid day in the target month", () => {
    const startedAt = new Date("2024-02-29T12:00:00.000Z");
    assert.equal(
      tenYearSessionExpiry(startedAt).toISOString(),
      "2034-02-28T12:00:00.000Z",
    );
  });
});
