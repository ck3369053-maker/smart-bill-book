import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  idbDelete,
  idbPut,
  idbPutMany,
  loadAllLocalData,
  replaceAllFromBackup,
  validateBackupPayload,
} from '../db/indexedDb';
import {
  auth,
  deleteRecordFromCloud,
  firebaseReady,
  pullShopDataFromCloud,
  signInWithGoogle,
  signOutFirebase,
  syncRecordToCloud,
  syncShopToCloud,
} from '../services/firebase';
import {
  AuditLog,
  BackupPayload,
  Category,
  Customer,
  Expense,
  Invoice,
  InvoiceType,
  LanguageCode,
  LedgerEntry,
  NavTab,
  PaymentMethod,
  PaymentRecord,
  Product,
  Purchase,
  ReturnItem,
  ReturnRecord,
  ShopProfile,
  StockTransaction,
  StockTransactionType,
  Supplier,
  ThemeMode,
} from '../types/models';
import { generateId, getTodayISO, round2 } from '../utils/billingMath';
import { createTranslator } from '../i18n/translations';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
}

const STOCK_AFFECTING_INVOICE_TYPES: Set<InvoiceType> = new Set([
  'GST Tax Invoice',
  'Non-GST Bill',
  'Delivery Challan',
]);

interface AppContextValue {
  loading: boolean;
  shop: ShopProfile | null;
  user: User | null;
  authReady: boolean;
  cloudSyncing: boolean;
  firebaseEnabled: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  editingInvoiceId: string | null;
  setEditingInvoiceId: (id: string | null) => void;
  duplicatingInvoiceId: string | null;
  setDuplicatingInvoiceId: (id: string | null) => void;
  pinLocked: boolean;
  unlockWithPin: () => void;
  lockApp: () => void;

  // Collections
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

  // Notifications & i18n
  toasts: ToastItem[];
  notify: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
  t: (key: string, fallback?: string) => string;
  language: LanguageCode;
  theme: ThemeMode;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;

  // Auth & Cloud Sync
  handleGoogleSignIn: () => Promise<void>;
  handleSignOut: () => Promise<void>;
  syncAllToCloud: () => Promise<void>;
  pullAllFromCloud: () => Promise<void>;

  // Shop
  saveShop: (shopData: ShopProfile, isNew?: boolean) => Promise<void>;

