import type { OfflineAction } from './offline-store';

interface SyncResponse {
  ok: boolean;
  status: number;
}

interface SyncDependencies {
  isOnline: () => boolean;
  getAccessToken: () => Promise<string | null>;
  getActions: (stationId: number) => Promise<OfflineAction[]>;
  putAction: (action: OfflineAction) => Promise<void>;
  removeAction: (id: string) => Promise<void>;
  send: (action: Extract<OfflineAction, { kind: 'earn' }>, token: string) => Promise<SyncResponse>;
  notifyQueueUpdated: () => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'The connection failed before the server confirmed this earn.';
}

export async function syncOfflineEarnsCore(
  stationId: number,
  dependencies: SyncDependencies,
): Promise<void> {
  if (!dependencies.isOnline()) return;
  const token = await dependencies.getAccessToken();
  if (!token) return;

  const actions = await dependencies.getActions(stationId);
  try {
    for (const action of actions) {
      if (action.kind !== 'earn' || action.status !== 'queued') continue;

      try {
        const response = await dependencies.send(action, token);
        if (response.ok) {
          await dependencies.removeAction(action.id);
          continue;
        }

        const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
        await dependencies.putAction({
          ...action,
          status: retryable || response.status === 401 ? 'queued' : 'needs_attention',
          lastError: response.status === 401
            ? 'Your station session needs to be refreshed before this earn can sync.'
            : `The server did not accept this earn (HTTP ${response.status}).`,
        });
      } catch (error) {
        await dependencies.putAction({
          ...action,
          status: 'queued',
          lastError: errorMessage(error),
        });
      }
    }
  } finally {
    dependencies.notifyQueueUpdated();
  }
}
