import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Boxes, Download, Search } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { StockTransactionType } from '../types/models';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel } from '../services/pdfService';
import { EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

export function StockPage() {
  const { shop, products, stockTransactions, adjustStock, notify, setActiveTab } = useApp();
  const cur = shop?.currency || '₹';

  const [subTab, setSubTab] = useState<'inventory' | 'history' | 'category'>('inventory');
  const [filter, setFilter] = useState<'all' | 'low' | 'out' | 'expiring'>('all');
  const [search, setSearch] = useState('');

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjProdId, setAdjProdId] = useState('');
  const [adjType, setAdjType] = useState<StockTransactionType>('stock_in');
  const [adjQty, setAdjQty] = useState(1);
  const [adjNotes, setAdjNotes] = useState('');

  const today = getTodayISO();
  const thirtyDaysAhead = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const valuation = useMemo(() => {
    const totalUnits = round2(products.reduce((s, p) => s + Math.max(0, p.currentStock), 0));
    const purchaseValue = round2(products.reduce((s, p) => s + Math.max(0, p.currentStock) * p.purchasePrice, 0));
    const retailValue = round2(products.reduce((s, p) => s + Math.max(0, p.currentStock) * p.sellingPrice, 0));
    const lowCount = products.filter((p) => p.currentStock > 0 && p.currentStock <= p.minStock).length;
    const outCount = products.filter((p) => p.currentStock <= 0).length;
    const expiringCount = products.filter((p) => p.expiryDate && p.expiryDate <= thirtyDaysAhead).length;
    return { totalUnits, purchaseValue, retailValue, lowCount, outCount, expiringCount };
  }, [products, thirtyDaysAhead]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'low' && !(p.currentStock > 0 && p.currentStock <= p.minStock)) return false;
      if (filter === 'out' && p.currentStock > 0) return false;
      if (filter === 'expiring' && !(p.expiryDate && p.expiryDate <= thirtyDaysAhead)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [products, filter, search, thirtyDaysAhead]);

  const categorySummary = useMemo(() => {
    const map = new Map<string, { category: string; items: number; stockQty: number; costValue: number; saleValue: number }>();
    for (const p of products) {
      const key = p.category || 'Uncategorized';
      const entry = map.get(key) || { category: key, items: 0, stockQty: 0, costValue: 0, saleValue: 0 };
      entry.items += 1;
      entry.stockQty = round2(entry.stockQty + p.currentStock);
      entry.costValue = round2(entry.costValue + Math.max(0, p.currentStock) * p.purchasePrice);
      entry.saleValue = round2(entry.saleValue + Math.max(0, p.currentStock) * p.sellingPrice);
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.costValue - a.costValue);
  }, [products]);

  const handleStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProdId) {
      notify('error', 'Select a product first.');
      return;
    }
    const rawQty = Math.abs(Number(adjQty) || 0);
    if (rawQty <= 0) {
      notify('error', 'Quantity must be greater than zero.');
      return;
    }
    const isReduction =
      adjType === 'stock_out' || adjType === 'damaged' || adjType === 'transfer';
    const delta = isReduction ? -rawQty : rawQty;

    try {
      await adjustStock({
        productId: adjProdId,
        type: adjType,
        quantityChange: delta,
        notes: adjNotes.trim() || adjType.replace('_', ' '),
      });
      notify('success', 'Stock updated and transaction logged.');
      setAdjustOpen(false);
      setAdjNotes('');
      setAdjQty(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Stock adjustment failed.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Valuation KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 tabular-nums">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Stock Valuation (Cost)</p>
          <p className="font-mono text-base font-bold text-slate-900 dark:text-white mt-1.5">
            {formatINR(valuation.purchaseValue, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Retail Value</p>
          <p className="font-mono text-base font-bold text-[#2563EB] dark:text-blue-400 mt-1.5">
            {formatINR(valuation.retailValue, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Stock Qty</p>
          <p className="font-mono text-base font-bold mt-1.5">{valuation.totalUnits}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Low Stock</p>
          <p className="font-mono text-base font-bold text-amber-600 dark:text-amber-400 mt-1.5">
            {valuation.lowCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Out of Stock</p>
          <p className="font-mono text-base font-bold text-red-600 dark:text-red-400 mt-1.5">
            {valuation.outCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Expiring (30d)</p>
          <p className="font-mono text-base font-bold text-amber-600 dark:text-amber-400 mt-1.5">
            {valuation.expiringCount}
          </p>
        </div>
      </div>

      {/* Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-200/80 dark:bg-slate-800 p-1 text-xs font-medium">
          {[
            { id: 'inventory', label: 'Product Stock' },
            { id: 'category', label: 'Category Stock' },
            { id: 'history', label: `Stock History (${stockTransactions.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                subTab === tab.id
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => {
              exportRowsToExcel(
                products.map((p) => ({
                  Product: p.name,
                  Category: p.category,
                  CurrentStock: p.currentStock,
                  Unit: p.unit,
                  MinStock: p.minStock,
                  PurchaseCost: p.purchasePrice,
                  StockValuation: round2(p.currentStock * p.purchasePrice),
                  ExpiryDate: p.expiryDate,
                })),
                'StockReport',
                `SmartBillBook_Stock_${today}`
              );
              notify('success', 'Exported stock valuation to Excel.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Stock
          </button>
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => {
              setAdjProdId(products[0]?.id || '');
              setAdjustOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-50"
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
            Stock In / Out / Adjust
          </button>
        </div>
      </div>

      {subTab === 'inventory' && (
        <>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search stock by product name, SKU, or category..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { id: 'all', label: 'All' },
                { id: 'low', label: 'Low Stock' },
                { id: 'out', label: 'Out of Stock' },
                { id: 'expiring', label: 'Expiring Soon' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id as typeof filter)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    filter === f.id
                      ? 'bg-[#0F2342] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Boxes className="w-6 h-6" />}
              title="No matching stock items"
              description="Add products or adjust your stock filter."
              actionLabel="Go to Products"
              onAction={() => setActiveTab('products')}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                      <th className="py-3 px-4 text-left font-medium">Product</th>
                      <th className="py-3 px-4 text-right font-medium">Current Stock</th>
                      <th className="py-3 px-4 text-right font-medium">Min Stock</th>
                      <th className="py-3 px-4 text-right font-medium">Stock Cost Value</th>
                      <th className="py-3 px-4 text-left font-medium">Expiry</th>
                      <th className="py-3 px-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.category || 'Uncategorized'}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">
                          <span
                            className={
                              p.currentStock <= 0
                                ? 'text-red-600 dark:text-red-400'
                                : p.currentStock <= p.minStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {p.currentStock} {p.unit}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-500">
                          {p.minStock} {p.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium">
                          {formatINR(Math.max(0, p.currentStock) * p.purchasePrice, cur)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {p.expiryDate ? (
                            <span className={p.expiryDate <= today ? 'text-red-600 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
                              {formatDateIN(p.expiryDate)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjProdId(p.id);
                              setAdjustOpen(true);
                            }}
                            className="text-xs font-medium text-[#2563EB] hover:underline"
                          >
                            Adjust
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {subTab === 'category' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left">Category</th>
                  <th className="py-3 px-4 text-right">Products</th>
                  <th className="py-3 px-4 text-right">Total Qty</th>
                  <th className="py-3 px-4 text-right">Cost Valuation</th>
                  <th className="py-3 px-4 text-right">Retail Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {categorySummary.map((c) => (
                  <tr key={c.category}>
                    <td className="py-3 px-4 font-semibold">{c.category}</td>
                    <td className="py-3 px-4 text-right font-mono">{c.items}</td>
                    <td className="py-3 px-4 text-right font-mono">{c.stockQty}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatINR(c.costValue, cur)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                      {formatINR(c.saleValue, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left">Date</th>
                  <th className="py-3 px-4 text-left">Product</th>
                  <th className="py-3 px-4 text-left">Movement</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">Before → After</th>
                  <th className="py-3 px-4 text-left">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stockTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No stock transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  stockTransactions.slice(0, 150).map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 px-4 text-slate-500">{formatDateIN(tx.date)}</td>
                      <td className="py-2.5 px-4 font-medium">{tx.productName}</td>
                      <td className="py-2.5 px-4 font-mono text-xs uppercase text-slate-600 dark:text-slate-300">
                        {tx.type.replace(/_/g, ' ')}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-bold ${
                          tx.quantityChange >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {tx.quantityChange > 0 ? `+${tx.quantityChange}` : tx.quantityChange}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                        {tx.previousStock} → <strong>{tx.newStock}</strong>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{tx.notes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Movement Modal */}
      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Stock In / Out / Adjustment" size="sm">
        <form onSubmit={handleStockAdjustment} className="space-y-4">
          <div>
            <label className={labelClass}>Product *</label>
            <select value={adjProdId} onChange={(e) => setAdjProdId(e.target.value)} className={inputClass}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Current: {p.currentStock} {p.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Movement Type</label>
            <select
              value={adjType}
              onChange={(e) => setAdjType(e.target.value as StockTransactionType)}
              className={inputClass}
            >
              <option value="stock_in">Stock In (+ Add)</option>
              <option value="stock_out">Stock Out (- Reduce)</option>
              <option value="adjustment">Positive Stock Adjustment (+ Add)</option>
              <option value="transfer">Stock Transfer Out (- Reduce)</option>
              <option value="damaged">Damaged / Expired Stock (- Reduce)</option>
              <option value="sale_return">Returned Stock (+ Add)</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Quantity *</label>
            <input
              type="number"
              min={0.01}
              step="any"
              required
              value={adjQty}
              onChange={(e) => setAdjQty(Number(e.target.value))}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className={labelClass}>Notes / Reason</label>
            <input
              type="text"
              placeholder="e.g., Physical stock count / Damaged piece"
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjustOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              Save Movement
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
