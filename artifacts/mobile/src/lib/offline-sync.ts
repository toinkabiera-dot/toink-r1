import { getStationAccessToken } from '@/lib/session';
import { getOfflineActions, putOfflineAction, removeOfflineAction } from '@/lib/offline-store';

export async function syncOfflineEarns(stationId: number): Promise<void> {
  if (!navigator.onLine) return;
  const token = await getStationAccessToken();
  if (!token) return;

  const actions = await getOfflineActions(stationId);
  for (const action of actions) {
    if (action.kind !== 'earn' || action.status !== 'queued') continue;
    try {
      const response = await fetch(`/api/customers/${action.customerId}/earn`, {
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
      });
      if (response.ok) {
        await removeOfflineAction(action.id);
      } else if (response.status >= 400 && response.status < 500 && response.status !== 401) {
        await putOfflineAction({ ...action, status: 'needs_attention', lastError: `Server rejected this earn (${response.status}).` });
      }
    } catch {
      // Keep queued. The next online event or app open will retry with the same key.
    }
  }
  window.dispatchEvent(new Event('offline-queue-updated'));
}
