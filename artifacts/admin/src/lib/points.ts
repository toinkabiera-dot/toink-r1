//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera

/** Discard every loyalty-point digit after the third decimal place. */
export function truncatePoints(value: number): number {
  if (!Number.isFinite(value)) return value;
  const truncated = Math.trunc(value * 1000) / 1000;
  return Object.is(truncated, -0) ? 0 : truncated;
}

export function formatPoints(value: number): string {
  return truncatePoints(value).toLocaleString(undefined, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}