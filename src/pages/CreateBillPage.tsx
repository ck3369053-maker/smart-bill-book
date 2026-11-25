import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  MessageCircle,
  Plus,
  Printer,
  Save,
  ScanBarcode,
  Search,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  CustomerType,
  Invoice,
  InvoiceItem,
  InvoiceTemplate,
  InvoiceType,
  PaymentMethod,
  Product,
  ProductUnit,
  TaxType,
} from '../types/models';
import {
  CUSTOMER_TYPES,
  GST_RATES,
  INDIAN_STATES,
  INVOICE_TEMPLATES,
  INVOICE_TYPES,
  PAYMENT_METHODS,
  PRODUCT_UNITS,
} from '../utils/constants';
import {
  calculateInvoiceItem,
  calculateInvoiceSummary,
  formatINR,
  generateId,
  getCurrentTimeHHMM,
  getTodayISO,
} from '../utils/billingMath';
import { downloadInvoicePdf } from '../services/pdfService';
import { shareInvoicePdf, shareInvoiceViaWhatsApp } from '../services/whatsappService';
import { BarcodeScannerModal } from '../components/common/BarcodeTools';
import { InvoicePreviewModal } from '../components/invoice/InvoicePreviewModal';
import { Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

interface DraftLine {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  purchasePrice: number;
  price: number;
  discountPercent: number;
  gstRate: number;
  availableStock?: number;
}

export function CreateBillPage() {
  const {
    shop,
    products,
    customers,
    invoices,
    editingInvoiceId,
    setEditingInvoiceId,
    duplicatingInvoiceId,
    setDuplicatingInvoiceId,
    saveInvoice,
    saveProduct,
    saveCustomer,
    notify,
    setActiveTab,
  } = useApp();

  const cur = shop?.currency || '₹';
  const defaultInvNumber = `${shop?.invoicePrefix || 'INV-'}${String(shop?.nextInvoiceNumber || 1).padStart(4, '0')}`;

  const [invoiceNumber, setInvoiceNumber] = useState(defaultInvNumber);
  const [invoiceDate, setInvoiceDate] = useState(getTodayISO());
  const [invoiceTime, setInvoiceTime] = useState(getCurrentTimeHHMM());
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(shop?.defaultInvoiceType || 'GST Tax Invoice');
  const [template, setTemplate] = useState<InvoiceTemplate>(shop?.defaultTemplate || 'modern');

  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState(shop?.state || 'Maharashtra');

  const [gstEnabled, setGstEnabled] = useState(Boolean(shop?.gstRegistered));
  const [taxMode, setTaxMode] = useState<TaxType>(shop?.defaultTaxType || 'exclusive');
  const [isInterStateOverride, setIsInterStateOverride] = useState<'auto' | 'intra' | 'inter'>('auto');

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [productQuery, setProductQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [invoiceDiscountType, setInvoiceDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState(0);
  const [extraCharges, setExtraCharges] = useState(0);
  const [extraChargesLabel, setExtraChargesLabel] = useState('Delivery / Packaging');
  const [applyRoundOff, setApplyRoundOff] = useState(true);
  const [paidAmount, setPaidAmount] = useState<number | ''>('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // Quick add modals (Purchase Price stays strictly in Inventory/Products, never shown on Create Bill)
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [quickProd, setQuickProd] = useState({
    name: '',
    sellingPrice: 0,
    gstRate: shop?.defaultGstRate ?? 18,
    hsnCode: '',
    unit: 'PCS' as ProductUnit,
    openingStock: 10,
    barcode: '',
  });

  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCust, setQuickCust] = useState({
    name: '',
    mobile: '',
    address: '',
    state: shop?.state || 'Maharashtra',
    gstin: '',
    customerType: 'Retail Customer' as CustomerType,
  });

  // Load editing or duplicating invoice
  useEffect(() => {
    const sourceId = editingInvoiceId || duplicatingInvoiceId;
    if (!sourceId) return;
    const inv = invoices.find((i) => i.id === sourceId);
    if (!inv) return;

    setInvoiceNumber(editingInvoiceId ? inv.invoiceNumber : defaultInvNumber);
    setInvoiceDate(editingInvoiceId ? inv.invoiceDate : getTodayISO());
    setInvoiceTime(editingInvoiceId ? inv.invoiceTime : getCurrentTimeHHMM());
    setInvoiceType(inv.invoiceType);
    setTemplate(inv.template || shop?.defaultTemplate || 'modern');
    setCustomerId(inv.customerId);
    setCustomerName(inv.customerName);
    setCustomerMobile(inv.customerMobile);
    setCustomerAddress(inv.customerAddress);
    setCustomerGstin(inv.customerGstin);
    setPlaceOfSupply(inv.placeOfSupply || shop?.state || '');
    setGstEnabled(inv.gstEnabled);
    setTaxMode(inv.taxMode);
    setIsInterStateOverride(inv.isInterState ? 'inter' : 'intra');
    setLines(
      inv.items.map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        return {
          id: generateId('ln'),
          productId: it.productId,
          productName: it.productName,
          hsnCode: it.hsnCode,
          unit: it.unit,
          quantity: it.quantity,
          purchasePrice: it.purchasePrice,
          price: it.price,
          discountPercent: it.discountPercent,
          gstRate: it.gstRate,
          availableStock: prod?.currentStock,
        };
      })
    );
    setInvoiceDiscountType(inv.invoiceDiscountType);
    setInvoiceDiscountValue(inv.invoiceDiscountValue);
    setExtraCharges(inv.extraCharges);
    setExtraChargesLabel(inv.extraChargesLabel || 'Extra Charges');
    setPaidAmount(editingInvoiceId ? inv.paidAmount : '');
    setPaidTouched(Boolean(editingInvoiceId));
    setPaymentMethod(inv.paymentMethod);
    setNotes(inv.notes);
  }, [editingInvoiceId, duplicatingInvoiceId, invoices, products, defaultInvNumber, shop]);

  // Sync GST enable toggle when changing invoice type
  const handleInvoiceTypeChange = (nextType: InvoiceType) => {
    setInvoiceType(nextType);
    if (nextType === 'Non-GST Bill') {
      setGstEnabled(false);
    } else if (nextType === 'GST Tax Invoice') {
      setGstEnabled(true);
    }
  };

  // Auto-detect Inter-State vs Intra-State
  const isInterState = useMemo(() => {
    if (isInterStateOverride === 'inter') return true;
    if (isInterStateOverride === 'intra') return false;
    if (!shop?.state || !placeOfSupply) return false;
    return shop.state.trim().toLowerCase() !== placeOfSupply.trim().toLowerCase();
  }, [isInterStateOverride, shop?.state, placeOfSupply]);

  // Computed line items with exact GST
  const computedItems: InvoiceItem[] = useMemo(() => {
    return lines.map((ln) =>
      calculateInvoiceItem({
        id: ln.id,
        productId: ln.productId,
        productName: ln.productName,
        hsnCode: ln.hsnCode,
        unit: ln.unit,
        quantity: ln.quantity,
        purchasePrice: ln.purchasePrice,
        price: ln.price,
        discountPercent: ln.discountPercent,
        gstRate: ln.gstRate,
        gstEnabled,
        taxMode,
        isInterState,
      })
    );
  }, [lines, gstEnabled, taxMode, isInterState]);

  // Summary calculation
  const prelimSummary = useMemo(
    () =>
      calculateInvoiceSummary({
        items: computedItems,
        invoiceDiscountType,
        invoiceDiscountValue,
        extraCharges,
        paidAmount: 0,
        applyRoundOff,
      }),
    [computedItems, invoiceDiscountType, invoiceDiscountValue, extraCharges, applyRoundOff]
  );

  // Default paid amount = grandTotal unless user manually edited it or selected Credit/Udhar
  const effectivePaid = useMemo(() => {
    if (paymentMethod === 'Credit / Udhar' && !paidTouched) return 0;
    if (paidTouched) return Number(paidAmount) || 0;
    return prelimSummary.grandTotal;
  }, [paymentMethod, paidTouched, paidAmount, prelimSummary.grandTotal]);

  const summary = useMemo(
    () =>
      calculateInvoiceSummary({
        items: computedItems,
        invoiceDiscountType,
        invoiceDiscountValue,
        extraCharges,
        paidAmount: effectivePaid,
        applyRoundOff,
      }),
    [computedItems, invoiceDiscountType, invoiceDiscountValue, extraCharges, effectivePaid, applyRoundOff]
  );

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const activeProds = products.filter((p) => p.status === 'active');
    if (!q) return activeProds.slice(0, 8);
    return activeProds
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [products, productQuery]);

  const addProductToBill = (prod: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      const selectedCust = customers.find((c) => c.id === customerId);
      const useWholesale = selectedCust?.customerType === 'Wholesale Customer' && prod.wholesalePrice > 0;
      return [
        ...prev,
        {
          id: generateId('ln'),
          productId: prod.id,
          productName: prod.name,
          hsnCode: prod.hsnCode,
          unit: prod.unit,
          quantity: 1,
          purchasePrice: prod.purchasePrice,
          price: useWholesale ? prod.wholesalePrice : prod.sellingPrice,
          discountPercent: 0,
          gstRate: prod.gstRate,
          availableStock: prod.currentStock,
        },
      ];
    });
    setProductQuery('');
  };

  const handleBarcodeDetected = (code: string) => {
    const match = products.find(
      (p) =>
        p.barcode.trim().toLowerCase() === code.trim().toLowerCase() ||
        p.sku.trim().toLowerCase() === code.trim().toLowerCase() ||
        p.productCode.trim().toLowerCase() === code.trim().toLowerCase()
    );
    if (match) {
      addProductToBill(match);
      notify('success', `Added "${match.name}" via barcode.`);
    } else {
      setProductQuery(code);
      notify('warning', `No product found for barcode "${code}".`);
    }
  };

  const handleSelectCustomer = (id: string) => {
    setCustomerId(id);
    const cust = customers.find((c) => c.id === id);
    if (cust) {
      setCustomerName(cust.name);
      setCustomerMobile(cust.mobile);
      setCustomerAddress([cust.address, cust.city, cust.state, cust.pinCode].filter(Boolean).join(', '));
      setCustomerGstin(cust.gstin);
      if (cust.state) setPlaceOfSupply(cust.state);
    } else {
      setCustomerName('');
      setCustomerMobile('');
      setCustomerAddress('');
      setCustomerGstin('');
    }
  };

  const buildDraftInvoicePayload = (): Omit<Invoice, 'id' | 'ownerId' | 'shopId' | 'createdAt' | 'updatedAt'> => ({
    invoiceNumber: invoiceNumber.trim() || defaultInvNumber,
    invoiceDate,
    invoiceTime,
    invoiceType,
    customerId,
    customerName: customerName.trim() || 'Walk-in Customer',
    customerMobile: customerMobile.trim(),
    customerAddress: customerAddress.trim(),
    customerGstin: customerGstin.trim().toUpperCase(),
    placeOfSupply,
    gstEnabled,
    taxMode,
    isInterState,
    items: computedItems,
    subtotal: summary.subtotal,
    itemDiscountTotal: summary.itemDiscountTotal,
    invoiceDiscountType,
    invoiceDiscountValue,
    invoiceDiscountAmount: summary.invoiceDiscountAmount,
    taxableTotal: summary.taxableTotal,
    cgstTotal: summary.cgstTotal,
    sgstTotal: summary.sgstTotal,
    igstTotal: summary.igstTotal,
    totalGst: summary.totalGst,
    extraCharges: summary.extraCharges,
    extraChargesLabel,
    roundOff: summary.roundOff,
    grandTotal: summary.grandTotal,
    paidAmount: summary.paidAmount,
    dueAmount: summary.dueAmount,
    paymentMethod,
    paymentStatus: summary.paymentStatus,
    status: 'active',
    notes: notes.trim(),
    template,
  });

  const resetFormForNextBill = (nextNum: number) => {
    setEditingInvoiceId(null);
    setDuplicatingInvoiceId(null);
    setInvoiceNumber(`${shop?.invoicePrefix || 'INV-'}${String(nextNum).padStart(4, '0')}`);
    setInvoiceDate(getTodayISO());
    setInvoiceTime(getCurrentTimeHHMM());
    setLines([]);
    setCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setCustomerAddress('');
    setCustomerGstin('');
    setInvoiceDiscountValue(0);
    setExtraCharges(0);
    setPaidAmount('');
    setPaidTouched(false);
    setNotes('');
  };

  const handleSave = async (afterAction: 'save' | 'print' | 'pdf' | 'share' | 'whatsapp' | 'preview') => {
    if (!shop) return;
    if (computedItems.length === 0) {
      notify('error', 'Please add at least one product to the invoice.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveInvoice(buildDraftInvoicePayload(), editingInvoiceId || undefined);
      notify('success', `${editingInvoiceId ? 'Updated' : 'Saved'} ${saved.invoiceNumber} (${formatINR(saved.grandTotal, cur)})`);

      if (afterAction === 'pdf') {
        downloadInvoicePdf(saved, shop);
      } else if (afterAction === 'share') {
        const res = await shareInvoicePdf(saved, shop);
        notify(res.shared ? 'success' : 'info', res.message);
      } else if (afterAction === 'whatsapp') {
        const res = await shareInvoiceViaWhatsApp(saved, shop);
        notify(res.shared ? 'success' : 'info', res.message);
      } else if (afterAction === 'preview' || afterAction === 'print') {
        setPreviewInvoice(saved);
        if (afterAction === 'print') {
          setTimeout(() => window.print(), 300);
        }
      }

      if (!editingInvoiceId) {
        resetFormForNextBill((shop.nextInvoiceNumber || 1) + 1);
      } else {
        setEditingInvoiceId(null);
        setActiveTab('bill-history');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickProd.name.trim()) return;
    try {
      const created = await saveProduct({
        name: quickProd.name.trim(),
        imageDataUrl: '',
        productCode: '',
        sku: '',
        barcode: quickProd.barcode.trim(),
        category: 'General',
        brand: '',
        description: '',
        purchasePrice: 0,
        sellingPrice: Number(quickProd.sellingPrice) || 0,
        wholesalePrice: 0,
        unit: quickProd.unit,
        gstRate: Number(quickProd.gstRate) || 0,
        hsnCode: quickProd.hsnCode.trim(),
        openingStock: Number(quickProd.openingStock) || 0,
        currentStock: Number(quickProd.openingStock) || 0,
        minStock: 5,
        supplierName: '',
        expiryDate: '',
        status: 'active',
      });
      addProductToBill(created);
      setQuickProdOpen(false);
      setQuickProd({
        name: '',
        sellingPrice: 0,
        gstRate: shop?.defaultGstRate ?? 18,
        hsnCode: '',
        unit: 'PCS',
        openingStock: 10,
        barcode: '',
      });
      notify('success', `Product "${created.name}" created and added to bill.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add product.');
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCust.name.trim()) return;
    try {
      const created = await saveCustomer({
        name: quickCust.name.trim(),
        mobile: quickCust.mobile.trim(),
        alternateMobile: '',
        email: '',
        address: quickCust.address.trim(),
        city: '',
        state: quickCust.state,
        pinCode: '',
        gstin: quickCust.gstin.trim().toUpperCase(),
        openingBalance: 0,
        currentBalance: 0,
        customerType: quickCust.customerType,
      });
      setCustomerId(created.id);
      setCustomerName(created.name);
      setCustomerMobile(created.mobile);
      setCustomerAddress(created.address);
      setCustomerGstin(created.gstin);
      if (created.state) setPlaceOfSupply(created.state);
      setQuickCustOpen(false);
      setQuickCust({
        name: '',
        mobile: '',
        address: '',
        state: shop?.state || 'Maharashtra',
        gstin: '',
        customerType: 'Retail Customer',
      });
      notify('success', `Customer "${created.name}" created and selected.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add customer.');
    }
  };

  const handleLivePreviewDraft = () => {
    if (!shop || computedItems.length === 0) {
      notify('warning', 'Add at least one item to preview.');
      return;
    }
    const now = new Date().toISOString();
    setPreviewInvoice({
      ...buildDraftInvoicePayload(),
      id: 'preview_draft',
      ownerId: shop.ownerId,
      shopId: shop.id,
      createdAt: now,
      updatedAt: now,
    });
  };

  return (
    <div className="space-y-5">
      {editingInvoiceId && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
          <span>
            Editing Invoice <strong className="font-mono">{invoiceNumber}</strong> — saving will safely reverse prior stock & balance effects before applying changes.
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingInvoiceId(null);
              resetFormForNextBill(shop?.nextInvoiceNumber || 1);
            }}
            className="underline font-semibold shrink-0"
          >
            Cancel Edit
          </button>
        </div>
      )}

      {/* Top Invoice & Customer Details Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Customer & Supply Details
            </h2>
            <button
              type="button"
              onClick={() => setQuickCustOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline"
            >
              <UserPlus className="w-3.5 h-3.5" />
              New Customer
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Select Saved Customer</label>
              <select
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className={inputClass}
              >
                <option value="">Walk-in / Cash Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.mobile ? `(${c.mobile})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Customer Name</label>
              <input
                type="text"
                placeholder="Walk-in Customer"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Mobile / WhatsApp</label>
              <input
                type="tel"
                placeholder="10-digit mobile"
                value={customerMobile}
                onChange={(e) => setCustomerMobile(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Customer GSTIN (Optional)</label>
              <input
                type="text"
                maxLength={15}
                placeholder="15-char GSTIN"
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelClass}>Place of Supply (State)</label>
              <select
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value)}
                className={inputClass}
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Customer Address</label>
              <input
                type="text"
                placeholder="Billing address"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Invoice Metadata & GST Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Invoice & Tax Settings
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Invoice Type</label>
              <select
                value={invoiceType}
                onChange={(e) => handleInvoiceTypeChange(e.target.value as InvoiceType)}
                className={inputClass}
              >
                {INVOICE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Invoice Number</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Time</label>
              <input
                type="time"
                value={invoiceTime}
                onChange={(e) => setInvoiceTime(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              Enable GST Tax
            </label>

            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as InvoiceTemplate)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {INVOICE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>

            {gstEnabled && (
              <>
                <select
                  value={taxMode}
                  onChange={(e) => setTaxMode(e.target.value as TaxType)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="exclusive">GST Exclusive</option>
                  <option value="inclusive">GST Inclusive</option>
                </select>
                <select
                  value={isInterStateOverride}
                  onChange={(e) => setIsInterStateOverride(e.target.value as 'auto' | 'intra' | 'inter')}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="auto">
                    Auto ({isInterState ? 'IGST Inter-State' : 'CGST+SGST Intra'})
                  </option>
                  <option value="intra">Force Intra-State (CGST+SGST)</option>
                  <option value="inter">Force Inter-State (IGST)</option>
                </select>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Product Search & Line Items Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredProducts.length > 0) {
                  e.preventDefault();
                  addProductToBill(filteredProducts[0]);
                }
              }}
              placeholder="Search product by Name, Code, SKU, or Barcode..."
              className={`${inputClass} pl-9`}
            />
            {productQuery.trim() && (
              <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500 flex items-center justify-between">
                    <span>No matching product found.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickProd((prev) => ({ ...prev, name: productQuery.trim() }));
                        setQuickProdOpen(true);
                      }}
                      className="text-[#2563EB] font-semibold"
                    >
                      + Create "{productQuery}"
                    </button>
                  </div>
                ) : (
                  filteredProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToBill(p)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{p.name}</p>
                        <p className="text-xs text-slate-500">
                          Stock: {p.currentStock} {p.unit} · GST {p.gstRate}% {p.hsnCode ? `· HSN ${p.hsnCode}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400 shrink-0 tabular-nums">
                        {formatINR(p.sellingPrice, cur)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan Barcode
            </button>
            <button
              type="button"
              onClick={() => setQuickProdOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Quick Add Product
            </button>
          </div>
        </div>

        {/* Quick pick buttons for first 6 active products when search empty */}
        {products.length > 0 && lines.length === 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Quick add:</span>
            {products.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProductToBill(p)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#2563EB] text-slate-700 dark:text-slate-200 transition-colors"
              >
                + {p.name} ({formatINR(p.sellingPrice, cur)})
              </button>
            ))}
          </div>
        )}

        {/* Line Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left font-medium">Product</th>
                <th className="py-2 text-left font-medium w-24">HSN</th>
                <th className="py-2 text-right font-medium w-24">Qty</th>
                <th className="py-2 text-right font-medium w-32">Selling Price ({cur})</th>
                <th className="py-2 text-right font-medium w-20">Disc %</th>
                {gstEnabled && <th className="py-2 text-right font-medium w-24">GST %</th>}
                <th className="py-2 text-right font-medium w-28">Taxable</th>
                {gstEnabled && <th className="py-2 text-right font-medium w-24">Tax Amt</th>}
                <th className="py-2 text-right font-medium w-28">Amount</th>
                <th className="py-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={gstEnabled ? 10 : 8} className="py-10 text-center text-xs text-slate-500">
                    Search or scan products above to add line items to this bill.
                  </td>
                </tr>
              ) : (
                lines.map((ln, idx) => {
                  const calc = computedItems[idx];
                  const prodStock = products.find((p) => p.id === ln.productId)?.currentStock;
                  const lowStockWarn = prodStock !== undefined && ln.quantity > prodStock;

                  const updateLine = (patch: Partial<DraftLine>) => {
                    setLines((prev) => prev.map((item) => (item.id === ln.id ? { ...item, ...patch } : item)));
                  };

                  return (
                    <tr key={ln.id}>
                      <td className="py-2.5 pr-2">
                        <input
                          type="text"
                          value={ln.productName}
                          onChange={(e) => updateLine({ productName: e.target.value })}
                          className="w-full px-2 py-1 text-xs sm:text-sm font-medium rounded border border-transparent hover:border-slate-300 focus:border-blue-500 bg-transparent text-slate-900 dark:text-white"
                        />
                        {prodStock !== undefined && (
                          <div
                            className={`text-[11px] px-2 ${
                              lowStockWarn ? 'text-red-600 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            Avail: {prodStock} {ln.unit}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2">
                        <input
                          type="text"
                          value={ln.hsnCode}
                          onChange={(e) => updateLine({ hsnCode: e.target.value })}
                          placeholder="HSN"
                          className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2.5 pr-2">
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={ln.quantity}
                          onChange={(e) => updateLine({ quantity: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full px-2 py-1 text-right font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2.5 pr-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={ln.price}
                          onChange={(e) => updateLine({ price: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full px-2 py-1 text-right font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2.5 pr-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={ln.discountPercent}
                          onChange={(e) => updateLine({ discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                          className="w-full px-2 py-1 text-right font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      {gstEnabled && (
                        <td className="py-2.5 pr-2">
                          <select
                            value={GST_RATES.includes(ln.gstRate) ? ln.gstRate : 'custom'}
                            onChange={(e) => {
                              if (e.target.value !== 'custom') {
                                updateLine({ gstRate: Number(e.target.value) });
                              }
                            }}
                            className="w-full px-1.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            {GST_RATES.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                            {!GST_RATES.includes(ln.gstRate) && (
                              <option value="custom">{ln.gstRate}%</option>
                            )}
                          </select>
                        </td>
                      )}
                      <td className="py-2.5 pr-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {formatINR(calc.taxableAmount, cur)}
                      </td>
                      {gstEnabled && (
                        <td className="py-2.5 pr-2 text-right font-mono text-slate-600 dark:text-slate-400">
                          {formatINR(calc.cgst + calc.sgst + calc.igst, cur)}
                        </td>
                      )}
                      <td className="py-2.5 pr-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {formatINR(calc.total, cur)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((item) => item.id !== ln.id))}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors"
                          aria-label="Remove line item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Summary & Payment Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Discount, Charges & Notes
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Invoice Discount</label>
              <div className="flex gap-1.5">
                <select
                  value={invoiceDiscountType}
                  onChange={(e) => setInvoiceDiscountType(e.target.value as 'fixed' | 'percent')}
                  className="w-24 px-2 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="fixed">Fixed ({cur})</option>
                  <option value="percent">Percent (%)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={invoiceDiscountValue}
                  onChange={(e) => setInvoiceDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Extra Charges ({cur})</label>
              <input
                type="number"
                min={0}
                step="any"
                value={extraCharges}
                onChange={(e) => setExtraCharges(Math.max(0, Number(e.target.value) || 0))}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Extra Charges Label</label>
              <input
                type="text"
                value={extraChargesLabel}
                onChange={(e) => setExtraChargesLabel(e.target.value)}
                placeholder="Delivery / Packing"
                className={inputClass}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyRoundOff}
                  onChange={(e) => setApplyRoundOff(e.target.checked)}
                  className="rounded border-slate-300 text-[#2563EB]"
                />
                Auto Round Off Grand Total
              </label>
            </div>
          </div>

          <div>
            <label className={labelClass}>Invoice Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Warranty info, delivery remarks, vehicle number..."
              className={inputClass}
            />
          </div>
        </div>

        {/* Totals & Action Buttons */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal</span>
              <span className="font-mono">{formatINR(summary.subtotal, cur)}</span>
            </div>
            {summary.itemDiscountTotal + summary.invoiceDiscountAmount > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Total Discount</span>
                <span className="font-mono">
                  - {formatINR(summary.itemDiscountTotal + summary.invoiceDiscountAmount, cur)}
                </span>
              </div>
            )}
            {gstEnabled && (
              <>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Taxable Amount</span>
                  <span className="font-mono">{formatINR(summary.taxableTotal, cur)}</span>
                </div>
                {isInterState ? (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>IGST</span>
                    <span className="font-mono">{formatINR(summary.igstTotal, cur)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>CGST</span>
                      <span className="font-mono">{formatINR(summary.cgstTotal, cur)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>SGST</span>
                      <span className="font-mono">{formatINR(summary.sgstTotal, cur)}</span>
                    </div>
                  </>
                )}
              </>
            )}
            {summary.extraCharges > 0 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>{extraChargesLabel || 'Extra Charges'}</span>
                <span className="font-mono">{formatINR(summary.extraCharges, cur)}</span>
              </div>
            )}
            {summary.roundOff !== 0 && (
              <div className="flex justify-between text-xs text-slate-500">
                <span>Round Off</span>
                <span className="font-mono">
                  {summary.roundOff > 0 ? `+${summary.roundOff.toFixed(2)}` : summary.roundOff.toFixed(2)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2.5 border-t border-slate-200 dark:border-slate-800 text-lg font-bold text-slate-900 dark:text-white">
              <span>Grand Total</span>
              <span className="font-mono text-[#2563EB] dark:text-blue-400">
                {formatINR(summary.grandTotal, cur)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className={labelClass}>Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => {
                  const next = e.target.value as PaymentMethod;
                  setPaymentMethod(next);
                  if (next === 'Credit / Udhar') {
                    setPaidTouched(true);
                    setPaidAmount(0);
                  }
                }}
                className={inputClass}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Paid Amount ({cur})
                </label>
                <div className="flex gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPaidTouched(true);
                      setPaidAmount(summary.grandTotal);
                    }}
                    className="text-[#2563EB] hover:underline font-medium"
                  >
                    Full
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaidTouched(true);
                      setPaidAmount(0);
                    }}
                    className="text-amber-600 hover:underline font-medium"
                  >
                    Udhar
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={0}
                step="any"
                value={paidTouched ? paidAmount : summary.paidAmount}
                onChange={(e) => {
                  setPaidTouched(true);
                  setPaidAmount(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)));
                }}
                className={`${inputClass} font-mono font-semibold`}
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-sm tabular-nums">
            <span className="font-medium text-slate-600 dark:text-slate-300">Remaining Due Amount</span>
            <span
              className={`font-mono font-bold ${
                summary.dueAmount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatINR(summary.dueAmount, cur)}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('save')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              Save Bill
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('pdf')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Save & PDF
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('share')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              Share Invoice
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('whatsapp')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp PDF
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('print')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Save & Print
            </button>
            <button
              type="button"
              onClick={handleLivePreviewDraft}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              Preview
            </button>
          </div>
        </div>
      </div>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* Quick Add Product Modal */}
      <Modal open={quickProdOpen} onClose={() => setQuickProdOpen(false)} title="Quick Add Product" size="md">
        <form onSubmit={handleQuickAddProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Product Name *</label>
              <input
                type="text"
                required
                value={quickProd.name}
                onChange={(e) => setQuickProd({ ...quickProd, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Selling Price ({cur}) *</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={quickProd.sellingPrice}
                onChange={(e) => setQuickProd({ ...quickProd, sellingPrice: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Unit</label>
              <select
                value={quickProd.unit}
                onChange={(e) => setQuickProd({ ...quickProd, unit: e.target.value as ProductUnit })}
                className={inputClass}
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>GST Rate (%)</label>
              <select
                value={quickProd.gstRate}
                onChange={(e) => setQuickProd({ ...quickProd, gstRate: Number(e.target.value) })}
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
              <label className={labelClass}>HSN Code</label>
              <input
                type="text"
                value={quickProd.hsnCode}
                onChange={(e) => setQuickProd({ ...quickProd, hsnCode: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Opening Stock</label>
              <input
                type="number"
                min={0}
                value={quickProd.openingStock}
                onChange={(e) => setQuickProd({ ...quickProd, openingStock: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickProdOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              Create & Add to Bill
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal open={quickCustOpen} onClose={() => setQuickCustOpen(false)} title="Quick Add Customer" size="md">
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Customer Name *</label>
              <input
                type="text"
                required
                value={quickCust.name}
                onChange={(e) => setQuickCust({ ...quickCust, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Mobile Number</label>
              <input
                type="tel"
                value={quickCust.mobile}
                onChange={(e) => setQuickCust({ ...quickCust, mobile: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>State</label>
              <select
                value={quickCust.state}
                onChange={(e) => setQuickCust({ ...quickCust, state: e.target.value })}
                className={inputClass}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Customer Type</label>
              <select
                value={quickCust.customerType}
                onChange={(e) => setQuickCust({ ...quickCust, customerType: e.target.value as CustomerType })}
                className={inputClass}
              >
                {CUSTOMER_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>GSTIN (Optional)</label>
              <input
                type="text"
                maxLength={15}
                value={quickCust.gstin}
                onChange={(e) => setQuickCust({ ...quickCust, gstin: e.target.value.toUpperCase() })}
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelClass}>Address</label>
              <input
                type="text"
                value={quickCust.address}
                onChange={(e) => setQuickCust({ ...quickCust, address: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {shop && (
        <InvoicePreviewModal
          open={!!previewInvoice}
          onClose={() => setPreviewInvoice(null)}
          invoice={previewInvoice}
          shop={shop}
          onNotify={notify}
        />
      )}
    </div>
  );
}
