import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, Cloud, Upload } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { BusinessCategory, ShopProfile, TaxType } from '../../types/models';
import {
  BUSINESS_CATEGORIES,
  BUSINESS_TYPES,
  DEFAULT_TERMS,
  DEFAULT_THANK_YOU,
  INDIAN_STATES,
} from '../../utils/constants';
import { compressImageFile, generateId } from '../../utils/billingMath';
import { BrandLogo, OFFICIAL_LOGO_SRC } from '../common/BrandLogo';
import { inputClass, labelClass } from '../common/UiPrimitives';

export function ShopSetupWizard() {
  const { saveShop, handleGoogleSignIn, user, firebaseEnabled, notify, t, language, setLanguage } = useApp();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    shopName: '',
    ownerName: '',
    logoDataUrl: '',
    mobile: '',
    whatsapp: '',
    email: user?.email || '',
    address: '',
    city: '',
    state: 'Maharashtra',
    pinCode: '',
    country: 'India',
    gstRegistered: true,
    gstin: '',
    businessType: 'Retail',
    businessCategory: 'General Store' as BusinessCategory,
    invoicePrefix: 'INV-',
    currency: '₹',
    defaultTaxType: 'exclusive' as TaxType,
  });

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360, 0.8);
      setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch {
      notify('error', 'Could not read logo image.');
    }
  };

  const handleNext = () => {
    if (step === 1) {
      if (!form.shopName.trim()) {
        notify('error', 'Please enter your Shop Name.');
        return;
      }
      if (!form.ownerName.trim()) {
        notify('error', 'Please enter Owner Name.');
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.shopName.trim() || !form.ownerName.trim()) {
      notify('error', 'Shop Name and Owner Name are required.');
      return;
    }
    if (form.gstRegistered && form.gstin.trim() && form.gstin.trim().length !== 15) {
      notify('warning', 'Indian GSTIN is typically 15 characters. You can update it anytime in Settings.');
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const newShop: ShopProfile = {
        id: generateId('shop'),
        ownerId: user?.uid || 'local_owner',
        shopName: form.shopName.trim(),
        ownerName: form.ownerName.trim(),
        logoDataUrl: form.logoDataUrl,
        signatureDataUrl: '',
        mobile: form.mobile.trim(),
        whatsapp: form.whatsapp.trim() || form.mobile.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state,
        pinCode: form.pinCode.trim(),
        country: form.country.trim() || 'India',
        gstRegistered: form.gstRegistered,
        gstin: form.gstRegistered ? form.gstin.trim().toUpperCase() : '',
        businessType: form.businessType,
        businessCategory: form.businessCategory,
        invoicePrefix: form.invoicePrefix.trim() || 'INV-',
        nextInvoiceNumber: 1,
        currency: form.currency || '₹',
        defaultTaxType: form.defaultTaxType,
        termsAndConditions: DEFAULT_TERMS,
        thankYouMessage: DEFAULT_THANK_YOU,
        defaultInvoiceType: form.gstRegistered ? 'GST Tax Invoice' : 'Non-GST Bill',
        defaultTemplate: 'modern',
        defaultGstRate: form.gstRegistered ? 18 : 0,
        printerType: 'A4',
        language,
        theme: 'light',
        allowNegativeStock: false,
        pinEnabled: false,
        pinHash: '',
        createdAt: now,
        updatedAt: now,
      };
      await saveShop(newShop, true);
      notify('success', `Welcome to SMART BILL BOOK! "${newShop.shopName}" is ready.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save shop setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1120] flex flex-col">
      {/* Top bar */}
      <header className="bg-[#0F2342] text-white px-5 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded-lg bg-white/10 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => void setLanguage('en')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  language === 'en' ? 'bg-white text-[#0F2342]' : 'text-blue-100 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => void setLanguage('hi')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  language === 'hi' ? 'bg-white text-[#0F2342]' : 'text-blue-100 hover:text-white'
                }`}
              >
                हिंदी
              </button>
            </div>
            {firebaseEnabled && !user && (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                Sign In & Restore
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          {/* Header & Step Progress */}
          <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 flex items-center justify-center">
                  <img
                    src={OFFICIAL_LOGO_SRC}
                    alt="SMART BILL BOOK"
                    className="w-full h-full object-contain drop-shadow-xs"
                    draggable={false}
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {t('shopSetupTitle')}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('shopSetupSubtitle')}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-semibold text-[#2563EB] dark:text-blue-400 whitespace-nowrap shrink-0">
                Step {step} / 3
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-4">
              {[
                { num: 1, label: 'Shop Profile' },
                { num: 2, label: 'Address & Contact' },
                { num: 3, label: 'GST & Billing' },
              ].map((s) => (
                <div key={s.num} className="space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      step >= s.num ? 'bg-[#2563EB]' : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                  <p
                    className={`text-xs font-medium ${
                      step >= s.num ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400'
                    }`}
                  >
                    {s.num}. {s.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleComplete} className="p-6 space-y-5">
            {step === 1 && (
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                    {form.logoDataUrl ? (
                      <img src={form.logoDataUrl} alt="Shop Logo" className="w-full h-full object-cover" />
                    ) : (
                      <Building2 className="w-7 h-7 text-slate-400" />
                    )}
                  </div>
                  <div>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Shop Logo (Optional)
                      <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                    </label>
                    <p className="text-xs text-slate-500 mt-1">Appears on all printed invoices and PDFs.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Shop / Business Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Shree Ganesh Enterprises"
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Owner Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Rajesh Sharma"
                      value={form.ownerName}
                      onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Business Category</label>
                    <select
                      value={form.businessCategory}
                      onChange={(e) => setForm({ ...form, businessCategory: e.target.value as BusinessCategory })}
                      className={inputClass}
                    >
                      {BUSINESS_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Business Type</label>
                    <select
                      value={form.businessType}
                      onChange={(e) => setForm({ ...form, businessType: e.target.value })}
                      className={inputClass}
                    >
                      {BUSINESS_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Mobile Number</label>
                    <input
                      type="tel"
                      placeholder="e.g., 9876543210"
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>WhatsApp Number</label>
                    <input
                      type="tel"
                      placeholder="Same as mobile if blank"
                      value={form.whatsapp}
                      onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Email Address</label>
                  <input
                    type="email"
                    placeholder="shop@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Shop Address</label>
                  <textarea
                    rows={2}
                    placeholder="Shop No., Market / Street, Landmark"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>City</label>
                    <input
                      type="text"
                      placeholder="e.g., Pune"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>State (Used for Intra/Inter-State GST)</label>
                    <select
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className={inputClass}
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>PIN Code</label>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="e.g., 411001"
                      value={form.pinCode}
                      onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Country</label>
                    <input
                      type="text"
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">GST Registered Business</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Enable CGST, SGST, IGST & HSN tax breakdowns on invoices
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg bg-slate-200 dark:bg-slate-900 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, gstRegistered: true })}
                        className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                          form.gstRegistered ? 'bg-[#2563EB] text-white' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, gstRegistered: false })}
                        className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                          !form.gstRegistered ? 'bg-[#0F2342] text-white' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        No
                      </button>
                    </div>
                  </div>

                  {form.gstRegistered && (
                    <div>
                      <label className={labelClass}>GSTIN Number (15 Characters)</label>
                      <input
                        type="text"
                        maxLength={15}
                        placeholder="e.g., 27AABCU9603R1ZM"
                        value={form.gstin}
                        onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                        className={`${inputClass} font-mono uppercase`}
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className={labelClass}>Invoice Prefix</label>
                    <input
                      type="text"
                      maxLength={16}
                      placeholder="INV-"
                      value={form.invoicePrefix}
                      onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Default Currency</label>
                    <select
                      value={form.currency}
                      onChange={(e) => setForm({ ...form, currency: e.target.value })}
                      className={inputClass}
                    >
                      <option value="₹">INR (₹)</option>
                      <option value="$">USD ($)</option>
                      <option value="AED ">AED</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Default Tax Pricing</label>
                    <select
                      value={form.defaultTaxType}
                      onChange={(e) => setForm({ ...form, defaultTaxType: e.target.value as TaxType })}
                      className={inputClass}
                    >
                      <option value="exclusive">GST Exclusive (+Tax)</option>
                      <option value="inclusive">GST Inclusive (MRP)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => s - 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              ) : (
                <span className="text-xs text-slate-500">All settings can be edited later.</span>
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white transition-colors disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  {saving ? 'Setting up...' : 'Launch SMART BILL BOOK'}
                </button>
              )}
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
