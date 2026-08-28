//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera

/** Keep loyalty point values at three decimal places without rounding up. */
export function truncatePoints(value: number): number {
  if (!Number.isFinite(value)) return value;
  const truncated = Math.trunc(value * 1000) / 1000;
  return Object.is(truncated, -0) ? 0 : truncated;
}