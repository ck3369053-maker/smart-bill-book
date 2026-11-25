import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  FirestoreSettings,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { StoreName } from '../db/indexedDb';
import { ShopProfile } from '../types/models';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const configModules = import.meta.glob<FirebaseAppletConfig | { default: FirebaseAppletConfig }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const rawConfigModule = Object.values(configModules)[0];
const firebaseConfig: FirebaseAppletConfig =
  rawConfigModule && 'default' in rawConfigModule && rawConfigModule.default
    ? rawConfigModule.default
    : (rawConfigModule as FirebaseAppletConfig | undefined) ?? {};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let isFirebaseConfigured = false;

function createFirestoreInstance(firebaseApp: FirebaseApp, databaseId?: string): Firestore {
  const settings: FirestoreSettings = {
    ignoreUndefinedProperties: true,
    ...(typeof window !== 'undefined' ? { experimentalForceLongPolling: true } : {}),
  };
  try {
    return databaseId
      ? initializeFirestore(firebaseApp, settings, databaseId)
      : initializeFirestore(firebaseApp, settings);
  } catch {
    return databaseId ? getFirestore(firebaseApp, databaseId) : getFirestore(firebaseApp);
  }
}

try {
  if (
    firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'remixed-project-id'
  ) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    dbInstance = createFirestoreInstance(app, firebaseConfig.firestoreDatabaseId || undefined);
    authInstance = getAuth(app);
    isFirebaseConfigured = true;
  }
} catch (err) {
  console.warn('Firebase initialization skipped (running in offline local mode):', err);
  isFirebaseConfigured = false;
}

