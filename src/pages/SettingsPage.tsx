import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Lock,
  LogOut,
  Save,
  Shield,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { firebaseProjectInfo } from '../services/firebase';
import {
  BusinessCategory,
  InvoiceTemplate,
  InvoiceType,
  LanguageCode,
  PrinterType,
  ShopProfile,
  TaxType,
  ThemeMode,
} from '../types/models';
import {
  BUSINESS_CATEGORIES,
  BUSINESS_TYPES,
  GST_RATES,
  INDIAN_STATES,
  INVOICE_TEMPLATES,
  INVOICE_TYPES,
} from '../utils/constants';
import { compressImageFile, getTodayISO, hashPin } from '../utils/billingMath';
import { ConfirmDialog, inputClass, labelClass } from '../components/common/UiPrimitives';

export function SettingsPage() {
  const {
    shop,
    user,
    cloudSyncing,
    firebaseEnabled,
    saveShop,
    handleGoogleSignIn,
    handleSignOut,
    syncAllToCloud,
    pullAllFromCloud,
    exportFullBackup,
    restoreFromBackup,
    lockApp,
    notify,
  } = useApp();

  const [tab, setTab] = useState<'shop' | 'invoice' | 'app' | 'security' | 'backup'>('shop');
  const [form, setForm] = useState<ShopProfile | null>(shop);
  const [saving, setSaving] = useState(false);

  // PIN management
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Restore confirmation (never silently replaces data)
  const [pendingRestoreJson, setPendingRestoreJson] = useState<unknown | null>(null);
  const [restorePreviewName, setRestorePreviewName] = useState('');

  useEffect(() => {
    setForm(shop);
  }, [shop]);

  if (!form) return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveShop(form, false);
      notify('success', 'Settings saved successfully.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.length < 4) {
      notify('error', 'PIN must be at least 4 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      notify('error', 'PIN confirmation does not match.');
      return;
    }
    const hashed = await hashPin(newPin);
    await saveShop({ ...form, pinEnabled: true, pinHash: hashed }, false);
    setNewPin('');
    setConfirmPin('');
    notify('success', 'App PIN lock enabled.');
  };

  const handleDisablePin = async () => {
    await saveShop({ ...form, pinEnabled: false, pinHash: '' }, false);
    notify('info', 'App PIN lock disabled.');
  };

  const handleExportJsonBackup = () => {
    const payload = exportFullBackup();
    if (!payload) return;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SmartBillBook_Backup_${form.shopName.replace(/[^a-zA-Z0-9]/g, '_')}_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Full JSON backup exported.');
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setRestorePreviewName(parsed?.shop?.shopName || file.name);
      setPendingRestoreJson(parsed);
    } catch {
      notify('error', 'Selected file is not valid JSON.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'shop', label: 'Shop Info' },
          { id: 'invoice', label: 'Invoice, Tax & Printer' },
          { id: 'app', label: 'App & Display' },
          { id: 'security', label: 'Account, Cloud & PIN' },
          { id: 'backup', label: 'Backup & Restore' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#2563EB] text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {(tab === 'shop' || tab === 'invoice' || tab === 'app') && (
        <form onSubmit={handleSaveSettings} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {tab === 'shop' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                    {form.logoDataUrl ? (
                      <img src={form.logoDataUrl} alt="Shop Logo" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs text-slate-400">Logo</span>
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const url = await compressImageFile(f, 360, 0.8);
                        setForm({ ...form, logoDataUrl: url });
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-28 h-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                    {form.signatureDataUrl ? (
                      <img src={form.signatureDataUrl} alt="Signature" className="h-full object-contain" />
                    ) : (
                      <span className="text-xs text-slate-400">Signature</span>
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Signature
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const url = await compressImageFile(f, 320, 0.8);
                        setForm({ ...form, signatureDataUrl: url });
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className={labelClass}>Shop Name *</label>
                  <input type="text" required value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Owner Name *</label>
                  <input type="text" required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Business Category</label>
                  <select value={form.businessCategory} onChange={(e) => setForm({ ...form, businessCategory: e.target.value as BusinessCategory })} className={inputClass}>
                    {BUSINESS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Business Type</label>
                  <select value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className={inputClass}>
                    {BUSINESS_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Mobile Number</label>
                  <input type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>WhatsApp Number</label>
                  <input type="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Address</label>
                  <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>City</label>
                  <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>State</label>
                  <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputClass}>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>PIN Code</label>
                  <input type="text" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className={inputClass} />
                </div>
              </div>
            </div>
          )}

          {tab === 'invoice' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelClass}>GST Registered</label>
                  <select
                    value={form.gstRegistered ? 'yes' : 'no'}
                    onChange={(e) => setForm({ ...form, gstRegistered: e.target.value === 'yes' })}
                    className={inputClass}
                  >
                    <option value="yes">Yes — GST Registered</option>
                    <option value="no">No — Non-GST</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>GSTIN Number</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Default GST Rate</label>
                  <select
                    value={form.defaultGstRate}
                    onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
                    className={inputClass}
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Invoice Prefix</label>
                  <input type="text" value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>Next Auto Invoice Number</label>
                  <input type="number" min={1} value={form.nextInvoiceNumber} onChange={(e) => setForm({ ...form, nextInvoiceNumber: Math.max(1, Number(e.target.value) || 1) })} className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>Default Tax Calculation</label>
                  <select value={form.defaultTaxType} onChange={(e) => setForm({ ...form, defaultTaxType: e.target.value as TaxType })} className={inputClass}>
                    <option value="exclusive">GST Exclusive</option>
                    <option value="inclusive">GST Inclusive</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Default Invoice Type</label>
                  <select value={form.defaultInvoiceType} onChange={(e) => setForm({ ...form, defaultInvoiceType: e.target.value as InvoiceType })} className={inputClass}>
                    {INVOICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Default Invoice Template</label>
                  <select value={form.defaultTemplate} onChange={(e) => setForm({ ...form, defaultTemplate: e.target.value as InvoiceTemplate })} className={inputClass}>
                    {INVOICE_TEMPLATES.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Default Printer Size</label>
                  <select value={form.printerType} onChange={(e) => setForm({ ...form, printerType: e.target.value as PrinterType })} className={inputClass}>
                    <option value="A4">A4 Standard Printer</option>
                    <option value="80mm">Thermal Printer 80mm</option>
                    <option value="58mm">Thermal Printer 58mm</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClass}>Terms & Conditions (Shown on Invoices)</label>
                <textarea rows={3} value={form.termsAndConditions} onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })} className={inputClass} />
              </div>

              <div>
                <label className={labelClass}>Thank You Message</label>
                <input type="text" value={form.thankYouMessage} onChange={(e) => setForm({ ...form, thankYouMessage: e.target.value })} className={inputClass} />
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.allowNegativeStock}
                  onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
                  className="rounded border-slate-300 text-[#2563EB]"
                />
                Allow Negative Stock Billing (Override zero-stock safety guard)
              </label>
            </div>
          )}

          {tab === 'app' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Language</label>
                <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as LanguageCode })} className={inputClass}>
                  <option value="en">English</option>
                  <option value="hi">हिंदी (Hindi)</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Theme</label>
                <select value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as ThemeMode })} className={inputClass}>
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Currency Symbol</label>
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputClass}>
                  <option value="₹">Indian Rupee (₹)</option>
                  <option value="$">US Dollar ($)</option>
                  <option value="AED ">UAE Dirham (AED)</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Firebase Cloud Sync & Google Authentication */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-5 h-5 text-[#2563EB]" />
              <div>
                <h2 className="font-display text-base font-bold">Firebase Cloud & Account</h2>
                <p className="text-xs text-slate-500">
                  {firebaseEnabled
                    ? `Connected to project ${firebaseProjectInfo.projectId} · Offline IndexedDB active`
                    : 'Running in Offline Local IndexedDB mode'}
                </p>
              </div>
            </div>

            {user ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-white">{user.displayName || 'Shop Owner'}</p>
                  <p className="text-xs text-slate-500">{user.email}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => void syncAllToCloud()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-60"
                  >
                    <CloudUpload className="w-4 h-4" />
                    {cloudSyncing ? 'Syncing...' : 'Sync Local to Cloud'}
                  </button>
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => void pullAllFromCloud()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-60"
                  >
                    <CloudDownload className="w-4 h-4" />
                    Pull from Cloud
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Your billing records are automatically saved locally in IndexedDB. Sign in with Google to enable real-time Firebase Firestore cloud backup across devices.
                </p>
                {firebaseEnabled && (
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white"
                  >
                    <Cloud className="w-4 h-4" />
                    Sign in with Google
                  </button>
                )}
              </div>
            )}
          </div>

          {/* App PIN Lock */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-[#2563EB]" />
                <div>
                  <h2 className="font-display text-base font-bold">App PIN Lock</h2>
                  <p className="text-xs text-slate-500">
                    Status: {form.pinEnabled ? 'Active' : 'Disabled'}
                  </p>
                </div>
              </div>
              {form.pinEnabled && (
                <button
                  type="button"
                  onClick={lockApp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock Now
                </button>
              )}
            </div>

            <form onSubmit={handleSetPin} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>{form.pinEnabled ? 'New PIN (4–8 digits)' : 'Set PIN (4–8 digits)'}</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Confirm PIN</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
                  {form.pinEnabled ? 'Change PIN' : 'Enable PIN Lock'}
                </button>
                {form.pinEnabled && (
                  <button
                    type="button"
                    onClick={() => void handleDisablePin()}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400"
                  >
                    Disable PIN
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 max-w-2xl">
          <div>
            <h2 className="font-display text-base font-bold">JSON Data Backup & Restore</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Exports complete Shop Profile, Products, Categories, Customers, Suppliers, Invoices, Purchases, Payments, Expenses, Stock History, Returns, Ledger, and Audit Logs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white"
            >
              <Download className="w-4 h-4" />
              Export Full Backup (JSON)
            </button>

            <label className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              Import & Restore Backup
              <input type="file" accept=".json,application/json" onChange={handlePickRestoreFile} className="hidden" />
            </label>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingRestoreJson}
        title="Confirm Backup Restore"
        message={`Restoring backup "${restorePreviewName}" will validate the file structure and replace your current local records. Please export a backup first if you want to keep current data. Proceed with restore?`}
        confirmLabel="Validate & Restore"
        danger={false}
        onCancel={() => setPendingRestoreJson(null)}
        onConfirm={async () => {
          try {
            await restoreFromBackup(pendingRestoreJson);
            notify('success', `Backup "${restorePreviewName}" restored successfully.`);
          } catch (err) {
            notify('error', err instanceof Error ? err.message : 'Backup validation failed. Existing data untouched.');
          } finally {
            setPendingRestoreJson(null);
          }
        }}
      />
    </div>
  );
}
