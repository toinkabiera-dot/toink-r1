//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * Inactive Customer Cleanup
 *
 * Runs once every 24 hours. Permanently deletes any customer record whose
 * lastUpdatedDate (the last time points were added or updated) is more than
 * 365 days in the past. Customers with NULL lastUpdatedDate fall back to
 * createdAt for the comparison.
 *
 * No other tables, routes, or features are affected.
 */

import { db, customersTable } from "@workspace/db";
import { sql, or, isNull } from "drizzle-orm";
import { logger } from "./logger";

const INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function deleteInactiveCustomers(): Promise<void> {
  try {
    // Delete customers whose last points activity (or creation date for legacy
    // rows without a lastUpdatedDate) is strictly older than 365 days.
    const deleted = await db
      .delete(customersTable)
      .where(
        or(
          // Row has been stamped: use lastUpdatedDate
          sql`${customersTable.lastUpdatedDate} < NOW() - INTERVAL '365 days'`,
          // Legacy row (NULL lastUpdatedDate): fall back to createdAt
          sql`${customersTable.lastUpdatedDate} IS NULL AND ${customersTable.createdAt} < NOW() - INTERVAL '365 days'`,
        ),
      )
      .returning({ id: customersTable.id });

    if (deleted.length > 0) {
      logger.info({ count: deleted.length }, "Inactive customer cleanup: deleted records");
    } else {
      logger.info("Inactive customer cleanup: no inactive customers found");
    }
  } catch (err) {
    logger.error({ err }, "Inactive customer cleanup: error during deletion");
  }
}

/**
 * Call once from the server entry point.
 * Runs the cleanup immediately on startup, then every 24 hours thereafter.
 */
export function startInactiveCustomerCleanup(): void {
  // Run immediately so the first check happens at server start, then repeat daily.
  deleteInactiveCustomers();
  setInterval(deleteInactiveCustomers, INTERVAL_MS);
  logger.info("Inactive customer cleanup scheduler started (interval: 24h)");
}
