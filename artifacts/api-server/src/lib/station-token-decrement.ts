//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * Station Token Decrement
 *
 * Runs once every 24 hours. Subtracts 1 token from every station whose token
 * count is above 0. Tokens floor at 0 — they never go negative.
 *
 * No other tables, routes, or features are affected.
 */

import { db, stationsTable } from "@workspace/db";
import { sql, gt } from "drizzle-orm";
import { logger } from "./logger";

const INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function decrementStationTokens(): Promise<void> {
  try {
    const updated = await db
      .update(stationsTable)
      .set({ tokens: sql`GREATEST(${stationsTable.tokens} - 1, 0)` })
      .where(gt(stationsTable.tokens, 0))
      .returning({ id: stationsTable.id, tokens: stationsTable.tokens });

    if (updated.length > 0) {
      logger.info({ count: updated.length }, "Station token decrement: decremented tokens");
    } else {
      logger.info("Station token decrement: no stations with tokens > 0");
    }
  } catch (err) {
    logger.error({ err }, "Station token decrement: error during update");
  }
}

/**
 * Call once from the server entry point.
 * Runs the decrement immediately on startup, then every 24 hours thereafter.
 */
export function startStationTokenDecrement(): void {
  // Run immediately so tokens are current from the first server start of the day,
  // then repeat every 24 hours.
  decrementStationTokens();
  setInterval(decrementStationTokens, INTERVAL_MS);
  logger.info("Station token decrement scheduler started (interval: 24h)");
}
