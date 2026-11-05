import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  approvePendingDuplicateAlert,
  getDuplicateAlertRetentionCutoff,
  purgeExpiredDuplicateAlerts,
  restoreDeletedDuplicateAlert,
  softDeletePendingDuplicateAlert,
  type DuplicateAlertForReview,
  type DuplicateAlertReviewRepository,
} from "../duplicate-alert-review.ts";

const now = new Date("2026-11-04T12:00:00.000Z");
const freshAlert: DuplicateAlertForReview = {
  id: 12,
  stationId: 4,
  customerId: 31,
  staffId: 8,
  fuelType: "diesel",
  amount: 14,
  points: 21,
  staffMessage: null,
  idempotencyKey: "station-4-entry-12",
  createdAt: new Date("2026-11-04T11:58:00.000Z"),
  customerName: "Sample Customer",
};

class MemoryReviewRepository implements DuplicateAlertReviewRepository {
  alerts = new Map<number, DuplicateAlertForReview & { status: "pending" | "deleted"; deletedAt: Date | null }>();
  balances = new Map<number, number>([[freshAlert.customerId, 50]]);
  transactions: Array<{ alertId: number; points: number; balanceAfter: number }> = [];

  constructor() {
    this.alerts.set(freshAlert.id, { ...freshAlert, status: "pending", deletedAt: null });
  }

  async findPendingAlertForUpdate(stationId: number, alertId: number) {
    const alert = this.alerts.get(alertId);
    return alert?.stationId === stationId && alert.status === "pending" ? { ...alert } : undefined;
  }

  async addCustomerPoints(customerId: number, points: number) {
    const balance = this.balances.get(customerId);
    if (balance === undefined) return undefined;
    const nextBalance = balance + points;
    this.balances.set(customerId, nextBalance);
    return nextBalance;
  }

  async insertEarnTransaction(alert: DuplicateAlertForReview, balanceAfter: number) {
    this.transactions.push({ alertId: alert.id, points: alert.points, balanceAfter });
    return this.transactions.length;
  }

  async removeAlert(alertId: number) {
    this.alerts.delete(alertId);
  }

  async softDeletePendingAlert(stationId: number, alertId: number) {
    const alert = this.alerts.get(alertId);
    if (!alert || alert.stationId !== stationId || alert.status !== "pending") return false;
    alert.status = "deleted";
    alert.deletedAt = now;
    return true;
  }

  async restoreDeletedAlertBefore(stationId: number, alertId: number, cutoff: Date) {
    const alert = this.alerts.get(alertId);
    if (
      !alert ||
      alert.stationId !== stationId ||
      alert.status !== "deleted" ||
      !alert.deletedAt ||
      alert.deletedAt <= cutoff
    ) {
      return false;
    }
    alert.status = "pending";
    alert.deletedAt = null;
    return true;
  }

  async purgeDeletedAlertsThrough(cutoff: Date) {
    let count = 0;
    for (const [id, alert] of this.alerts) {
      if (alert.status === "deleted" && alert.deletedAt && alert.deletedAt <= cutoff) {
        this.alerts.delete(id);
        count += 1;
      }
    }
    return count;
  }
}

describe("duplicate alert approval", () => {
  it("credits points and records exactly one earn transaction, including on retry", async () => {
    const repository = new MemoryReviewRepository();

    const approved = await approvePendingDuplicateAlert(repository, freshAlert.stationId, freshAlert.id);
    const retried = await approvePendingDuplicateAlert(repository, freshAlert.stationId, freshAlert.id);

    assert.deepEqual(approved, {
      kind: "approved",
      transactionId: 1,
      newBalance: 71,
      points: freshAlert.points,
      customerName: freshAlert.customerName,
    });
    assert.deepEqual(retried, { kind: "not_found" });
    assert.equal(repository.balances.get(freshAlert.customerId), 71);
    assert.deepEqual(repository.transactions, [
      { alertId: freshAlert.id, points: freshAlert.points, balanceAfter: 71 },
    ]);
  });
});

describe("duplicate alert delete and restore", () => {
  it("soft-deletes without crediting points, then restores to pending review", async () => {
    const repository = new MemoryReviewRepository();

    assert.equal(await softDeletePendingDuplicateAlert(repository, freshAlert.stationId, freshAlert.id), true);
    assert.equal(repository.alerts.get(freshAlert.id)?.status, "deleted");
    assert.equal(repository.balances.get(freshAlert.customerId), 50);
    assert.equal(repository.transactions.length, 0);

    assert.equal(await restoreDeletedDuplicateAlert(repository, freshAlert.stationId, freshAlert.id, now), true);
    assert.equal(repository.alerts.get(freshAlert.id)?.status, "pending");
    assert.equal(repository.alerts.get(freshAlert.id)?.deletedAt, null);
    assert.equal(repository.balances.get(freshAlert.customerId), 50);
    assert.equal(repository.transactions.length, 0);
  });

  it("allows restore before 30 days but rejects the exact expiry and older alerts", async () => {
    const cutoff = getDuplicateAlertRetentionCutoff(now);
    const repository = new MemoryReviewRepository();
    const alert = repository.alerts.get(freshAlert.id)!;
    alert.status = "deleted";
    alert.deletedAt = new Date(cutoff.getTime() + 1);

    assert.equal(await restoreDeletedDuplicateAlert(repository, freshAlert.stationId, freshAlert.id, now), true);

    alert.status = "deleted";
    alert.deletedAt = cutoff;
    assert.equal(await restoreDeletedDuplicateAlert(repository, freshAlert.stationId, freshAlert.id, now), false);
    alert.deletedAt = new Date(cutoff.getTime() - 1);
    assert.equal(await restoreDeletedDuplicateAlert(repository, freshAlert.stationId, freshAlert.id, now), false);
    assert.equal(cutoff.toISOString(), "2026-10-05T12:00:00.000Z");
  });

  it("purges deleted alerts at or after the 30-day expiry, but keeps pending alerts", async () => {
    const repository = new MemoryReviewRepository();
    const cutoff = getDuplicateAlertRetentionCutoff(now);
    const withinWindow = { ...freshAlert, id: 13, status: "deleted" as const, deletedAt: new Date(cutoff.getTime() + 1) };
    const exactlyExpired = { ...freshAlert, id: 14, status: "deleted" as const, deletedAt: cutoff };
    const olderDeleted = { ...freshAlert, id: 15, status: "deleted" as const, deletedAt: new Date(cutoff.getTime() - 1) };
    const oldPending = { ...freshAlert, id: 16, status: "pending" as const, deletedAt: new Date(cutoff.getTime() - 1) };
    for (const alert of [withinWindow, exactlyExpired, olderDeleted, oldPending]) {
      repository.alerts.set(alert.id, alert);
    }

    assert.equal(await purgeExpiredDuplicateAlerts(repository, now), 2);
    assert.equal(repository.alerts.has(withinWindow.id), true);
    assert.equal(repository.alerts.has(exactlyExpired.id), false);
    assert.equal(repository.alerts.has(olderDeleted.id), false);
    assert.equal(repository.alerts.has(oldPending.id), true);
  });

  it("does not delete or restore an alert belonging to another station", async () => {
    const repository = new MemoryReviewRepository();

    assert.equal(await softDeletePendingDuplicateAlert(repository, 999, freshAlert.id), false);
    assert.equal(await restoreDeletedDuplicateAlert(repository, 999, freshAlert.id, now), false);
    assert.equal(repository.alerts.get(freshAlert.id)?.status, "pending");
    assert.equal(repository.balances.get(freshAlert.customerId), 50);
    assert.equal(repository.transactions.length, 0);
  });
});
