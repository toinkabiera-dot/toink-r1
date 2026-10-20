import { getStationAccessToken } from '@/lib/session';
import { getOfflineActions, putOfflineAction, removeOfflineAction } from '@/lib/offline-store';
import { syncOfflineEarnsCore } from '@/lib/offline-sync-core';

const activeSyncs = new Map<number, Promise<void>>();

export function syncOfflineEarns(stationId: number): Promise<void> {
  const active = activeSyncs.get(stationId);
  if (active) return active;

  const sync = syncOfflineEarnsCore(stationId, {
    isOnline: () => navigator.onLine,
    getAccessToken: getStationAccessToken,
    getActions: getOfflineActions,
    putAction: putOfflineAction,
    removeAction: removeOfflineAction,
    send: async (action, token) => fetch(`/api/customers/${action.customerId}/earn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          stationId: action.stationId,
          staffId: action.staffId,
          fuelType: action.fuelType,
          amount: action.amount,
          idempotencyKey: action.idempotencyKey,
          ...(action.message ? { message: action.message } : {}),
        }),
      }),
    notifyQueueUpdated: () => window.dispatchEvent(new Event('offline-queue-updated')),
  }).finally(() => {
    activeSyncs.delete(stationId);
  });

  activeSyncs.set(stationId, sync);
  return sync;
}
