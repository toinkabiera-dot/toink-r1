export interface NotificationWithTimestamp {
  id: number;
  timestamp: number;
}

export const NOTIFICATION_HISTORY_LIMIT = 100;
export const NOTIFICATION_HISTORY_TRIM_TO = 50;
export const NOTIFICATION_RETENTION_MONTHS = 5;

export function notificationRetentionCutoff(now: number): number {
  const cutoff = new Date(now);
  const originalDay = cutoff.getDate();
  cutoff.setDate(1);
  cutoff.setMonth(cutoff.getMonth() - NOTIFICATION_RETENTION_MONTHS);
  const lastDayOfTargetMonth = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth() + 1,
    0,
  ).getDate();
  cutoff.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return cutoff.getTime();
}

export function applyNotificationHistoryRetention<T extends NotificationWithTimestamp>(
  history: T[],
  now = Date.now(),
): { items: T[]; deletedCount: number } {
  const cutoff = notificationRetentionCutoff(now);
  const withinAgeLimit = history
    .filter(item => Number.isFinite(item.timestamp) && item.timestamp >= cutoff)
    .sort((a, b) => b.timestamp - a.timestamp || b.id - a.id);
  const items = withinAgeLimit.length >= NOTIFICATION_HISTORY_LIMIT
    ? withinAgeLimit.slice(0, NOTIFICATION_HISTORY_TRIM_TO)
    : withinAgeLimit;

  return { items, deletedCount: history.length - items.length };
}
