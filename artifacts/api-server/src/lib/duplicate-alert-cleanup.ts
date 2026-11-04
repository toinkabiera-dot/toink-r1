//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { db, duplicateAlertsTable } from "@workspace/db";
import { and, eq, lte } from "drizzle-orm";
import { logger } from "./logger";
import { purgeExpiredDuplicateAlerts } from "./duplicate-alert-review";

const INTERVAL_MS = 24 * 60 * 60 * 1000;

async function purgeExpiredDeletedAlerts(): Promise<void> {
  try {
    const count = await purgeExpiredDuplicateAlerts({
      purgeDeletedAlertsThrough: async (cutoff) => {
        const deleted = await db.delete(duplicateAlertsTable)
          .where(and(
            eq(duplicateAlertsTable.status, "deleted"),
            lte(duplicateAlertsTable.deletedAt, cutoff),
          ))
          .returning({ id: duplicateAlertsTable.id });
        return deleted.length;
      },
    });
    if (count) {
      logger.info({ count }, "Duplicate alert cleanup: purged expired deleted alerts");
    }
  } catch (err) {
    logger.error({ err }, "Duplicate alert cleanup: failed to purge expired alerts");
  }
}

export function startDuplicateAlertCleanup(): void {
  void purgeExpiredDeletedAlerts();
  setInterval(purgeExpiredDeletedAlerts, INTERVAL_MS);
  logger.info("Duplicate alert cleanup scheduler started (interval: 24h)");
}
