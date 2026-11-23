import {
  AuditLog,
  BackupPayload,
  Category,
  Customer,
  Expense,
  Invoice,
  LedgerEntry,
  PaymentRecord,
  Product,
  Purchase,
  ReturnRecord,
  ShopProfile,
  StockTransaction,
  Supplier,
} from '../types/models';

const DB_NAME = 'SmartBillBookDB';
const DB_VERSION = 1;

export type StoreName =
  | 'shops'
  | 'categories'
  | 'products'
  | 'customers'
  | 'suppliers'
  | 'invoices'
  | 'purchases'
  | 'payments'
  | 'expenses'
  | 'stockTransactions'
  | 'returns'
  | 'ledger'
  | 'auditLogs';

export const ALL_STORES: StoreName[] = [
  'shops',
  'categories',
  'products',
  'customers',
  'suppliers',
  'invoices',
  'purchases',
  'payments',
  'expenses',
  'stockTransactions',
  'returns',
  'ledger',
  'auditLogs',
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of ALL_STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

export async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut<T extends { id: string }>(storeName: StoreName, item: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbPutMany<T extends { id: string }>(storeName: StoreName, items: T[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDelete(storeName: StoreName, id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface FullLocalState {
  shops: ShopProfile[];
  categories: Category[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  invoices: Invoice[];
  purchases: Purchase[];
  payments: PaymentRecord[];
  expenses: Expense[];
  stockTransactions: StockTransaction[];
  returns: ReturnRecord[];
  ledger: LedgerEntry[];
  auditLogs: AuditLog[];
}

export async function loadAllLocalData(): Promise<FullLocalState> {
  const [
    shops,
    categories,
    products,
    customers,
    suppliers,
    invoices,
    purchases,
    payments,
    expenses,
    stockTransactions,
    returns,
    ledger,
    auditLogs,
  ] = await Promise.all([
    idbGetAll<ShopProfile>('shops'),
    idbGetAll<Category>('categories'),
    idbGetAll<Product>('products'),
    idbGetAll<Customer>('customers'),
    idbGetAll<Supplier>('suppliers'),
    idbGetAll<Invoice>('invoices'),
    idbGetAll<Purchase>('purchases'),
    idbGetAll<PaymentRecord>('payments'),
    idbGetAll<Expense>('expenses'),
    idbGetAll<StockTransaction>('stockTransactions'),
    idbGetAll<ReturnRecord>('returns'),
    idbGetAll<LedgerEntry>('ledger'),
    idbGetAll<AuditLog>('auditLogs'),
  ]);

  return {
    shops,
    categories,
    products,
    customers,
    suppliers,
    invoices,
    purchases,
    payments,
    expenses,
    stockTransactions,
    returns,
    ledger,
    auditLogs,
  };
}

export async function replaceAllFromBackup(payload: BackupPayload): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ALL_STORES, 'readwrite');
    for (const storeName of ALL_STORES) {
      tx.objectStore(storeName).clear();
    }
    tx.objectStore('shops').put(payload.shop);
    for (const item of payload.categories) tx.objectStore('categories').put(item);
    for (const item of payload.products) tx.objectStore('products').put(item);
    for (const item of payload.customers) tx.objectStore('customers').put(item);
    for (const item of payload.suppliers) tx.objectStore('suppliers').put(item);
    for (const item of payload.invoices) tx.objectStore('invoices').put(item);
    for (const item of payload.purchases) tx.objectStore('purchases').put(item);
    for (const item of payload.payments) tx.objectStore('payments').put(item);
    for (const item of payload.expenses) tx.objectStore('expenses').put(item);
    for (const item of payload.stockTransactions) tx.objectStore('stockTransactions').put(item);
    for (const item of payload.returns) tx.objectStore('returns').put(item);
    for (const item of payload.ledger) tx.objectStore('ledger').put(item);
    for (const item of payload.auditLogs) tx.objectStore('auditLogs').put(item);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to restore backup into IndexedDB'));
  });
}

export function validateBackupPayload(raw: unknown): { valid: boolean; error?: string; payload?: BackupPayload } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid JSON file format.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.appName !== 'SMART BILL BOOK') {
    return { valid: false, error: 'Backup file does not belong to SMART BILL BOOK.' };
  }
  if (!obj.shop || typeof obj.shop !== 'object' || !(obj.shop as ShopProfile).id || !(obj.shop as ShopProfile).shopName) {
    return { valid: false, error: 'Backup is missing valid shop profile information.' };
  }
  const arrayKeys = [
    'categories',
    'products',
    'customers',
    'suppliers',
    'invoices',
    'purchases',
    'payments',
    'expenses',
    'stockTransactions',
    'returns',
    'ledger',
    'auditLogs',
  ];
  for (const key of arrayKeys) {
    if (!Array.isArray(obj[key])) {
      return { valid: false, error: `Backup is missing valid "${key}" collection.` };
    }
  }
  return { valid: true, payload: obj as unknown as BackupPayload };
}
