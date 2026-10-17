import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyNotificationHistoryRetention,
  notificationRetentionCutoff,
} from "../notification-history-retention.ts";

const now = Date.UTC(2026, 9, 14, 12);

describe("notification history retention", () => {
  it("expires entries before the five-calendar-month cutoff, including at month ends", () => {
    const monthEndNow = Date.UTC(2026, 6, 31, 12);
    const expectedCutoff = Date.UTC(2026, 1, 28, 12);
    const monthEndCutoff = notificationRetentionCutoff(monthEndNow);
    assert.equal(monthEndCutoff, expectedCutoff);
    const history = [
      { id: 3, timestamp: monthEndNow },
      { id: 2, timestamp: expectedCutoff },
      { id: 1, timestamp: expectedCutoff - 1 },
    ];

    const result = applyNotificationHistoryRetention(history, monthEndNow);

    assert.deepEqual(result.items.map(item => item.id), [3, 2]);
    assert.equal(result.deletedCount, 1);
  });

  it("trims 100 retained entries to the newest 50", () => {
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

  it("keeps a notification in history after it has been marked read", () => {
    const readNotification = { id: 10, timestamp: now, isRead: true };

    const result = applyNotificationHistoryRetention([readNotification], now);

    assert.deepEqual(result.items, [readNotification]);
    assert.equal(result.deletedCount, 0);
  });
});
