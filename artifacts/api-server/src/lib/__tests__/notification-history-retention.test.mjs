import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyNotificationHistoryRetention,
  notificationRetentionCutoff,
} from "../notification-history-retention.ts";

const now = Date.UTC(2026, 9, 14, 12);

describe("notification history retention", () => {
  it("keeps entries younger than five calendar months and deletes older entries", () => {
    const cutoff = notificationRetentionCutoff(now);
    const history = [
      { id: 3, timestamp: now },
      { id: 2, timestamp: cutoff },
      { id: 1, timestamp: cutoff - 1 },
    ];

    const result = applyNotificationHistoryRetention(history, now);

    assert.deepEqual(result.items.map(item => item.id), [3, 2]);
    assert.equal(result.deletedCount, 1);
  });

  it("deletes the oldest 50 entries when the retained history reaches 100", () => {
    const history = Array.from({ length: 100 }, (_, index) => ({
      id: index + 1,
      timestamp: now - index * 1_000,
    }));

    const result = applyNotificationHistoryRetention(history, now);

    assert.equal(result.deletedCount, 50);
    assert.equal(result.items.length, 50);
    assert.equal(result.items[0].id, 1);
    assert.equal(result.items.at(-1)?.id, 50);
  });

  it("does not trim a history smaller than 100 entries", () => {
    const history = Array.from({ length: 99 }, (_, index) => ({
      id: index + 1,
      timestamp: now - index * 1_000,
    }));

    const result = applyNotificationHistoryRetention(history, now);

    assert.equal(result.deletedCount, 0);
    assert.equal(result.items.length, 99);
  });
});
