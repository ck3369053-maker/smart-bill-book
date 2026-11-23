import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PaymentMethod, Purchase, PurchaseItem, ReturnItem } from '../types/models';
import { GST_RATES, PAYMENT_METHODS } from '../utils/constants';
import {
  calculatePurchaseItem,
  formatDateIN,
  formatINR,
  generateId,
  getTodayISO,
  round2,
} from '../utils/billingMath';
import { downloadPurchasePdf } from '../services/pdfService';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

interface DraftPurchaseLine {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  discountAmount: number;
  gstRate: number;
}

export function PurchasesPage() {
  const {
    shop,
    purchases,
    suppliers,
    products,
    returns,
    savePurchase,
    deletePurchase,
    processPurchaseReturn,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [purchaseNumber, setPurchaseNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayISO());
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [isInterState, setIsInterState] = useState(false);
  const [lines, setLines] = useState<DraftPurchaseLine[]>([]);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Purchase | null>(null);
  const [returnTarget, setReturnTarget] = useState<Purchase | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [returnDate, setReturnDate] = useState(getTodayISO());

  const computedItems: PurchaseItem[] = useMemo(
    () =>
      lines.map((ln) =>
        calculatePurchaseItem({
          id: ln.id,
          productId: ln.productId,
          productName: ln.productName,
          hsnCode: ln.hsnCode,
          unit: ln.unit,
          quantity: ln.quantity,
          rate: ln.rate,
          discountAmount: ln.discountAmount,
          gstRate: ln.gstRate,
          isInterState,
        })
      ),
    [lines, isInterState]
  );

  const totals = useMemo(() => {
    const subtotal = round2(computedItems.reduce((s, i) => s + round2(i.quantity * i.rate), 0));
    const discountTotal = round2(computedItems.reduce((s, i) => s + i.discountAmount, 0));
    const taxableTotal = round2(computedItems.reduce((s, i) => s + i.taxableAmount, 0));
    const cgstTotal = round2(computedItems.reduce((s, i) => s + i.cgst, 0));
    const sgstTotal = round2(computedItems.reduce((s, i) => s + i.sgst, 0));
    const igstTotal = round2(computedItems.reduce((s, i) => s + i.igst, 0));
    const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
    const totalAmount = round2(taxableTotal + totalTax);
    const paid = Math.max(0, round2(Number(paidAmount) || 0));
    const dueAmount = round2(Math.max(0, totalAmount - paid));
    return {
      subtotal,
      discountTotal,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      totalTax,
      totalAmount,
      paidAmount: paid,
      dueAmount,
    };
  }, [computedItems, paidAmount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter(
      (p) =>
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
    );
  }, [purchases, search]);

  const openNewPurchase = () => {
    setEditingId(null);
    setPurchaseNumber(`PUR-${String(purchases.length + 1).padStart(4, '0')}`);
    setPurchaseDate(getTodayISO());
    setSupplierId('');
    setSupplierName('');
    setSupplierGstin('');
    setIsInterState(false);
    setLines([]);
    setPaidAmount(0);
    setPaymentMode('Cash');
    setNotes('');
    setModalOpen(true);
  };

  const openEditPurchase = (p: Purchase) => {
    setEditingId(p.id);
    setPurchaseNumber(p.purchaseNumber);
    setPurchaseDate(p.purchaseDate);
    setSupplierId(p.supplierId);
    setSupplierName(p.supplierName);
    setSupplierGstin(p.supplierGstin);
    setIsInterState(p.isInterState);
    setLines(
      p.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.productName,
        hsnCode: i.hsnCode,
        unit: i.unit,
        quantity: i.quantity,
        rate: i.rate,
        discountAmount: i.discountAmount,
        gstRate: i.gstRate,
      }))
    );
    setPaidAmount(p.paidAmount);
    setPaymentMode(p.paymentMode);
    setNotes(p.notes);
    setModalOpen(true);
  };

  const addProductLine = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;
    setLines((prev) => [
      ...prev,
      {
        id: generateId('pl'),
        productId: prod.id,
        productName: prod.name,
        hsnCode: prod.hsnCode,
        unit: prod.unit,
        quantity: 1,
        rate: prod.purchasePrice,
        discountAmount: 0,
        gstRate: prod.gstRate,
      },
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim()) {
      notify('error', 'Please select or enter a supplier name.');
      return;
    }
    if (computedItems.length === 0) {
      notify('error', 'Add at least one product to the purchase entry.');
      return;
    }
    try {
      await savePurchase(
        {
          purchaseNumber: purchaseNumber.trim() || `PUR-${Date.now().toString().slice(-4)}`,
          purchaseDate,
          supplierId,
          supplierName: supplierName.trim(),
          supplierGstin: supplierGstin.trim().toUpperCase(),
          isInterState,
          items: computedItems,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          totalTax: totals.totalTax,
          totalAmount: totals.totalAmount,
          paidAmount: totals.paidAmount,
          dueAmount: totals.dueAmount,
          paymentMode,
          status: 'active',
          notes: notes.trim(),
        },
        editingId || undefined
      );
      notify('success', `Purchase ${purchaseNumber} saved and inventory stock updated.`);
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save purchase.');
    }
  };

  const getEligibleReturnQty = (pur: Purchase, productId: string, productName: string, origQty: number) => {
    const returned = returns
      .filter((r) => r.returnType === 'purchase_return' && r.originalId === pur.id)
      .reduce(
        (sum, r) =>
          sum +
          r.items
            .filter((ri) => ri.productId === productId && ri.productName === productName)
            .reduce((s, ri) => s + ri.quantity, 0),
        0
      );
    return round2(Math.max(0, origQty - returned));
  };

  const handleConfirmPurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const retItems: ReturnItem[] = [];
    for (const item of returnTarget.items) {
      const qty = Number(returnQtys[item.id] || 0);
      if (qty > 0) {
        const ratio = item.quantity > 0 ? qty / item.quantity : 0;
        retItems.push({
          productId: item.productId,
          productName: item.productName,
          hsnCode: item.hsnCode,
          unit: item.unit,
          quantity: qty,
          rate: item.rate,
          gstRate: item.gstRate,
          taxableAmount: round2(item.taxableAmount * ratio),
          cgst: round2(item.cgst * ratio),
          sgst: round2(item.sgst * ratio),
          igst: round2(item.igst * ratio),
          total: round2(item.total * ratio),
        });
      }
    }
    try {
      const note = await processPurchaseReturn({
        purchaseId: returnTarget.id,
        items: retItems,
        reason: returnReason,
        date: returnDate,
      });
      notify('success', `Debit Note ${note.noteNumber} generated (${formatINR(note.totalAmount, cur)}). Stock reduced.`);
      setReturnTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not process purchase return.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search purchase bill # or supplier..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <button
          type="button"
          onClick={openNewPurchase}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add Purchase
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="w-6 h-6" />}
          title="No purchases recorded yet"
          description="Record supplier stock purchases to automatically increase product stock and track input GST."
          actionLabel="Record First Purchase"
          onAction={openNewPurchase}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left font-medium">Purchase #</th>
                  <th className="py-3 px-4 text-left font-medium">Supplier</th>
                  <th className="py-3 px-4 text-left font-medium">Date</th>
                  <th className="py-3 px-4 text-right font-medium">Tax</th>
                  <th className="py-3 px-4 text-right font-medium">Total</th>
                  <th className="py-3 px-4 text-right font-medium">Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Due</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs font-bold text-[#2563EB] dark:text-blue-400">
                      {p.purchaseNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{p.supplierName}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{formatDateIN(p.purchaseDate)}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs">{formatINR(p.totalTax, cur)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">{formatINR(p.totalAmount, cur)}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {formatINR(p.paidAmount, cur)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-600 dark:text-red-400">
                      {formatINR(p.dueAmount, cur)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {shop && (
                          <button
                            type="button"
                            onClick={() => downloadPurchasePdf(p, shop)}
                            title="Download Purchase PDF"
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        {p.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditPurchase(p)}
                              title="Edit Purchase"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnTarget(p);
                                setReturnQtys({});
                                setReturnReason('');
                                setReturnDate(getTodayISO());
                              }}
                              title="Purchase Return (Debit Note)"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          title="Delete Purchase"
                          className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Purchase Returns History */}
      {returns.filter((r) => r.returnType === 'purchase_return').length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-bold mb-3">Purchase Returns & Debit Notes</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Debit Note</th>
                  <th className="py-2 text-left">Original Purchase</th>
                  <th className="py-2 text-left">Supplier</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {returns
                  .filter((r) => r.returnType === 'purchase_return')
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 font-mono font-semibold text-amber-600 dark:text-amber-400">{r.noteNumber}</td>
                      <td className="py-2 font-mono">{r.originalNumber}</td>
                      <td className="py-2">{r.partyName}</td>
                      <td className="py-2 text-slate-500">{formatDateIN(r.date)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatINR(r.totalAmount, cur)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Purchase Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Purchase Entry' : 'New Purchase Entry'}
        subtitle="Saving automatically increases product inventory and updates supplier payables"
        size="2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>Purchase Bill #</label>
              <input type="text" required value={purchaseNumber} onChange={(e) => setPurchaseNumber(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Purchase Date</label>
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Select Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setSupplierId(sid);
                  const sup = suppliers.find((s) => s.id === sid);
                  if (sup) {
                    setSupplierName(sup.name);
                    setSupplierGstin(sup.gstin);
                    if (shop?.state && sup.state) {
                      setIsInterState(shop.state.toLowerCase() !== sup.state.toLowerCase());
                    }
                  }
                }}
                className={inputClass}
              >
                <option value="">Manual Supplier Entry</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Supplier Name *</label>
              <input type="text" required value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    addProductLine(e.target.value);
                    e.target.value = '';
                  }
                }}
                className={inputClass}
              >
                <option value="">+ Add product to purchase...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stock: {p.currentStock} {p.unit} · Rate: {cur}{p.purchasePrice})
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={isInterState} onChange={(e) => setIsInterState(e.target.checked)} />
              Inter-State Purchase (IGST)
            </label>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs tabular-nums min-w-[640px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-3 text-left">Product</th>
                  <th className="py-2 px-2 text-right w-20">Qty</th>
                  <th className="py-2 px-2 text-right w-24">Rate</th>
                  <th className="py-2 px-2 text-right w-20">Disc ({cur})</th>
                  <th className="py-2 px-2 text-right w-20">GST %</th>
                  <th className="py-2 px-2 text-right w-24">Total</th>
                  <th className="py-2 px-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      Select products from the dropdown above.
                    </td>
                  </tr>
                ) : (
                  lines.map((ln, idx) => (
                    <tr key={ln.id}>
                      <td className="py-2 px-3 font-medium">{ln.productName}</td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={ln.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item) => (item.id === ln.id ? { ...item, quantity: Number(e.target.value) || 0 } : item))
                            )
                          }
                          className="w-full px-1.5 py-1 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={ln.rate}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item) => (item.id === ln.id ? { ...item, rate: Number(e.target.value) || 0 } : item))
                            )
                          }
                          className="w-full px-1.5 py-1 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={ln.discountAmount}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item) => (item.id === ln.id ? { ...item, discountAmount: Number(e.target.value) || 0 } : item))
                            )
                          }
                          className="w-full px-1.5 py-1 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={ln.gstRate}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item) => (item.id === ln.id ? { ...item, gstRate: Number(e.target.value) } : item))
                            )
                          }
                          className="w-full px-1 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold">
                        {formatINR(computedItems[idx].total, cur)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((item) => item.id !== ln.id))}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            <div>
              <label className={labelClass}>Payment Mode</label>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMethod)} className={inputClass}>
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Paid Amount ({cur})</label>
                <button type="button" onClick={() => setPaidAmount(totals.totalAmount)} className="text-[11px] text-[#2563EB] font-medium">
                  Full
                </button>
              </div>
              <input
                type="number"
                min={0}
                step="any"
                value={paidAmount}
                onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-xs space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span>Total Tax:</span>
                <span className="font-mono">{formatINR(totals.totalTax, cur)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>Total:</span>
                <span className="font-mono text-[#2563EB] dark:text-blue-400">{formatINR(totals.totalAmount, cur)}</span>
              </div>
              <div className="flex justify-between text-red-600 dark:text-red-400">
                <span>Due Payable:</span>
                <span className="font-mono">{formatINR(totals.dueAmount, cur)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white">
              {editingId ? 'Update Purchase' : 'Save Purchase & Update Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Purchase Return Modal */}
      <Modal
        open={!!returnTarget}
        onClose={() => setReturnTarget(null)}
        title="Process Purchase Return (Debit Note)"
        subtitle={returnTarget ? `Against ${returnTarget.purchaseNumber} · ${returnTarget.supplierName}` : ''}
        size="lg"
      >
        {returnTarget && (
          <form onSubmit={handleConfirmPurchaseReturn} className="space-y-4">
            <table className="w-full text-xs sm:text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-right">Purchased</th>
                  <th className="py-2 text-right">Eligible</th>
                  <th className="py-2 text-right w-28">Return Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {returnTarget.items.map((item) => {
                  const eligible = getEligibleReturnQty(returnTarget, item.productId, item.productName, item.quantity);
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 font-medium">{item.productName}</td>
                      <td className="py-2.5 text-right font-mono">{item.quantity}</td>
                      <td className="py-2.5 text-right font-mono text-emerald-600">{eligible}</td>
                      <td className="py-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          max={eligible}
                          step="any"
                          value={returnQtys[item.id] ?? 0}
                          onChange={(e) =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [item.id]: Math.min(eligible, Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-24 px-2 py-1 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Return Date</label>
                <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Reason</label>
                <input type="text" placeholder="Damaged / Excess stock" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} className={inputClass} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white">
                Generate Debit Note
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Purchase Entry?"
        message={deleteTarget ? `Deleting purchase ${deleteTarget.purchaseNumber} will reverse the added stock and supplier balance.` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deletePurchase(deleteTarget.id);
          notify('success', `Purchase ${deleteTarget.purchaseNumber} deleted and stock reversed.`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
