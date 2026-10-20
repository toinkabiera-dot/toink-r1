export interface CachedCustomer {
  id: number;
  stationId: number;
  fullName: string;
  phone: string;
  points: number;
  qrCode: string;
  createdAt: string;
}

interface OfflineActionBase {
  id: string;
  stationId: number;
  customerId: number;
  staffId: number;
  createdAt: string;
}

export interface OfflineEarnAction extends OfflineActionBase {
  kind: 'earn';
  idempotencyKey: string;
  fuelType: 'unleaded' | 'diesel' | 'premium';
  amount: number;
  message?: string;
  status: 'queued' | 'needs_attention';
  lastError?: string;
}

export type OfflineAction = OfflineEarnAction;

const DB_NAME = 'r1-mobile-offline';
const DB_VERSION = 1;
const CUSTOMER_STORE = 'customers';
const ACTION_STORE = 'actions';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Offline storage is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CUSTOMER_STORE)) db.createObjectStore(CUSTOMER_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ACTION_STORE)) db.createObjectStore(ACTION_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open offline storage.'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    let result: T;
    let hasResult = false;
    let settled = false;
    request.onsuccess = () => {
      result = request.result;
      hasResult = true;
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      db.close();
      reject(request.error ?? new Error('Offline storage request failed.'));
    };
    transaction.oncomplete = () => {
      db.close();
      if (settled) return;
      settled = true;
      if (!hasResult) {
        reject(new Error('Offline storage transaction completed without a result.'));
        return;
      }
      resolve(result);
    };
    transaction.onerror = () => {
      db.close();
      if (settled) return;
      settled = true;
      reject(transaction.error ?? new Error('Offline storage transaction failed.'));
    };
    transaction.onabort = () => {
      db.close();
      if (settled) return;
      settled = true;
      reject(transaction.error ?? new Error('Offline storage transaction was aborted.'));
    };
  });
}

export async function cacheCustomers(customers: CachedCustomer[], stationId: number): Promise<void> {
  if (!customers.length) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(CUSTOMER_STORE, 'readwrite');
    const store = transaction.objectStore(CUSTOMER_STORE);
    for (const customer of customers) store.put({ ...customer, stationId });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Could not cache customers.')); };
  });
}

export async function getCachedCustomers(stationId: number): Promise<CachedCustomer[]> {
  const all = await withStore<CachedCustomer[]>(CUSTOMER_STORE, 'readonly', store => store.getAll());
  return all.filter(customer => customer.stationId === stationId);
}

export async function findCachedCustomerByQr(qrCode: string, stationId: number): Promise<CachedCustomer | undefined> {
  const customers = await getCachedCustomers(stationId);
  return customers.find(customer => customer.qrCode === qrCode);
}
export async function getCachedCustomer(customerId: number, stationId: number): Promise<CachedCustomer | undefined> {
  const customer = await withStore<CachedCustomer | undefined>(CUSTOMER_STORE, 'readonly', store => store.get(customerId));
  return customer?.stationId === stationId ? customer : undefined;
}

export async function clearCachedCustomers(): Promise<void> {
  await withStore<undefined>(CUSTOMER_STORE, 'readwrite', store => store.clear());
}

export async function putOfflineAction(action: OfflineAction): Promise<void> {
  await withStore(ACTION_STORE, 'readwrite', store => store.put(action));
}

export async function removeOfflineAction(id: string): Promise<void> {
  await withStore(ACTION_STORE, 'readwrite', store => store.delete(id));
}

export async function getOfflineActions(stationId: number): Promise<OfflineAction[]> {
  const all = await withStore<OfflineAction[]>(ACTION_STORE, 'readonly', store => store.getAll());
  return all.filter(action => action.stationId === stationId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function findCachedCustomerByPhone(phone: string, stationId: number): Promise<CachedCustomer | undefined> {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return undefined;
  const customers = await getCachedCustomers(stationId);
  return customers.find(customer => customer.phone.replace(/\D/g, '') === digits);
}
