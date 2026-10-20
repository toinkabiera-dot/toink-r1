const SESSION_MAX_AGE_YEARS = 10;

/** Fixed lifetime measured from login/session creation; refreshes do not extend it. */
export function tenYearSessionExpiry(startedAt: Date): Date {
  const expiry = new Date(startedAt);
  const originalDay = expiry.getUTCDate();
  expiry.setUTCDate(1);
  expiry.setUTCFullYear(expiry.getUTCFullYear() + SESSION_MAX_AGE_YEARS);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth() + 1, 0),
  ).getUTCDate();
  expiry.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth));
  return expiry;
}