  // Categories
  saveCategory: (cat: Omit<Category, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Category>;
  deleteCategory: (id: string) => Promise<void>;

  // Products
  saveProduct: (prod: Omit<Product, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  duplicateProduct: (id: string) => Promise<Product | null>;
  importProductsBulk: (items: Omit<Product, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>[]) => Promise<{ imported: number; skipped: number }>;

  // Customers
  saveCustomer: (cust: Omit<Customer, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Customer>;
  deleteCustomer: (id: string) => Promise<void>;

  // Suppliers
  saveSupplier: (sup: Omit<Supplier, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Supplier>;
  deleteSupplier: (id: string) => Promise<void>;

  // Invoices
  saveInvoice: (invoiceInput: Omit<Invoice, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Invoice>;
  cancelInvoice: (invoiceId: string) => Promise<void>;

  // Purchases
  savePurchase: (purchaseInput: Omit<Purchase, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Purchase>;
  cancelPurchase: (purchaseId: string) => Promise<void>;
  deletePurchase: (purchaseId: string) => Promise<void>;

  // Stock
  adjustStock: (params: {
    productId: string;
    type: StockTransactionType;
    quantityChange: number;
    notes: string;
    date?: string;
  }) => Promise<void>;

  // Payments & Udhar Khata
  recordPayment: (params: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    direction: 'in' | 'out';
    paymentType: 'payment' | 'partial' | 'advance' | 'refund';
    amount: number;
    paymentMethod: PaymentMethod;
    referenceId?: string;
    referenceNumber?: string;
    date: string;
    notes: string;
  }) => Promise<PaymentRecord>;
  recordManualUdhar: (params: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    entryType: 'debit' | 'credit';
    amount: number;
    date: string;
    description: string;
  }) => Promise<void>;

  // Expenses
  saveExpense: (exp: Omit<Expense, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<Expense>;
  deleteExpense: (id: string) => Promise<void>;

  // Returns
  processSalesReturn: (params: {
    invoiceId: string;
    items: ReturnItem[];
    reason: string;
    date: string;
  }) => Promise<ReturnRecord>;
  processPurchaseReturn: (params: {
    purchaseId: string;
    items: ReturnItem[];
    reason: string;
    date: string;
  }) => Promise<ReturnRecord>;

  // Backup & Restore
  exportFullBackup: () => BackupPayload | null;
  restoreFromBackup: (rawJson: unknown) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseReady);
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [duplicatingInvoiceId, setDuplicatingInvoiceId] = useState<string | null>(null);
  const [pinLocked, setPinLocked] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [fallbackLang, setFallbackLang] = useState<LanguageCode>('en');
  const [fallbackTheme, setFallbackTheme] = useState<ThemeMode>('light');

  const language: LanguageCode = shop?.language || fallbackLang;
  const theme: ThemeMode = shop?.theme || fallbackTheme;
  const t = useMemo(() => createTranslator(language), [language]);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Initial load from IndexedDB
  const reloadFromLocal = useCallback(async () => {
    try {
      const data = await loadAllLocalData();
      const activeShop = data.shops[0] || null;
      setShop(activeShop);
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      setInvoices(data.invoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setPurchases(data.purchases.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setPayments(data.payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setExpenses(data.expenses.sort((a, b) => b.date.localeCompare(a.date)));
      setStockTransactions(data.stockTransactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setReturns(data.returns.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setLedger(data.ledger.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setAuditLogs(data.auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      if (activeShop?.pinEnabled && activeShop.pinHash) {
        setPinLocked(true);
      }
    } catch (err) {
      console.error('Failed to load IndexedDB:', err);
      notify('error', 'Failed to read local database.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void reloadFromLocal();
  }, [reloadFromLocal]);

  const ownerId = user?.uid || shop?.ownerId || 'local_owner';

  const appendAudit = useCallback(
    async (shopId: string, action: string, entityType: string, entityId: string, summary: string) => {
      const log: AuditLog = {
        id: generateId('aud'),
        ownerId,
        shopId,
        action,
        entityType,
        entityId,
        summary: summary.slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      await idbPut('auditLogs', log);
      setAuditLogs((prev) => [log, ...prev]);
      if (user) {
        void syncRecordToCloud(user, shopId, 'auditLogs', log as unknown as Record<string, unknown>, true);
      }
    },
    [ownerId, user]
  );

  // --- SHOP ---
  const saveShop = useCallback(
    async (shopData: ShopProfile, isNew = false) => {
      const now = new Date().toISOString();
      const record: ShopProfile = {
        ...shopData,
        ownerId: user?.uid || shopData.ownerId || 'local_owner',
        createdAt: isNew ? now : shopData.createdAt || now,
        updatedAt: now,
      };
      await idbPut('shops', record);
      setShop(record);
      if (user) {
        await syncShopToCloud(user, record, isNew);
      }
      await appendAudit(record.id, isNew ? 'CREATE_SHOP' : 'UPDATE_SHOP', 'shop', record.id, `Shop "${record.shopName}" saved`);
    },
    [user, appendAudit]
  );

  const setLanguage = useCallback(
    async (lang: LanguageCode) => {
      setFallbackLang(lang);
      if (shop) {
        await saveShop({ ...shop, language: lang }, false);
      }
    },
    [shop, saveShop]
  );

  const setTheme = useCallback(
    async (mode: ThemeMode) => {
      setFallbackTheme(mode);
      if (shop) {
        await saveShop({ ...shop, theme: mode }, false);
      }
    },
    [shop, saveShop]
  );

  // --- AUTH & CLOUD SYNC ---
  const pullAllFromCloud = useCallback(async () => {
    if (!user) return;
    setCloudSyncing(true);
    try {
      const cloud = await pullShopDataFromCloud(user);
      if (!cloud.shop) {
        notify('info', 'No cloud shop found yet for this Google account. Use Sync to Cloud to upload local data.');
        return;
      }
      const payload: BackupPayload = {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        appName: 'SMART BILL BOOK',
        shop: cloud.shop,
        categories: cloud.collections.categories as unknown as Category[],
        products: cloud.collections.products as unknown as Product[],
        customers: cloud.collections.customers as unknown as Customer[],
        suppliers: cloud.collections.suppliers as unknown as Supplier[],
        invoices: cloud.collections.invoices as unknown as Invoice[],
        purchases: cloud.collections.purchases as unknown as Purchase[],
        payments: cloud.collections.payments as unknown as PaymentRecord[],
        expenses: cloud.collections.expenses as unknown as Expense[],
        stockTransactions: cloud.collections.stockTransactions as unknown as StockTransaction[],
        returns: cloud.collections.returns as unknown as ReturnRecord[],
        ledger: cloud.collections.ledger as unknown as LedgerEntry[],
        auditLogs: cloud.collections.auditLogs as unknown as AuditLog[],
      };
      await replaceAllFromBackup(payload);
      await reloadFromLocal();
      notify('success', `Synced "${cloud.shop.shopName}" from Firebase Cloud.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cloud pull failed.');
    } finally {
      setCloudSyncing(false);
    }
  }, [user, reloadFromLocal, notify]);

  const syncAllToCloud = useCallback(async () => {
    if (!user || !shop) {
      notify('warning', 'Sign in with Google and set up a shop before syncing.');
      return;
    }
    setCloudSyncing(true);
    try {
      const updatedShop: ShopProfile = { ...shop, ownerId: user.uid };
      await idbPut('shops', updatedShop);
      setShop(updatedShop);
      await syncShopToCloud(user, updatedShop, false);

      const syncBatch = async <T extends { id: string }>(
        storeName:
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
          | 'auditLogs',
        items: T[]
      ) => {
        for (const item of items) {
          await syncRecordToCloud(user, updatedShop.id, storeName, item as unknown as Record<string, unknown>, true);
        }
      };

      await syncBatch('categories', categories);
      await syncBatch('products', products);
      await syncBatch('customers', customers);
      await syncBatch('suppliers', suppliers);
      await syncBatch('invoices', invoices);
      await syncBatch('purchases', purchases);
      await syncBatch('payments', payments);
      await syncBatch('expenses', expenses);
      await syncBatch('stockTransactions', stockTransactions);
      await syncBatch('returns', returns);
      await syncBatch('ledger', ledger);
      await syncBatch('auditLogs', auditLogs.slice(0, 50));

      notify('success', 'All shop data synced to Firebase Firestore.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cloud sync encountered an error.');
    } finally {
      setCloudSyncing(false);
    }
  }, [
    user,
    shop,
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
    notify,
  ]);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      const signedInUser = await signInWithGoogle();
      setUser(signedInUser);
      notify('success', `Signed in as ${signedInUser.displayName || signedInUser.email}`);
      // If user has no local shop yet, check cloud automatically
      if (!shop) {
        setCloudSyncing(true);
        try {
          const cloud = await pullShopDataFromCloud(signedInUser);
          if (cloud.shop) {
            const payload: BackupPayload = {
              version: '1.0',
              exportedAt: new Date().toISOString(),
              appName: 'SMART BILL BOOK',
              shop: cloud.shop,
              categories: cloud.collections.categories as unknown as Category[],
              products: cloud.collections.products as unknown as Product[],
              customers: cloud.collections.customers as unknown as Customer[],
              suppliers: cloud.collections.suppliers as unknown as Supplier[],
              invoices: cloud.collections.invoices as unknown as Invoice[],
              purchases: cloud.collections.purchases as unknown as Purchase[],
              payments: cloud.collections.payments as unknown as PaymentRecord[],
              expenses: cloud.collections.expenses as unknown as Expense[],
              stockTransactions: cloud.collections.stockTransactions as unknown as StockTransaction[],
              returns: cloud.collections.returns as unknown as ReturnRecord[],
              ledger: cloud.collections.ledger as unknown as LedgerEntry[],
              auditLogs: cloud.collections.auditLogs as unknown as AuditLog[],
            };
            await replaceAllFromBackup(payload);
            await reloadFromLocal();
            notify('success', `Restored cloud shop "${cloud.shop.shopName}".`);
          }
        } finally {
          setCloudSyncing(false);
        }
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  }, [shop, reloadFromLocal, notify]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutFirebase();
      setUser(null);
      notify('info', 'Signed out. Local offline data remains saved on this device.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }, [notify]);

  // --- CATEGORIES ---
  const saveCategory = useCallback(
    async (cat: Omit<Category, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      const now = new Date().toISOString();
      const existing = existingId ? categories.find((c) => c.id === existingId) : undefined;
      const record: Category = {
        ...cat,
        id: existingId || generateId('cat'),
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await idbPut('categories', record);
      setCategories((prev) => (existing ? prev.map((c) => (c.id === record.id ? record : c)) : [...prev, record]));
      if (user) {
        void syncRecordToCloud(user, shop.id, 'categories', record as unknown as Record<string, unknown>, !existing);
      }
      return record;
    },
    [shop, categories, ownerId, user]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      if (!shop) return;
      await idbDelete('categories', id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'categories', id);
      }
    },
    [shop, user]
  );

  // --- PRODUCTS ---
  const saveProduct = useCallback(
    async (prod: Omit<Product, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      // Prevent duplicate barcode or SKU
      if (prod.barcode.trim()) {
        const dupBarcode = products.find(
          (p) => p.id !== existingId && p.barcode.trim().toLowerCase() === prod.barcode.trim().toLowerCase()
        );
        if (dupBarcode) {
          throw new Error(`Barcode "${prod.barcode}" already exists on "${dupBarcode.name}".`);
        }
      }
      if (prod.sku.trim()) {
        const dupSku = products.find(
          (p) => p.id !== existingId && p.sku.trim().toLowerCase() === prod.sku.trim().toLowerCase()
        );
        if (dupSku) {
          throw new Error(`SKU "${prod.sku}" already exists on "${dupSku.name}".`);
        }
      }

      const now = new Date().toISOString();
      const existing = existingId ? products.find((p) => p.id === existingId) : undefined;
      const record: Product = {
        ...prod,
        id: existingId || generateId('prd'),
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await idbPut('products', record);
      setProducts((prev) => (existing ? prev.map((p) => (p.id === record.id ? record : p)) : [record, ...prev]));

      if (!existing && record.openingStock > 0) {
        const tx: StockTransaction = {
          id: generateId('stk'),
          ownerId,
          shopId: shop.id,
          productId: record.id,
          productName: record.name,
          type: 'opening',
          quantityChange: record.openingStock,
          previousStock: 0,
          newStock: record.currentStock,
          referenceId: record.id,
          referenceNumber: record.productCode || record.sku || 'OPENING',
          notes: 'Opening stock added',
          date: getTodayISO(),
          createdAt: now,
        };
        await idbPut('stockTransactions', tx);
        setStockTransactions((prev) => [tx, ...prev]);
        if (user) {
          void syncRecordToCloud(user, shop.id, 'stockTransactions', tx as unknown as Record<string, unknown>, true);
        }
      }

      if (user) {
        void syncRecordToCloud(user, shop.id, 'products', record as unknown as Record<string, unknown>, !existing);
      }
      await appendAudit(shop.id, existing ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT', 'product', record.id, `Product "${record.name}" saved`);
      return record;
    },
    [shop, products, ownerId, user, appendAudit]
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      if (!shop) return;
      const prod = products.find((p) => p.id === id);
      await idbDelete('products', id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'products', id);
      }
      if (prod) {
        await appendAudit(shop.id, 'DELETE_PRODUCT', 'product', id, `Deleted product "${prod.name}" (historical invoices preserved)`);
      }
    },
    [shop, products, user, appendAudit]
  );

  const duplicateProduct = useCallback(
    async (id: string) => {
      const orig = products.find((p) => p.id === id);
      if (!orig) return null;
      return saveProduct({
        name: `${orig.name} (Copy)`,
        imageDataUrl: orig.imageDataUrl,
        productCode: orig.productCode ? `${orig.productCode}-C` : '',
        sku: orig.sku ? `${orig.sku}-${Math.floor(Math.random() * 900 + 100)}` : '',
        barcode: '',
        category: orig.category,
        brand: orig.brand,
        description: orig.description,
        purchasePrice: orig.purchasePrice,
        sellingPrice: orig.sellingPrice,
        wholesalePrice: orig.wholesalePrice,
        unit: orig.unit,
        gstRate: orig.gstRate,
        hsnCode: orig.hsnCode,
        openingStock: 0,
        currentStock: 0,
        minStock: orig.minStock,
        supplierName: orig.supplierName,
        expiryDate: orig.expiryDate,
        status: orig.status,
      });
    },
    [products, saveProduct]
  );

  const importProductsBulk = useCallback(
    async (items: Omit<Product, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>[]) => {
      if (!shop) throw new Error('Shop not initialized');
      let imported = 0;
      let skipped = 0;
      const existingBarcodes = new Set(products.map((p) => p.barcode.trim().toLowerCase()).filter(Boolean));
      const existingSkus = new Set(products.map((p) => p.sku.trim().toLowerCase()).filter(Boolean));
      const now = new Date().toISOString();
      const newRecords: Product[] = [];
      const newTxs: StockTransaction[] = [];

      for (const item of items) {
        if (!item.name.trim()) {
          skipped++;
          continue;
        }
        const bKey = item.barcode.trim().toLowerCase();
        const sKey = item.sku.trim().toLowerCase();
        if ((bKey && existingBarcodes.has(bKey)) || (sKey && existingSkus.has(sKey))) {
          skipped++;
          continue;
        }
        if (bKey) existingBarcodes.add(bKey);
        if (sKey) existingSkus.add(sKey);

        const rec: Product = {
          ...item,
          id: generateId('prd'),
          ownerId,
          shopId: shop.id,
          createdAt: now,
          updatedAt: now,
        };
        newRecords.push(rec);
        if (rec.currentStock > 0) {
          newTxs.push({
            id: generateId('stk'),
            ownerId,
            shopId: shop.id,
            productId: rec.id,
            productName: rec.name,
            type: 'opening',
            quantityChange: rec.currentStock,
            previousStock: 0,
            newStock: rec.currentStock,
            referenceId: rec.id,
            referenceNumber: 'CSV-IMPORT',
            notes: 'Imported opening stock',
            date: getTodayISO(),
            createdAt: now,
          });
        }
        imported++;
      }

      if (newRecords.length > 0) {
        await idbPutMany('products', newRecords);
        setProducts((prev) => [...newRecords, ...prev]);
      }
      if (newTxs.length > 0) {
        await idbPutMany('stockTransactions', newTxs);
        setStockTransactions((prev) => [...newTxs, ...prev]);
      }
      if (user) {
        for (const r of newRecords) {
          void syncRecordToCloud(user, shop.id, 'products', r as unknown as Record<string, unknown>, true);
        }
      }
      return { imported, skipped };
    },
    [shop, products, ownerId, user]
  );

  // --- CUSTOMERS ---
  const saveCustomer = useCallback(
    async (cust: Omit<Customer, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      const now = new Date().toISOString();
      const existing = existingId ? customers.find((c) => c.id === existingId) : undefined;
      const record: Customer = {
        ...cust,
        id: existingId || generateId('cus'),
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await idbPut('customers', record);
      setCustomers((prev) => (existing ? prev.map((c) => (c.id === record.id ? record : c)) : [record, ...prev]));

      if (!existing && record.openingBalance !== 0) {
        const entry: LedgerEntry = {
          id: generateId('ldg'),
          ownerId,
          shopId: shop.id,
          partyType: 'customer',
          partyId: record.id,
          partyName: record.name,
          entryType: record.openingBalance >= 0 ? 'debit' : 'credit',
          amount: Math.abs(record.openingBalance),
          balanceAfter: record.currentBalance,
          referenceType: 'opening',
          referenceId: record.id,
          description: 'Opening Balance',
          date: getTodayISO(),
          createdAt: now,
        };
        await idbPut('ledger', entry);
        setLedger((prev) => [entry, ...prev]);
        if (user) {
          void syncRecordToCloud(user, shop.id, 'ledger', entry as unknown as Record<string, unknown>, true);
        }
      }

      if (user) {
        void syncRecordToCloud(user, shop.id, 'customers', record as unknown as Record<string, unknown>, !existing);
      }
      return record;
    },
    [shop, customers, ownerId, user]
  );

  const deleteCustomer = useCallback(
    async (id: string) => {
      if (!shop) return;
      await idbDelete('customers', id);
      setCustomers((prev) => prev.filter((c) => c.id !== id));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'customers', id);
      }
    },
    [shop, user]
  );

  // --- SUPPLIERS ---
  const saveSupplier = useCallback(
    async (sup: Omit<Supplier, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      const now = new Date().toISOString();
      const existing = existingId ? suppliers.find((s) => s.id === existingId) : undefined;
      const record: Supplier = {
        ...sup,
        id: existingId || generateId('sup'),
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await idbPut('suppliers', record);
      setSuppliers((prev) => (existing ? prev.map((s) => (s.id === record.id ? record : s)) : [record, ...prev]));

      if (!existing && record.openingBalance !== 0) {
        const entry: LedgerEntry = {
          id: generateId('ldg'),
          ownerId,
          shopId: shop.id,
          partyType: 'supplier',
          partyId: record.id,
          partyName: record.name,
          entryType: record.openingBalance >= 0 ? 'credit' : 'debit',
          amount: Math.abs(record.openingBalance),
          balanceAfter: record.currentBalance,
          referenceType: 'opening',
          referenceId: record.id,
          description: 'Opening Payable Balance',
          date: getTodayISO(),
          createdAt: now,
        };
        await idbPut('ledger', entry);
        setLedger((prev) => [entry, ...prev]);
        if (user) {
          void syncRecordToCloud(user, shop.id, 'ledger', entry as unknown as Record<string, unknown>, true);
        }
      }

      if (user) {
        void syncRecordToCloud(user, shop.id, 'suppliers', record as unknown as Record<string, unknown>, !existing);
      }
      return record;
    },
    [shop, suppliers, ownerId, user]
  );

  const deleteSupplier = useCallback(
    async (id: string) => {
      if (!shop) return;
      await idbDelete('suppliers', id);
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'suppliers', id);
      }
    },
    [shop, user]
  );

  // --- INVOICES (Atomic stock + customer balance + edit reversal) ---
  const saveInvoice = useCallback(
    async (invoiceInput: Omit<Invoice, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      if (invoiceInput.items.length === 0) {
        throw new Error('Add at least one product to create an invoice.');
      }

      // Unique invoice number guard
      const duplicateNo = invoices.find(
        (inv) =>
          inv.id !== existingId &&
          inv.invoiceNumber.trim().toLowerCase() === invoiceInput.invoiceNumber.trim().toLowerCase()
      );
      if (duplicateNo) {
        throw new Error(`Invoice number "${invoiceInput.invoiceNumber}" already exists.`);
      }

      const existing = existingId ? invoices.find((i) => i.id === existingId) : undefined;
      if (existing?.status === 'cancelled') {
        throw new Error('Cancelled invoices cannot be edited.');
      }

      const now = new Date().toISOString();
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newStockTxs: StockTransaction[] = [];

      // Step 1: If editing, reverse previous stock effect first
      if (existing && STOCK_AFFECTING_INVOICE_TYPES.has(existing.invoiceType)) {
        for (const oldItem of existing.items) {
          const prod = productMap.get(oldItem.productId);
          if (prod) {
            const prevStock = prod.currentStock;
            const nextStock = round2(prevStock + oldItem.quantity);
            prod.currentStock = nextStock;
            prod.updatedAt = now;
            newStockTxs.push({
              id: generateId('stk'),
              ownerId,
              shopId: shop.id,
              productId: prod.id,
              productName: prod.name,
              type: 'sale_edit_reversal',
              quantityChange: oldItem.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              referenceId: existing.id,
              referenceNumber: existing.invoiceNumber,
              notes: `Reversed stock before editing ${existing.invoiceNumber}`,
              date: invoiceInput.invoiceDate,
              createdAt: now,
            });
          }
        }
      }

      // Step 2: Validate stock availability before applying new stock deduction
      const affectsStock = STOCK_AFFECTING_INVOICE_TYPES.has(invoiceInput.invoiceType);
      if (affectsStock && !shop.allowNegativeStock) {
        const neededByProd = new Map<string, number>();
        for (const item of invoiceInput.items) {
          if (item.productId) {
            neededByProd.set(item.productId, (neededByProd.get(item.productId) || 0) + item.quantity);
          }
        }
        for (const [pid, qtyNeeded] of neededByProd.entries()) {
          const prod = productMap.get(pid);
          const hasTrackedStock = prod && (prod.openingStock > 0 || prod.currentStock > 0);
          if (prod && hasTrackedStock && prod.currentStock < qtyNeeded) {
            throw new Error(
              `Insufficient stock for "${prod.name}". Available: ${prod.currentStock} ${prod.unit}, Requested: ${qtyNeeded} ${prod.unit}. (Enable negative stock in Settings if needed.)`
            );
          }
        }
      }

      const invoiceId = existingId || generateId('inv');

      // Step 3: Deduct stock for new invoice items
      if (affectsStock) {
        for (const item of invoiceInput.items) {
          const prod = productMap.get(item.productId);
          if (prod) {
            const prevStock = prod.currentStock;
            const isUntrackedZeroStock =
              !shop.allowNegativeStock && prod.openingStock === 0 && prevStock === 0;
            const nextStock = isUntrackedZeroStock ? 0 : round2(prevStock - item.quantity);
            prod.currentStock = nextStock;
            prod.updatedAt = now;
            newStockTxs.push({
              id: generateId('stk'),
              ownerId,
              shopId: shop.id,
              productId: prod.id,
              productName: prod.name,
              type: 'sale',
              quantityChange: -item.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              referenceId: invoiceId,
              referenceNumber: invoiceInput.invoiceNumber,
              notes: `Sold via ${invoiceInput.invoiceNumber}`,
              date: invoiceInput.invoiceDate,
              createdAt: now,
            });
          }
        }
      }

      const invoiceRecord: Invoice = {
        ...invoiceInput,
        id: invoiceId,
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      // Step 4: Customer outstanding balance & ledger updates (for real sale invoices)
      const isFinancialInvoice =
        invoiceRecord.invoiceType === 'GST Tax Invoice' ||
        invoiceRecord.invoiceType === 'Non-GST Bill';

      const updatedCustomersMap = new Map(customers.map((c) => [c.id, { ...c }]));
      const newLedgerEntries: LedgerEntry[] = [];
      const newPayments: PaymentRecord[] = [];

      // Reverse previous customer due if editing
      if (existing && existing.customerId && (existing.invoiceType === 'GST Tax Invoice' || existing.invoiceType === 'Non-GST Bill')) {
        const oldCust = updatedCustomersMap.get(existing.customerId);
        if (oldCust) {
          oldCust.currentBalance = round2(oldCust.currentBalance - existing.dueAmount);
          oldCust.updatedAt = now;
        }
      }

      // Apply new customer due
      if (isFinancialInvoice && invoiceRecord.customerId) {
        const cust = updatedCustomersMap.get(invoiceRecord.customerId);
        if (cust) {
          cust.currentBalance = round2(cust.currentBalance + invoiceRecord.dueAmount);
          cust.updatedAt = now;

          if (!existing) {
            newLedgerEntries.push({
              id: generateId('ldg'),
              ownerId,
              shopId: shop.id,
              partyType: 'customer',
              partyId: cust.id,
              partyName: cust.name,
              entryType: 'debit',
              amount: invoiceRecord.grandTotal,
              balanceAfter: round2(cust.currentBalance + invoiceRecord.paidAmount),
              referenceType: 'invoice',
              referenceId: invoiceRecord.id,
              description: `Invoice ${invoiceRecord.invoiceNumber}`,
              date: invoiceRecord.invoiceDate,
              createdAt: now,
            });
            if (invoiceRecord.paidAmount > 0) {
              newLedgerEntries.push({
                id: generateId('ldg'),
                ownerId,
                shopId: shop.id,
                partyType: 'customer',
                partyId: cust.id,
                partyName: cust.name,
                entryType: 'credit',
                amount: invoiceRecord.paidAmount,
                balanceAfter: cust.currentBalance,
                referenceType: 'invoice_payment',
                referenceId: invoiceRecord.id,
                description: `Payment on ${invoiceRecord.invoiceNumber} (${invoiceRecord.paymentMethod})`,
                date: invoiceRecord.invoiceDate,
                createdAt: now,
              });
            }
          }
        }
      }

      // Record initial payment in Payments collection for brand-new bills with paidAmount > 0
      if (!existing && isFinancialInvoice && invoiceRecord.paidAmount > 0) {
        newPayments.push({
          id: generateId('pay'),
          ownerId,
          shopId: shop.id,
          receiptNumber: `RCP-${Date.now().toString().slice(-6)}`,
          partyType: 'customer',
          partyId: invoiceRecord.customerId || 'walk_in',
          partyName: invoiceRecord.customerName || 'Walk-in Customer',
          direction: 'in',
          paymentType: invoiceRecord.dueAmount > 0 ? 'partial' : 'payment',
          amount: invoiceRecord.paidAmount,
          paymentMethod: invoiceRecord.paymentMethod,
          referenceId: invoiceRecord.id,
          referenceNumber: invoiceRecord.invoiceNumber,
          date: invoiceRecord.invoiceDate,
          notes: `Payment received on invoice ${invoiceRecord.invoiceNumber}`,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Persist everything to IndexedDB
      const updatedProducts = Array.from(productMap.values());
      const updatedCustomers = Array.from(updatedCustomersMap.values());
      await idbPut('invoices', invoiceRecord);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('customers', updatedCustomers);
      if (newStockTxs.length > 0) await idbPutMany('stockTransactions', newStockTxs);
      if (newLedgerEntries.length > 0) await idbPutMany('ledger', newLedgerEntries);
      if (newPayments.length > 0) await idbPutMany('payments', newPayments);

      // Increment nextInvoiceNumber if brand new
      if (!existing) {
        const nextShop: ShopProfile = {
          ...shop,
          nextInvoiceNumber: shop.nextInvoiceNumber + 1,
          updatedAt: now,
        };
        await idbPut('shops', nextShop);
        setShop(nextShop);
        if (user) {
          void syncShopToCloud(user, nextShop, false);
        }
      }

      // Update React states
      setInvoices((prev) =>
        existing ? prev.map((i) => (i.id === invoiceRecord.id ? invoiceRecord : i)) : [invoiceRecord, ...prev]
      );
      setProducts(updatedProducts);
      setCustomers(updatedCustomers);
      if (newStockTxs.length > 0) setStockTransactions((prev) => [...newStockTxs, ...prev]);
      if (newLedgerEntries.length > 0) setLedger((prev) => [...newLedgerEntries, ...prev]);
      if (newPayments.length > 0) setPayments((prev) => [...newPayments, ...prev]);

      // Cloud Sync
      if (user) {
        void syncRecordToCloud(user, shop.id, 'invoices', invoiceRecord as unknown as Record<string, unknown>, !existing);
        for (const p of updatedProducts) {
          if (newStockTxs.some((tx) => tx.productId === p.id)) {
            void syncRecordToCloud(user, shop.id, 'products', p as unknown as Record<string, unknown>, false);
          }
        }
        if (invoiceRecord.customerId) {
          const c = updatedCustomersMap.get(invoiceRecord.customerId);
          if (c) void syncRecordToCloud(user, shop.id, 'customers', c as unknown as Record<string, unknown>, false);
        }
        for (const tx of newStockTxs) {
          void syncRecordToCloud(user, shop.id, 'stockTransactions', tx as unknown as Record<string, unknown>, true);
        }
        for (const l of newLedgerEntries) {
          void syncRecordToCloud(user, shop.id, 'ledger', l as unknown as Record<string, unknown>, true);
        }
        for (const py of newPayments) {
          void syncRecordToCloud(user, shop.id, 'payments', py as unknown as Record<string, unknown>, true);
        }
      }

      await appendAudit(
        shop.id,
        existing ? 'EDIT_INVOICE' : 'CREATE_INVOICE',
        'invoice',
        invoiceRecord.id,
        `${existing ? 'Updated' : 'Created'} ${invoiceRecord.invoiceType} ${invoiceRecord.invoiceNumber} for ${invoiceRecord.customerName || 'Walk-in'} (₹${invoiceRecord.grandTotal})`
      );

      return invoiceRecord;
    },
    [shop, invoices, products, customers, ownerId, user, appendAudit]
  );

  const cancelInvoice = useCallback(
    async (invoiceId: string) => {
      if (!shop) return;
      const target = invoices.find((i) => i.id === invoiceId);
      if (!target || target.status === 'cancelled') return;

      const now = new Date().toISOString();
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newStockTxs: StockTransaction[] = [];

      // Reverse stock if invoice affected stock
      if (STOCK_AFFECTING_INVOICE_TYPES.has(target.invoiceType)) {
        for (const item of target.items) {
          const prod = productMap.get(item.productId);
          if (prod) {
            const prevStock = prod.currentStock;
            const nextStock = round2(prevStock + item.quantity);
            prod.currentStock = nextStock;
            prod.updatedAt = now;
            newStockTxs.push({
              id: generateId('stk'),
              ownerId,
              shopId: shop.id,
              productId: prod.id,
              productName: prod.name,
              type: 'sale_cancel',
              quantityChange: item.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              referenceId: target.id,
              referenceNumber: target.invoiceNumber,
              notes: `Stock restored on cancelling ${target.invoiceNumber}`,
              date: getTodayISO(),
              createdAt: now,
            });
          }
        }
      }

      // Reverse customer receivable if dueAmount > 0
      const updatedCustomers = customers.map((c) => {
        if (
          c.id === target.customerId &&
          (target.invoiceType === 'GST Tax Invoice' || target.invoiceType === 'Non-GST Bill')
        ) {
          return { ...c, currentBalance: round2(c.currentBalance - target.dueAmount), updatedAt: now };
        }
        return c;
      });

      const cancelledInvoice: Invoice = {
        ...target,
        status: 'cancelled',
        paymentStatus: 'cancelled',
        dueAmount: 0,
        updatedAt: now,
      };

      const updatedProducts = Array.from(productMap.values());
      await idbPut('invoices', cancelledInvoice);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('customers', updatedCustomers);
      if (newStockTxs.length > 0) await idbPutMany('stockTransactions', newStockTxs);

      setInvoices((prev) => prev.map((i) => (i.id === invoiceId ? cancelledInvoice : i)));
      setProducts(updatedProducts);
      setCustomers(updatedCustomers);
      if (newStockTxs.length > 0) setStockTransactions((prev) => [...newStockTxs, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'invoices', cancelledInvoice as unknown as Record<string, unknown>, false);
        for (const tx of newStockTxs) {
          void syncRecordToCloud(user, shop.id, 'stockTransactions', tx as unknown as Record<string, unknown>, true);
          const p = productMap.get(tx.productId);
          if (p) void syncRecordToCloud(user, shop.id, 'products', p as unknown as Record<string, unknown>, false);
        }
      }

      await appendAudit(
        shop.id,
        'CANCEL_INVOICE',
        'invoice',
        target.id,
        `Cancelled invoice ${target.invoiceNumber}; stock and dues reversed`
      );
    },
    [shop, invoices, products, customers, ownerId, user, appendAudit]
  );

  // --- PURCHASES ---
  const savePurchase = useCallback(
    async (purchaseInput: Omit<Purchase, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      if (purchaseInput.items.length === 0) throw new Error('Add at least one item to save purchase.');

      const existing = existingId ? purchases.find((p) => p.id === existingId) : undefined;
      if (existing?.status === 'cancelled') throw new Error('Cancelled purchases cannot be edited.');

      const now = new Date().toISOString();
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newStockTxs: StockTransaction[] = [];

      // Reverse old stock if editing
      if (existing) {
        for (const oldItem of existing.items) {
          const prod = productMap.get(oldItem.productId);
          if (prod) {
            const prevStock = prod.currentStock;
            const nextStock = round2(prevStock - oldItem.quantity);
            prod.currentStock = nextStock;
            prod.updatedAt = now;
            newStockTxs.push({
              id: generateId('stk'),
              ownerId,
              shopId: shop.id,
              productId: prod.id,
              productName: prod.name,
              type: 'purchase_edit_reversal',
              quantityChange: -oldItem.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              referenceId: existing.id,
              referenceNumber: existing.purchaseNumber,
              notes: `Reversed stock before editing purchase ${existing.purchaseNumber}`,
              date: purchaseInput.purchaseDate,
              createdAt: now,
            });
          }
        }
      }

      const purchaseId = existingId || generateId('pur');

      // Apply new stock increase
      for (const item of purchaseInput.items) {
        const prod = productMap.get(item.productId);
        if (prod) {
          const prevStock = prod.currentStock;
          const nextStock = round2(prevStock + item.quantity);
          prod.currentStock = nextStock;
          if (item.rate > 0) prod.purchasePrice = item.rate;
          prod.updatedAt = now;
          newStockTxs.push({
            id: generateId('stk'),
            ownerId,
            shopId: shop.id,
            productId: prod.id,
            productName: prod.name,
            type: 'purchase',
            quantityChange: item.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            referenceId: purchaseId,
            referenceNumber: purchaseInput.purchaseNumber,
            notes: `Purchased via ${purchaseInput.purchaseNumber} from ${purchaseInput.supplierName}`,
            date: purchaseInput.purchaseDate,
            createdAt: now,
          });
        }
      }

      const record: Purchase = {
        ...purchaseInput,
        id: purchaseId,
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      // Update supplier payables
      const updatedSuppliersMap = new Map(suppliers.map((s) => [s.id, { ...s }]));
      const newLedgerEntries: LedgerEntry[] = [];
      if (existing && existing.supplierId) {
        const oldSup = updatedSuppliersMap.get(existing.supplierId);
        if (oldSup) {
          oldSup.currentBalance = round2(oldSup.currentBalance - existing.dueAmount);
          oldSup.updatedAt = now;
        }
      }
      if (record.supplierId) {
        const sup = updatedSuppliersMap.get(record.supplierId);
        if (sup) {
          sup.currentBalance = round2(sup.currentBalance + record.dueAmount);
          sup.updatedAt = now;
          if (!existing) {
            newLedgerEntries.push({
              id: generateId('ldg'),
              ownerId,
              shopId: shop.id,
              partyType: 'supplier',
              partyId: sup.id,
              partyName: sup.name,
              entryType: 'credit',
              amount: record.totalAmount,
              balanceAfter: round2(sup.currentBalance + record.paidAmount),
              referenceType: 'purchase',
              referenceId: record.id,
              description: `Purchase Bill ${record.purchaseNumber}`,
              date: record.purchaseDate,
              createdAt: now,
            });
            if (record.paidAmount > 0) {
              newLedgerEntries.push({
                id: generateId('ldg'),
                ownerId,
                shopId: shop.id,
                partyType: 'supplier',
                partyId: sup.id,
                partyName: sup.name,
                entryType: 'debit',
                amount: record.paidAmount,
                balanceAfter: sup.currentBalance,
                referenceType: 'purchase_payment',
                referenceId: record.id,
                description: `Paid on ${record.purchaseNumber} (${record.paymentMode})`,
                date: record.purchaseDate,
                createdAt: now,
              });
            }
          }
        }
      }

      const newPayments: PaymentRecord[] = [];
      if (!existing && record.paidAmount > 0) {
        newPayments.push({
          id: generateId('pay'),
          ownerId,
          shopId: shop.id,
          receiptNumber: `PAY-${Date.now().toString().slice(-6)}`,
          partyType: 'supplier',
          partyId: record.supplierId || 'supplier_cash',
          partyName: record.supplierName,
          direction: 'out',
          paymentType: record.dueAmount > 0 ? 'partial' : 'payment',
          amount: record.paidAmount,
          paymentMethod: record.paymentMode,
          referenceId: record.id,
          referenceNumber: record.purchaseNumber,
          date: record.purchaseDate,
          notes: `Supplier payment for purchase ${record.purchaseNumber}`,
          createdAt: now,
          updatedAt: now,
        });
      }

      const updatedProducts = Array.from(productMap.values());
      const updatedSuppliers = Array.from(updatedSuppliersMap.values());

      await idbPut('purchases', record);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('suppliers', updatedSuppliers);
      if (newStockTxs.length > 0) await idbPutMany('stockTransactions', newStockTxs);
      if (newLedgerEntries.length > 0) await idbPutMany('ledger', newLedgerEntries);
      if (newPayments.length > 0) await idbPutMany('payments', newPayments);

      setPurchases((prev) => (existing ? prev.map((p) => (p.id === record.id ? record : p)) : [record, ...prev]));
      setProducts(updatedProducts);
      setSuppliers(updatedSuppliers);
      if (newStockTxs.length > 0) setStockTransactions((prev) => [...newStockTxs, ...prev]);
      if (newLedgerEntries.length > 0) setLedger((prev) => [...newLedgerEntries, ...prev]);
      if (newPayments.length > 0) setPayments((prev) => [...newPayments, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'purchases', record as unknown as Record<string, unknown>, !existing);
        for (const tx of newStockTxs) {
          void syncRecordToCloud(user, shop.id, 'stockTransactions', tx as unknown as Record<string, unknown>, true);
          const p = productMap.get(tx.productId);
          if (p) void syncRecordToCloud(user, shop.id, 'products', p as unknown as Record<string, unknown>, false);
        }
      }

      await appendAudit(
        shop.id,
        existing ? 'EDIT_PURCHASE' : 'CREATE_PURCHASE',
        'purchase',
        record.id,
        `${existing ? 'Updated' : 'Recorded'} purchase ${record.purchaseNumber} from ${record.supplierName} (₹${record.totalAmount})`
      );

      return record;
    },
    [shop, purchases, products, suppliers, ownerId, user, appendAudit]
  );

  const cancelPurchase = useCallback(
    async (purchaseId: string) => {
      if (!shop) return;
      const target = purchases.find((p) => p.id === purchaseId);
      if (!target || target.status === 'cancelled') return;

      const now = new Date().toISOString();
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newStockTxs: StockTransaction[] = [];

      for (const item of target.items) {
        const prod = productMap.get(item.productId);
        if (prod) {
          const prevStock = prod.currentStock;
          const nextStock = round2(prevStock - item.quantity);
          prod.currentStock = nextStock;
          prod.updatedAt = now;
          newStockTxs.push({
            id: generateId('stk'),
            ownerId,
            shopId: shop.id,
            productId: prod.id,
            productName: prod.name,
            type: 'purchase_cancel',
            quantityChange: -item.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            referenceId: target.id,
            referenceNumber: target.purchaseNumber,
            notes: `Stock reversed on cancelling purchase ${target.purchaseNumber}`,
            date: getTodayISO(),
            createdAt: now,
          });
        }
      }

      const updatedSuppliers = suppliers.map((s) =>
        s.id === target.supplierId
          ? { ...s, currentBalance: round2(s.currentBalance - target.dueAmount), updatedAt: now }
          : s
      );

      const cancelled: Purchase = { ...target, status: 'cancelled', dueAmount: 0, updatedAt: now };
      const updatedProducts = Array.from(productMap.values());
      await idbPut('purchases', cancelled);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('suppliers', updatedSuppliers);
      if (newStockTxs.length > 0) await idbPutMany('stockTransactions', newStockTxs);

      setPurchases((prev) => prev.map((p) => (p.id === purchaseId ? cancelled : p)));
      setProducts(updatedProducts);
      setSuppliers(updatedSuppliers);
      if (newStockTxs.length > 0) setStockTransactions((prev) => [...newStockTxs, ...prev]);

      await appendAudit(shop.id, 'CANCEL_PURCHASE', 'purchase', target.id, `Cancelled purchase ${target.purchaseNumber}`);
    },
    [shop, purchases, products, suppliers, ownerId, appendAudit]
  );

  const deletePurchase = useCallback(
    async (purchaseId: string) => {
      if (!shop) return;
      const target = purchases.find((p) => p.id === purchaseId);
      if (!target) return;
      if (target.status === 'active') {
        await cancelPurchase(purchaseId);
      }
      await idbDelete('purchases', purchaseId);
      setPurchases((prev) => prev.filter((p) => p.id !== purchaseId));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'purchases', purchaseId);
      }
    },
    [shop, purchases, cancelPurchase, user]
  );

  // --- STOCK ADJUSTMENT ---
  const adjustStock = useCallback(
    async (params: {
      productId: string;
      type: StockTransactionType;
      quantityChange: number;
      notes: string;
      date?: string;
    }) => {
      if (!shop) throw new Error('Shop not initialized');
      const prod = products.find((p) => p.id === params.productId);
      if (!prod) throw new Error('Product not found');

      const newStock = round2(prod.currentStock + params.quantityChange);
      if (newStock < 0 && !shop.allowNegativeStock) {
        throw new Error(
          `Cannot reduce stock below 0 for "${prod.name}" (Current: ${prod.currentStock} ${prod.unit}). Enable negative stock in Settings if needed.`
        );
      }

      const now = new Date().toISOString();
      const updatedProd: Product = { ...prod, currentStock: newStock, updatedAt: now };
      const tx: StockTransaction = {
        id: generateId('stk'),
        ownerId,
        shopId: shop.id,
        productId: prod.id,
        productName: prod.name,
        type: params.type,
        quantityChange: params.quantityChange,
        previousStock: prod.currentStock,
        newStock,
        referenceId: prod.id,
        referenceNumber: params.type.toUpperCase(),
        notes: params.notes || 'Manual stock adjustment',
        date: params.date || getTodayISO(),
        createdAt: now,
      };

      await idbPut('products', updatedProd);
      await idbPut('stockTransactions', tx);
      setProducts((prev) => prev.map((p) => (p.id === prod.id ? updatedProd : p)));
      setStockTransactions((prev) => [tx, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'products', updatedProd as unknown as Record<string, unknown>, false);
        void syncRecordToCloud(user, shop.id, 'stockTransactions', tx as unknown as Record<string, unknown>, true);
      }
      await appendAudit(
        shop.id,
        'STOCK_ADJUSTMENT',
        'product',
        prod.id,
        `${params.type} (${params.quantityChange > 0 ? '+' : ''}${params.quantityChange}) on "${prod.name}" -> ${newStock}`
      );
    },
    [shop, products, ownerId, user, appendAudit]
  );

  // --- PAYMENTS & UDHAR KHATA ---
  const recordPayment = useCallback(
    async (params: {
      partyType: 'customer' | 'supplier';
      partyId: string;
      direction: 'in' | 'out';
      paymentType: 'payment' | 'partial' | 'advance' | 'refund';
      amount: number;
      paymentMethod: PaymentMethod;
      referenceId?: string;
      referenceNumber?: string;
      date: string;
      notes: string;
    }) => {
      if (!shop) throw new Error('Shop not initialized');
      const amt = round2(Number(params.amount));
      if (amt <= 0) throw new Error('Payment amount must be greater than zero.');

      const now = new Date().toISOString();
      let partyName = 'Party';
      let balanceAfter = 0;

      if (params.partyType === 'customer') {
        const cust = customers.find((c) => c.id === params.partyId);
        if (!cust) throw new Error('Customer not found');
        partyName = cust.name;
        const delta = params.direction === 'in' ? -amt : amt;
        balanceAfter = round2(cust.currentBalance + delta);
        const updatedCust: Customer = { ...cust, currentBalance: balanceAfter, updatedAt: now };
        await idbPut('customers', updatedCust);
        setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updatedCust : c)));
        if (user) {
          void syncRecordToCloud(user, shop.id, 'customers', updatedCust as unknown as Record<string, unknown>, false);
        }

        // If linked to an invoice, update invoice paidAmount & dueAmount
        if (params.referenceId && params.direction === 'in') {
          const inv = invoices.find((i) => i.id === params.referenceId && i.status === 'active');
          if (inv) {
            const newPaid = round2(inv.paidAmount + amt);
            const newDue = round2(Math.max(0, inv.grandTotal - newPaid));
            const updatedInv: Invoice = {
              ...inv,
              paidAmount: newPaid,
              dueAmount: newDue,
              paymentStatus: newDue === 0 ? 'paid' : 'partial',
              updatedAt: now,
            };
            await idbPut('invoices', updatedInv);
            setInvoices((prev) => prev.map((i) => (i.id === inv.id ? updatedInv : i)));
            if (user) {
              void syncRecordToCloud(user, shop.id, 'invoices', updatedInv as unknown as Record<string, unknown>, false);
            }
          }
        }
      } else {
        const sup = suppliers.find((s) => s.id === params.partyId);
        if (!sup) throw new Error('Supplier not found');
        partyName = sup.name;
        const delta = params.direction === 'out' ? -amt : amt;
        balanceAfter = round2(sup.currentBalance + delta);
        const updatedSup: Supplier = { ...sup, currentBalance: balanceAfter, updatedAt: now };
        await idbPut('suppliers', updatedSup);
        setSuppliers((prev) => prev.map((s) => (s.id === sup.id ? updatedSup : s)));
        if (user) {
          void syncRecordToCloud(user, shop.id, 'suppliers', updatedSup as unknown as Record<string, unknown>, false);
        }
      }

      const payment: PaymentRecord = {
        id: generateId('pay'),
        ownerId,
        shopId: shop.id,
        receiptNumber: `${params.direction === 'in' ? 'RCP' : 'PAY'}-${Date.now().toString().slice(-6)}`,
        partyType: params.partyType,
        partyId: params.partyId,
        partyName,
        direction: params.direction,
        paymentType: params.paymentType,
        amount: amt,
        paymentMethod: params.paymentMethod,
        referenceId: params.referenceId || '',
        referenceNumber: params.referenceNumber || '',
        date: params.date,
        notes: params.notes,
        createdAt: now,
        updatedAt: now,
      };

      const ledgerEntry: LedgerEntry = {
        id: generateId('ldg'),
        ownerId,
        shopId: shop.id,
        partyType: params.partyType,
        partyId: params.partyId,
        partyName,
        entryType:
          params.partyType === 'customer'
            ? params.direction === 'in'
              ? 'credit'
              : 'debit'
            : params.direction === 'out'
            ? 'debit'
            : 'credit',
        amount: amt,
        balanceAfter,
        referenceType: 'payment',
        referenceId: payment.id,
        description: `${params.paymentType.toUpperCase()} (${params.paymentMethod})${params.notes ? ' — ' + params.notes : ''}`,
        date: params.date,
        createdAt: now,
      };

      await idbPut('payments', payment);
      await idbPut('ledger', ledgerEntry);
      setPayments((prev) => [payment, ...prev]);
      setLedger((prev) => [ledgerEntry, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'payments', payment as unknown as Record<string, unknown>, true);
        void syncRecordToCloud(user, shop.id, 'ledger', ledgerEntry as unknown as Record<string, unknown>, true);
      }

      await appendAudit(
        shop.id,
        params.direction === 'in' ? 'RECEIVE_PAYMENT' : 'MAKE_PAYMENT',
        'payment',
        payment.id,
        `${params.direction === 'in' ? 'Received' : 'Paid'} ₹${amt} (${params.paymentMethod}) — ${partyName}`
      );

      return payment;
    },
    [shop, customers, suppliers, invoices, ownerId, user, appendAudit]
  );

  const recordManualUdhar = useCallback(
    async (params: {
      partyType: 'customer' | 'supplier';
      partyId: string;
      entryType: 'debit' | 'credit';
      amount: number;
      date: string;
      description: string;
    }) => {
      if (!shop) throw new Error('Shop not initialized');
      const amt = round2(Number(params.amount));
      if (amt <= 0) throw new Error('Amount must be greater than zero.');
      const now = new Date().toISOString();
      let partyName = '';
      let balanceAfter = 0;

      if (params.partyType === 'customer') {
        const cust = customers.find((c) => c.id === params.partyId);
        if (!cust) throw new Error('Customer not found');
        partyName = cust.name;
        // Customer Debit = gave credit/udhar (+balance); Credit = payment received (-balance)
        balanceAfter = round2(cust.currentBalance + (params.entryType === 'debit' ? amt : -amt));
        const updated: Customer = { ...cust, currentBalance: balanceAfter, updatedAt: now };
        await idbPut('customers', updated);
        setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updated : c)));
        if (user) void syncRecordToCloud(user, shop.id, 'customers', updated as unknown as Record<string, unknown>, false);
      } else {
        const sup = suppliers.find((s) => s.id === params.partyId);
        if (!sup) throw new Error('Supplier not found');
        partyName = sup.name;
        balanceAfter = round2(sup.currentBalance + (params.entryType === 'credit' ? amt : -amt));
        const updated: Supplier = { ...sup, currentBalance: balanceAfter, updatedAt: now };
        await idbPut('suppliers', updated);
        setSuppliers((prev) => prev.map((s) => (s.id === sup.id ? updated : s)));
        if (user) void syncRecordToCloud(user, shop.id, 'suppliers', updated as unknown as Record<string, unknown>, false);
      }

      const entry: LedgerEntry = {
        id: generateId('ldg'),
        ownerId,
        shopId: shop.id,
        partyType: params.partyType,
        partyId: params.partyId,
        partyName,
        entryType: params.entryType,
        amount: amt,
        balanceAfter,
        referenceType: 'udhar',
        referenceId: params.partyId,
        description: params.description || (params.entryType === 'debit' ? 'Udhar Given' : 'Udhar Settled'),
        date: params.date,
        createdAt: now,
      };
      await idbPut('ledger', entry);
      setLedger((prev) => [entry, ...prev]);
      if (user) void syncRecordToCloud(user, shop.id, 'ledger', entry as unknown as Record<string, unknown>, true);
      await appendAudit(shop.id, 'UDHAR_ENTRY', 'ledger', entry.id, `Udhar ${params.entryType} ₹${amt} for ${partyName}`);
    },
    [shop, customers, suppliers, ownerId, user, appendAudit]
  );

  // --- EXPENSES ---
  const saveExpense = useCallback(
    async (exp: Omit<Expense, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      if (!shop) throw new Error('Shop not initialized');
      const now = new Date().toISOString();
      const existing = existingId ? expenses.find((e) => e.id === existingId) : undefined;
      const record: Expense = {
        ...exp,
        id: existingId || generateId('exp'),
        ownerId,
        shopId: shop.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await idbPut('expenses', record);
      setExpenses((prev) => (existing ? prev.map((e) => (e.id === record.id ? record : e)) : [record, ...prev]));
      if (user) {
        void syncRecordToCloud(user, shop.id, 'expenses', record as unknown as Record<string, unknown>, !existing);
      }
      await appendAudit(shop.id, existing ? 'UPDATE_EXPENSE' : 'CREATE_EXPENSE', 'expense', record.id, `Expense "${record.title}" ₹${record.amount}`);
      return record;
    },
    [shop, expenses, ownerId, user, appendAudit]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      if (!shop) return;
      await idbDelete('expenses', id);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      if (user) {
        void deleteRecordFromCloud(user, shop.id, 'expenses', id);
      }
    },
    [shop, user]
  );

  // --- SALES & PURCHASE RETURNS ---
  const processSalesReturn = useCallback(
    async (params: { invoiceId: string; items: ReturnItem[]; reason: string; date: string }) => {
      if (!shop) throw new Error('Shop not initialized');
      const inv = invoices.find((i) => i.id === params.invoiceId && i.status === 'active');
      if (!inv) throw new Error('Original active invoice not found.');

      const validItems = params.items.filter((i) => i.quantity > 0);
      if (validItems.length === 0) throw new Error('Select at least one item quantity to return.');

      // Enforce eligible quantity guard (prevent returning > original qty minus prior returns)
      const priorReturns = returns.filter((r) => r.returnType === 'sales_return' && r.originalId === inv.id);
      for (const retItem of validItems) {
        const origItem = inv.items.find((i) => i.productId === retItem.productId && i.productName === retItem.productName);
        if (!origItem) throw new Error(`Item "${retItem.productName}" not found on invoice.`);
        const alreadyReturned = priorReturns.reduce(
          (sum, r) =>
            sum +
            r.items
              .filter((ri) => ri.productId === retItem.productId && ri.productName === retItem.productName)
              .reduce((s, ri) => s + ri.quantity, 0),
          0
        );
        const eligible = round2(origItem.quantity - alreadyReturned);
        if (retItem.quantity > eligible) {
          throw new Error(`Cannot return ${retItem.quantity} of "${retItem.productName}". Eligible remaining: ${eligible}.`);
        }
      }

      const now = new Date().toISOString();
      const taxableAmount = round2(validItems.reduce((s, i) => s + i.taxableAmount, 0));
      const cgstAmount = round2(validItems.reduce((s, i) => s + i.cgst, 0));
      const sgstAmount = round2(validItems.reduce((s, i) => s + i.sgst, 0));
      const igstAmount = round2(validItems.reduce((s, i) => s + i.igst, 0));
      const totalAmount = round2(validItems.reduce((s, i) => s + i.total, 0));

      const noteNumber = `CN-${Date.now().toString().slice(-6)}`;
      const record: ReturnRecord = {
        id: generateId('ret'),
        ownerId,
        shopId: shop.id,
        returnType: 'sales_return',
        noteNumber,
        originalId: inv.id,
        originalNumber: inv.invoiceNumber,
        partyId: inv.customerId,
        partyName: inv.customerName || 'Walk-in Customer',
        items: validItems,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        totalAmount,
        reason: params.reason || 'Customer return',
        date: params.date,
        createdAt: now,
      };

      // Increase stock for returned items
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newTxs: StockTransaction[] = [];
      for (const item of validItems) {
        const prod = productMap.get(item.productId);
        if (prod) {
          const prevStock = prod.currentStock;
          const nextStock = round2(prevStock + item.quantity);
          prod.currentStock = nextStock;
          prod.updatedAt = now;
          newTxs.push({
            id: generateId('stk'),
            ownerId,
            shopId: shop.id,
            productId: prod.id,
            productName: prod.name,
            type: 'sale_return',
            quantityChange: item.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            referenceId: record.id,
            referenceNumber: noteNumber,
            notes: `Sales return (${noteNumber}) against ${inv.invoiceNumber}`,
            date: params.date,
            createdAt: now,
          });
        }
      }

      // Credit customer balance
      const newLedger: LedgerEntry[] = [];
      const updatedCustomers = customers.map((c) => {
        if (c.id === inv.customerId) {
          const nextBal = round2(c.currentBalance - totalAmount);
          newLedger.push({
            id: generateId('ldg'),
            ownerId,
            shopId: shop.id,
            partyType: 'customer',
            partyId: c.id,
            partyName: c.name,
            entryType: 'credit',
            amount: totalAmount,
            balanceAfter: nextBal,
            referenceType: 'sales_return',
            referenceId: record.id,
            description: `Credit Note ${noteNumber} (${inv.invoiceNumber})`,
            date: params.date,
            createdAt: now,
          });
          return { ...c, currentBalance: nextBal, updatedAt: now };
        }
        return c;
      });

      const updatedProducts = Array.from(productMap.values());
      await idbPut('returns', record);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('customers', updatedCustomers);
      if (newTxs.length > 0) await idbPutMany('stockTransactions', newTxs);
      if (newLedger.length > 0) await idbPutMany('ledger', newLedger);

      setReturns((prev) => [record, ...prev]);
      setProducts(updatedProducts);
      setCustomers(updatedCustomers);
      if (newTxs.length > 0) setStockTransactions((prev) => [...newTxs, ...prev]);
      if (newLedger.length > 0) setLedger((prev) => [...newLedger, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'returns', record as unknown as Record<string, unknown>, true);
      }
      await appendAudit(shop.id, 'SALES_RETURN', 'return', record.id, `Credit Note ${noteNumber} for ${inv.invoiceNumber} (₹${totalAmount})`);
      return record;
    },
    [shop, invoices, returns, products, customers, ownerId, user, appendAudit]
  );

  const processPurchaseReturn = useCallback(
    async (params: { purchaseId: string; items: ReturnItem[]; reason: string; date: string }) => {
      if (!shop) throw new Error('Shop not initialized');
      const pur = purchases.find((p) => p.id === params.purchaseId && p.status === 'active');
      if (!pur) throw new Error('Original active purchase not found.');

      const validItems = params.items.filter((i) => i.quantity > 0);
      if (validItems.length === 0) throw new Error('Select at least one item quantity to return.');

      const priorReturns = returns.filter((r) => r.returnType === 'purchase_return' && r.originalId === pur.id);
      for (const retItem of validItems) {
        const origItem = pur.items.find((i) => i.productId === retItem.productId && i.productName === retItem.productName);
        if (!origItem) throw new Error(`Item "${retItem.productName}" not found on purchase.`);
        const alreadyReturned = priorReturns.reduce(
          (sum, r) =>
            sum +
            r.items
              .filter((ri) => ri.productId === retItem.productId && ri.productName === retItem.productName)
              .reduce((s, ri) => s + ri.quantity, 0),
          0
        );
        const eligible = round2(origItem.quantity - alreadyReturned);
        if (retItem.quantity > eligible) {
          throw new Error(`Cannot return ${retItem.quantity} of "${retItem.productName}". Eligible remaining: ${eligible}.`);
        }
      }

      const now = new Date().toISOString();
      const taxableAmount = round2(validItems.reduce((s, i) => s + i.taxableAmount, 0));
      const cgstAmount = round2(validItems.reduce((s, i) => s + i.cgst, 0));
      const sgstAmount = round2(validItems.reduce((s, i) => s + i.sgst, 0));
      const igstAmount = round2(validItems.reduce((s, i) => s + i.igst, 0));
      const totalAmount = round2(validItems.reduce((s, i) => s + i.total, 0));

      const noteNumber = `DN-${Date.now().toString().slice(-6)}`;
      const record: ReturnRecord = {
        id: generateId('ret'),
        ownerId,
        shopId: shop.id,
        returnType: 'purchase_return',
        noteNumber,
        originalId: pur.id,
        originalNumber: pur.purchaseNumber,
        partyId: pur.supplierId,
        partyName: pur.supplierName,
        items: validItems,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        totalAmount,
        reason: params.reason || 'Returned to supplier',
        date: params.date,
        createdAt: now,
      };

      // Reduce stock for returned items
      const productMap = new Map(products.map((p) => [p.id, { ...p }]));
      const newTxs: StockTransaction[] = [];
      for (const item of validItems) {
        const prod = productMap.get(item.productId);
        if (prod) {
          const prevStock = prod.currentStock;
          const nextStock = round2(prevStock - item.quantity);
          if (nextStock < 0 && !shop.allowNegativeStock) {
            throw new Error(`Insufficient current stock to return "${prod.name}".`);
          }
          prod.currentStock = nextStock;
          prod.updatedAt = now;
          newTxs.push({
            id: generateId('stk'),
            ownerId,
            shopId: shop.id,
            productId: prod.id,
            productName: prod.name,
            type: 'purchase_return',
            quantityChange: -item.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            referenceId: record.id,
            referenceNumber: noteNumber,
            notes: `Purchase return (${noteNumber}) against ${pur.purchaseNumber}`,
            date: params.date,
            createdAt: now,
          });
        }
      }

      // Reduce supplier payable balance
      const newLedger: LedgerEntry[] = [];
      const updatedSuppliers = suppliers.map((s) => {
        if (s.id === pur.supplierId) {
          const nextBal = round2(s.currentBalance - totalAmount);
          newLedger.push({
            id: generateId('ldg'),
            ownerId,
            shopId: shop.id,
            partyType: 'supplier',
            partyId: s.id,
            partyName: s.name,
            entryType: 'debit',
            amount: totalAmount,
            balanceAfter: nextBal,
            referenceType: 'purchase_return',
            referenceId: record.id,
            description: `Debit Note ${noteNumber} (${pur.purchaseNumber})`,
            date: params.date,
            createdAt: now,
          });
          return { ...s, currentBalance: nextBal, updatedAt: now };
        }
        return s;
      });

      const updatedProducts = Array.from(productMap.values());
      await idbPut('returns', record);
      await idbPutMany('products', updatedProducts);
      await idbPutMany('suppliers', updatedSuppliers);
      if (newTxs.length > 0) await idbPutMany('stockTransactions', newTxs);
      if (newLedger.length > 0) await idbPutMany('ledger', newLedger);

      setReturns((prev) => [record, ...prev]);
      setProducts(updatedProducts);
      setSuppliers(updatedSuppliers);
      if (newTxs.length > 0) setStockTransactions((prev) => [...newTxs, ...prev]);
      if (newLedger.length > 0) setLedger((prev) => [...newLedger, ...prev]);

      if (user) {
        void syncRecordToCloud(user, shop.id, 'returns', record as unknown as Record<string, unknown>, true);
      }
      await appendAudit(shop.id, 'PURCHASE_RETURN', 'return', record.id, `Debit Note ${noteNumber} for ${pur.purchaseNumber} (₹${totalAmount})`);
      return record;
    },
    [shop, purchases, returns, products, suppliers, ownerId, user, appendAudit]
  );

  // --- BACKUP & RESTORE ---
  const exportFullBackup = useCallback((): BackupPayload | null => {
    if (!shop) return null;
    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      appName: 'SMART BILL BOOK',
      shop,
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
  }, [
    shop,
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
  ]);

  const restoreFromBackup = useCallback(
    async (rawJson: unknown) => {
      const check = validateBackupPayload(rawJson);
      if (!check.valid || !check.payload) {
        throw new Error(check.error || 'Backup file validation failed.');
      }
      await replaceAllFromBackup(check.payload);
      await reloadFromLocal();
    },
    [reloadFromLocal]
  );

  const value: AppContextValue = {
    loading,
    shop,
    user,
    authReady,
    cloudSyncing,
    firebaseEnabled: firebaseReady,
    activeTab,
    setActiveTab,
    editingInvoiceId,
    setEditingInvoiceId,
    duplicatingInvoiceId,
    setDuplicatingInvoiceId,
    pinLocked,
    unlockWithPin: () => setPinLocked(false),
    lockApp: () => {
      if (shop?.pinEnabled && shop.pinHash) setPinLocked(true);
    },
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
    toasts,
    notify,
    dismissToast,
    t,
    language,
    theme,
    setLanguage,
    setTheme,
    handleGoogleSignIn,
    handleSignOut,
    syncAllToCloud,
    pullAllFromCloud,
    saveShop,
    saveCategory,
    deleteCategory,
    saveProduct,
    deleteProduct,
    duplicateProduct,
    importProductsBulk,
    saveCustomer,
    deleteCustomer,
    saveSupplier,
    deleteSupplier,
    saveInvoice,
    cancelInvoice,
    savePurchase,
    cancelPurchase,
    deletePurchase,
    adjustStock,
    recordPayment,
    recordManualUdhar,
    saveExpense,
    deleteExpense,
    processSalesReturn,
    processPurchaseReturn,
    exportFullBackup,
    restoreFromBackup,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
