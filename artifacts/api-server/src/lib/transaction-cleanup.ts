import { and, inArray, isNotNull, lte } from "drizzle-orm";
import { db, earnApprovalsTable, transactionsTable } from "@workspace/db";
import { logger } from "./logger";
import { getTransactionRestoreCutoff } from "./transaction-retention";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

async function purgeExpiredVoidedTransactions(): Promise<void> {
  try {
    const deletedCount = await db.transaction(async (tx) => {
      const cutoff = getTransactionRestoreCutoff();
      const expired = await tx
        .select({ id: transactionsTable.id })
        .from(transactionsTable)
        .where(and(
          isNotNull(transactionsTable.voidedAt),
          lte(transactionsTable.voidedAt, cutoff),
        ))
        .for("update");

      if (expired.length === 0) return 0;

      const expiredIds = expired.map((transaction) => transaction.id);

      // Preserve approval records while removing their optional transaction links.
      await tx.update(earnApprovalsTable)
        .set({ matchedTransactionId: null })
        .where(inArray(earnApprovalsTable.matchedTransactionId, expiredIds));
      await tx.update(earnApprovalsTable)
        .set({ transactionId: null })
        .where(inArray(earnApprovalsTable.transactionId, expiredIds));

      const deleted = await tx.delete(transactionsTable)
        .where(and(
          inArray(transactionsTable.id, expiredIds),
          isNotNull(transactionsTable.voidedAt),
          lte(transactionsTable.voidedAt, cutoff),
        ))
        .returning({ id: transactionsTable.id });

      return deleted.length;
    });

    if (deletedCount > 0) {
      logger.info({ count: deletedCount }, "Transaction cleanup: permanently deleted expired voided transactions");
    }
  } catch (err) {
    logger.error({ err }, "Transaction cleanup: failed to purge expired voided transactions");
  }
}

export function startTransactionCleanup(): void {
  void purgeExpiredVoidedTransactions();
  setInterval(purgeExpiredVoidedTransactions, CLEANUP_INTERVAL_MS);
  logger.info("Transaction cleanup scheduler started (interval: 1h)");
}
