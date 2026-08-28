//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateNetPoints } from "../analytics-points";

describe("analytics net point accounting", () => {
  it("subtracts all redemptions and signed admin deductions", () => {
    assert.equal(calculateNetPoints(150, 40, -10), 100);
  });

  it("adds positive admin adjustments", () => {
    assert.equal(calculateNetPoints(100, 25, 15), 90);
  });

  it("handles periods containing only redemptions or adjustments", () => {
    assert.equal(calculateNetPoints(0, 20, 0), -20);
    assert.equal(calculateNetPoints(0, 0, -5), -5);
  });

  it("normalizes a signed redemption aggregate defensively", () => {
    assert.equal(calculateNetPoints(100, -30, 0), 70);
  });

  it("reconciles filtered station totals with an all-stations total", () => {
    const stationOne = calculateNetPoints(100, 20, -5);
    const stationTwo = calculateNetPoints(80, 30, 10);
    const allStations = calculateNetPoints(180, 50, 5);

    assert.equal(stationOne, 75);
    assert.equal(stationTwo, 60);
    assert.equal(allStations, stationOne + stationTwo);
  });
});