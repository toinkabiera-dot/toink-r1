import { db, fuelLevelsTable } from "@workspace/db";
import { lt } from "drizzle-orm";
import { logger } from "./logger";
import { fuelLevelRetentionCutoff } from "./fuel-level-retention";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function deleteExpiredFuelLevelLogs(): Promise<void> {
  try {
    const cutoff = fuelLevelRetentionCutoff(new Date());
    const deleted = await db
      .delete(fuelLevelsTable)
      .where(lt(fuelLevelsTable.createdAt, cutoff))
      .returning({ id: fuelLevelsTable.id });

    if (deleted.length > 0) {
      logger.info(
        { count: deleted.length },
        "Fuel-level log cleanup: deleted expired records",
      );
    } else {
      logger.info("Fuel-level log cleanup: no expired records");
    }
  } catch (err) {
    logger.error({ err }, "Fuel-level log cleanup: error during deletion");
  }
}

/** Run once at startup, then every 24 hours; only fuel-level rows are deleted. */
export function startFuelLevelCleanup(): void {
  void deleteExpiredFuelLevelLogs();
  setInterval(() => void deleteExpiredFuelLevelLogs(), CLEANUP_INTERVAL_MS);
  logger.info("Fuel-level log cleanup scheduler started (interval: 24h)");
}
