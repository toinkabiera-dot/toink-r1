//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { db, duplicateAlertsTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";

const INTERVAL_MS = 24 * 60 * 60 * 1000;

async function purgeExpiredDeletedAlerts(): Promise<void> {
  try {
    const deleted = await db.delete(duplicateAlertsTable)
      .where(andExpired())
      .returning({ id: duplicateAlertsTable.id });
    if (deleted.length) {
      logger.info({ count: deleted.length }, "Duplicate alert cleanup: purged expired deleted alerts");
    }
  } catch (err) {
    logger.error({ err }, "Duplicate alert cleanup: failed to purge expired alerts");
  }
}

function andExpired() {
  return sql`${duplicateAlertsTable.status} = 'deleted'
    AND ${duplicateAlertsTable.deletedAt} < NOW() - INTERVAL '30 days'`;
}

export function startDuplicateAlertCleanup(): void {
  void purgeExpiredDeletedAlerts();
  setInterval(purgeExpiredDeletedAlerts, INTERVAL_MS);
  logger.info("Duplicate alert cleanup scheduler started (interval: 24h)");
}
