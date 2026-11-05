export const TRANSACTION_RESTORE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function getTransactionRestoreCutoff(now = new Date()): Date {
  return new Date(now.getTime() - TRANSACTION_RESTORE_WINDOW_MS);
}

export function isTransactionRestorable(voidedAt: Date, now = new Date()): boolean {
  return voidedAt > getTransactionRestoreCutoff(now);
}