export const auth = authInstance;
export const db = dbInstance;
export const firebaseReady = isFirebaseConfigured;
export const firebaseProjectInfo = {
  projectId: firebaseConfig?.projectId || '',
  authDomain: firebaseConfig?.authDomain || '',
  databaseId: firebaseConfig?.firestoreDatabaseId || '(default)',
};

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/** Mandatory startup connectivity check */
export async function testConnection(): Promise<void> {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  if (!auth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  if (db && cred.user) {
    const userPath = `users/${cred.user.uid}`;
    try {
      await setDoc(
        doc(db, 'users', cred.user.uid),
        {
          uid: cred.user.uid,
          displayName: (cred.user.displayName || '').slice(0, 120),
          email: (cred.user.email || '').slice(0, 160),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      // If user profile already exists, update only mutable keys
      try {
        await setDoc(
          doc(db, 'users', cred.user.uid),
          {
            displayName: (cred.user.displayName || '').slice(0, 120),
            email: (cred.user.email || '').slice(0, 160),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (innerErr) {
        console.warn('Profile sync warning:', innerErr, userPath, err);
      }
    }
  }
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

/** Convert Firestore Timestamp fields back to ISO strings for IndexedDB/UI */
function normalizeFromFirestore<T>(data: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...data };
  if (out.createdAt instanceof Timestamp) {
    out.createdAt = out.createdAt.toDate().toISOString();
  }
  if (out.updatedAt instanceof Timestamp) {
    out.updatedAt = out.updatedAt.toDate().toISOString();
  }
  return out as T;
}

/** Push a shop profile document to Firestore */
export async function syncShopToCloud(user: User, shop: ShopProfile, isNew = false): Promise<void> {
  if (!db || !user.emailVerified) return;
  const path = `users/${user.uid}/shops/${shop.id}`;
  const payload: Record<string, unknown> = {
    ...shop,
    ownerId: user.uid,
    updatedAt: serverTimestamp(),
  };
  if (isNew) {
    payload.createdAt = serverTimestamp();
  } else {
    delete payload.createdAt;
  }
  try {
    await setDoc(doc(db, path), payload, { merge: !isNew });
  } catch (error) {
    if (!isNew) {
      // First time pushing an offline-created shop to cloud -> create with createdAt
      try {
        await setDoc(doc(db, path), {
          ...shop,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const APPEND_ONLY_STORES: Set<StoreName> = new Set([
  'stockTransactions',
  'returns',
  'ledger',
  'auditLogs',
  'payments',
]);

/** Push a subcollection record to Firestore */
export async function syncRecordToCloud(
  user: User,
  shopId: string,
  storeName: Exclude<StoreName, 'shops'>,
  record: Record<string, unknown>,
  isNew = true
): Promise<void> {
  if (!db || !user.emailVerified) return;
  const id = String(record.id || '');
  if (!id) return;
  const path = `users/${user.uid}/shops/${shopId}/${storeName}/${id}`;
  const isAppendOnly = APPEND_ONLY_STORES.has(storeName);

  const basePayload: Record<string, unknown> = {
    ...record,
    ownerId: user.uid,
    shopId,
  };

  if (isAppendOnly) {
    basePayload.createdAt = serverTimestamp();
    if (storeName === 'payments') {
      basePayload.updatedAt = serverTimestamp();
    }
    try {
      await setDoc(doc(db, path), basePayload);
    } catch (error) {
      // Ignore already-exists on append-only records during re-sync
      console.warn(`Cloud sync skipped for append-only ${path}:`, error);
    }
    return;
  }

  if (isNew) {
    basePayload.createdAt = serverTimestamp();
    basePayload.updatedAt = serverTimestamp();
    try {
      await setDoc(doc(db, path), basePayload);
    } catch (error) {
      // Might already exist on cloud; fallback to merge update
      delete basePayload.createdAt;
      try {
        await setDoc(doc(db, path), basePayload, { merge: true });
      } catch (err2) {
        handleFirestoreError(err2, OperationType.WRITE, path);
      }
    }
  } else {
    delete basePayload.createdAt;
    basePayload.updatedAt = serverTimestamp();
    try {
      await setDoc(doc(db, path), basePayload, { merge: true });
    } catch (error) {
      // Document may not exist in cloud yet (created offline)
      try {
        await setDoc(doc(db, path), {
          ...record,
          ownerId: user.uid,
          shopId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err2) {
        handleFirestoreError(err2, OperationType.UPDATE, path);
      }
    }
  }
}

export async function deleteRecordFromCloud(
  user: User,
  shopId: string,
  storeName: Exclude<StoreName, 'shops'>,
  recordId: string
): Promise<void> {
  if (!db || !user.emailVerified) return;
  const path = `users/${user.uid}/shops/${shopId}/${storeName}/${recordId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Pull user's shop and all subcollections from Firestore */
export async function pullShopDataFromCloud(user: User): Promise<{
  shop: ShopProfile | null;
  collections: Record<Exclude<StoreName, 'shops'>, Record<string, unknown>[]>;
}> {
  const emptyCollections: Record<Exclude<StoreName, 'shops'>, Record<string, unknown>[]> = {
    categories: [],
    products: [],
    customers: [],
    suppliers: [],
    invoices: [],
    purchases: [],
    payments: [],
    expenses: [],
    stockTransactions: [],
    returns: [],
    ledger: [],
    auditLogs: [],
  };

  if (!db) return { shop: null, collections: emptyCollections };

  const shopsPath = `users/${user.uid}/shops`;
  let shops: ShopProfile[] = [];
  try {
    const q = query(collection(db, shopsPath), where('ownerId', '==', user.uid));
    const snap = await getDocs(q);
    shops = snap.docs.map((d) => normalizeFromFirestore<ShopProfile>(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, shopsPath);
  }

  if (shops.length === 0) {
    return { shop: null, collections: emptyCollections };
  }

  const activeShop = shops[0];
  const subStores: Exclude<StoreName, 'shops'>[] = [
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

  await Promise.all(
    subStores.map(async (storeName) => {
      const colPath = `users/${user.uid}/shops/${activeShop.id}/${storeName}`;
      try {
        const q = query(collection(db, colPath), where('ownerId', '==', user.uid));
        const snap = await getDocs(q);
        emptyCollections[storeName] = snap.docs.map((d) =>
          normalizeFromFirestore<Record<string, unknown>>(d.data())
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
    })
  );

  return { shop: activeShop, collections: emptyCollections };
}
