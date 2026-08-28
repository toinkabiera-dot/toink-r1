//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { truncatePoints } from "./points";

/**
 * Analytics reports net point movement:
 * earned points − all redeemed points + signed admin adjustments.
 */
export function calculateNetPoints(
  totalPointsEarned: number,
  totalPointsRedeemed: number,
  manualAdjustment = 0,
): number {
  return truncatePoints(
    totalPointsEarned - Math.abs(totalPointsRedeemed) + manualAdjustment,
  );
}