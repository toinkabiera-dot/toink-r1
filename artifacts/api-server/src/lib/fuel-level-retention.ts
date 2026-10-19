export function fuelLevelRetentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  const originalDay = cutoff.getDate();
  cutoff.setDate(1);
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  const lastDayOfTargetMonth = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth() + 1,
    0,
  ).getDate();
  cutoff.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return cutoff;
}
