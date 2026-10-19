export const CUSTOMER_NAME_EDIT_RETENTION_MONTHS = 5;

export function customerNameEditRetentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  const originalDay = cutoff.getDate();
  cutoff.setDate(1);
  cutoff.setMonth(cutoff.getMonth() - CUSTOMER_NAME_EDIT_RETENTION_MONTHS);
  const lastDayOfTargetMonth = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth() + 1,
    0,
  ).getDate();
  cutoff.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return cutoff;
}
