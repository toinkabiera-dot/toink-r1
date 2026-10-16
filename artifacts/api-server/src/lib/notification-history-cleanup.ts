import { cleanupNotificationHistory } from "./fcm";
import { logger } from "./logger";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function runNotificationHistoryCleanup(): Promise<void> {
  try {
    const deletedCount = await cleanupNotificationHistory();
    if (deletedCount > 0) {
      logger.info(
        { count: deletedCount },
        "Notification history cleanup: deleted records",
      );
    } else {
      logger.info("Notification history cleanup: no records to delete");
    }
  } catch (err) {
    logger.error({ err }, "Notification history cleanup: error during deletion");
  }
}

/** Run immediately at startup, then once per day. */
export function startNotificationHistoryCleanup(): void {
  void runNotificationHistoryCleanup();
  setInterval(() => void runNotificationHistoryCleanup(), CLEANUP_INTERVAL_MS);
  logger.info("Notification history cleanup scheduler started (interval: 24h)");
}
