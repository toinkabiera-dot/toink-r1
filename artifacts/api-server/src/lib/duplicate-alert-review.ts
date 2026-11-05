export const DUPLICATE_ALERT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function getDuplicateAlertRetentionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - DUPLICATE_ALERT_RETENTION_MS);
}

export interface DuplicateAlertForReview {
  id: number;
  stationId: number;
  customerId: number;
  staffId: number | null;
  fuelType: string;
  amount: number;
  points: number;
  staffMessage: string | null;
  idempotencyKey: string | null;
  createdAt: Date;
  customerName: string;
}

/**
 * Approval must run inside a database transaction. The pending-alert lookup
 * must lock the row so retries cannot credit or record the same alert twice.
 */
export interface DuplicateAlertReviewRepository {
  findPendingAlertForUpdate(stationId: number, alertId: number): Promise<DuplicateAlertForReview | undefined>;
  addCustomerPoints(customerId: number, points: number): Promise<number | undefined>;
  insertEarnTransaction(alert: DuplicateAlertForReview, balanceAfter: number): Promise<number>;
  removeAlert(alertId: number): Promise<void>;
  softDeletePendingAlert(stationId: number, alertId: number): Promise<boolean>;
  restoreDeletedAlertBefore(stationId: number, alertId: number, cutoff: Date): Promise<boolean>;
}

export interface DuplicateAlertCleanupRepository {
  purgeDeletedAlertsThrough(cutoff: Date): Promise<number>;
}

export async function purgeExpiredDuplicateAlerts(
  repository: DuplicateAlertCleanupRepository,
  now = new Date(),
): Promise<number> {
  return repository.purgeDeletedAlertsThrough(getDuplicateAlertRetentionCutoff(now));
}

export type ApproveDuplicateAlertResult =
  | { kind: "not_found" }
  | { kind: "staff_not_found" }
  | { kind: "customer_not_found" }
  | { kind: "approved"; transactionId: number; newBalance: number; points: number; customerName: string };

export async function approvePendingDuplicateAlert(
  repository: Pick<
    DuplicateAlertReviewRepository,
    "findPendingAlertForUpdate" | "addCustomerPoints" | "insertEarnTransaction" | "removeAlert"
  >,
  stationId: number,
  alertId: number,
): Promise<ApproveDuplicateAlertResult> {
  const alert = await repository.findPendingAlertForUpdate(stationId, alertId);
  if (!alert) return { kind: "not_found" };
  if (alert.staffId === null) return { kind: "staff_not_found" };

  const newBalance = await repository.addCustomerPoints(alert.customerId, alert.points);
  if (newBalance === undefined) return { kind: "customer_not_found" };

  const transactionId = await repository.insertEarnTransaction(alert, newBalance);
  await repository.removeAlert(alert.id);
  return { kind: "approved", transactionId, newBalance, points: alert.points, customerName: alert.customerName };
}

export async function softDeletePendingDuplicateAlert(
  repository: Pick<DuplicateAlertReviewRepository, "softDeletePendingAlert">,
  stationId: number,
  alertId: number,
): Promise<boolean> {
  return repository.softDeletePendingAlert(stationId, alertId);
}

export async function restoreDeletedDuplicateAlert(
  repository: Pick<DuplicateAlertReviewRepository, "restoreDeletedAlertBefore">,
  stationId: number,
  alertId: number,
  now = new Date(),
): Promise<boolean> {
  return repository.restoreDeletedAlertBefore(
    stationId,
    alertId,
    getDuplicateAlertRetentionCutoff(now),
  );
}
