import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';

globalThis.window = globalThis;

const databaseName = 'r1-mobile-offline';
const databaseUrl = new URL('../src/lib/offline-store.ts', import.meta.url);
const syncCoreUrl = new URL('../src/lib/offline-sync-core.ts', import.meta.url);

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Offline database deletion was blocked.'));
  });
}

function sampleEarn(overrides = {}) {
  return {
    id: 'earn-stable-key-1',
    kind: 'earn',
    idempotencyKey: '0e1b4ec2-bbd7-43d0-a18d-6eb28622a9b1',
    stationId: 7,
    customerId: 41,
    staffId: 5,
    fuelType: 'unleaded',
    amount: 12.5,
    status: 'queued',
    createdAt: '2026-10-20T08:00:00.000Z',
    ...overrides,
  };
}

test('offline earns survive module reload in IndexedDB with the original idempotency key', async () => {
  await deleteDatabase();
  const storeBeforeReload = await import(`${databaseUrl.href}?before-reload`);
  const queued = sampleEarn();

  await storeBeforeReload.putOfflineAction(queued);

  const storeAfterReload = await import(`${databaseUrl.href}?after-reload`);
  const restored = await storeAfterReload.getOfflineActions(7);

  assert.deepEqual(restored, [queued]);
  assert.equal(restored[0].idempotencyKey, queued.idempotencyKey);
  await deleteDatabase();
});

test('a committed earn with a lost response retries with the same key and awards only once', async () => {
  await deleteDatabase();
  const store = await import(`${databaseUrl.href}?retry-test`);
  const { syncOfflineEarnsCore } = await import(syncCoreUrl.href);
  const action = sampleEarn();
  await store.putOfflineAction(action);

  const serverTransactions = new Map();
  const sentKeys = [];
  let loseFirstResponse = true;
  const dependencies = {
    isOnline: () => true,
    getAccessToken: async () => 'test-session',
    getActions: store.getOfflineActions,
    putAction: store.putOfflineAction,
    removeAction: store.removeOfflineAction,
    async send(retryAction, token) {
      assert.equal(token, 'test-session');
      sentKeys.push(retryAction.idempotencyKey);
      if (!serverTransactions.has(retryAction.idempotencyKey)) {
        serverTransactions.set(retryAction.idempotencyKey, { pointsAwarded: 12.5 });
      }
      if (loseFirstResponse) {
        loseFirstResponse = false;
        throw new Error('The server committed, but the response was lost.');
      }
      return { ok: true, status: 200 };
    },
    notifyQueueUpdated() {},
  };

  await syncOfflineEarnsCore(7, dependencies);
  const afterLostResponse = await store.getOfflineActions(7);
  assert.equal(afterLostResponse.length, 1);
  assert.equal(afterLostResponse[0].status, 'queued');
  assert.match(afterLostResponse[0].lastError, /response was lost/);

  await syncOfflineEarnsCore(7, dependencies);
  assert.deepEqual(sentKeys, [action.idempotencyKey, action.idempotencyKey]);
  assert.equal(serverTransactions.size, 1);
  assert.equal((await store.getOfflineActions(7)).length, 0);

  await syncOfflineEarnsCore(7, dependencies);
  assert.equal(serverTransactions.size, 1);
  await deleteDatabase();
});

test('retryable server errors and permanent rejections stay visible in the queue', async () => {
  const { syncOfflineEarnsCore } = await import(syncCoreUrl.href);
  let action = sampleEarn();
  const saved = [];
  let status = 503;
  const dependencies = {
    isOnline: () => true,
    getAccessToken: async () => 'test-session',
    getActions: async () => [action],
    putAction: async (nextAction) => { action = nextAction; saved.push(nextAction); },
    removeAction: async () => { action = null; },
    send: async () => ({ ok: false, status }),
    notifyQueueUpdated() {},
  };

  await syncOfflineEarnsCore(7, dependencies);
  assert.equal(action.status, 'queued');
  assert.match(action.lastError, /503/);
  assert.equal(saved.length, 1);

  status = 400;
  await syncOfflineEarnsCore(7, dependencies);
  assert.equal(action.status, 'needs_attention');
  assert.match(action.lastError, /400/);
  assert.equal(saved.length, 2);
});
