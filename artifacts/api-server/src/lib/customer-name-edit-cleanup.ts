import { db, customerNameEditsTable } from "@workspace/db";
import { lt } from "drizzle-orm";
import { logger } from "./logger";
import { customerNameEditRetentionCutoff } from "./customer-name-edit-retention";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function deleteExpiredCustomerNameEdits(): Promise<void> {
  try {
    const cutoff = customerNameEditRetentionCutoff(new Date());
    const deleted = await db
      .delete(customerNameEditsTable)
      .where(lt(customerNameEditsTable.createdAt, cutoff))
      .returning({ id: customerNameEditsTable.id });

    if (deleted.length > 0) {
      logger.info(
        { count: deleted.length },
        "Customer name-change report cleanup: deleted expired reports",
      );
    } else {
      logger.info("Customer name-change report cleanup: no expired reports");
    }
  } catch (err) {
    logger.error({ err }, "Customer name-change report cleanup: error during deletion");
  }
}

/** Run once at startup, then every 24 hours; only report rows are deleted. */
export function startCustomerNameEditCleanup(): void {
  void deleteExpiredCustomerNameEdits();
  setInterval(() => void deleteExpiredCustomerNameEdits(), CLEANUP_INTERVAL_MS);
  logger.info("Customer name-change report cleanup scheduler started (interval: 24h)");
}
