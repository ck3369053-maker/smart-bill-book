import React, { useMemo, useState } from 'react';
import {
  Ban,
  Copy,
  Download,
  Edit3,
  Eye,
  History,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Invoice, ReturnItem } from '../types/models';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { downloadInvoicePdf } from '../services/pdfService';
import { shareInvoicePdf } from '../services/whatsappService';
import { InvoicePreviewModal } from '../components/invoice/InvoicePreviewModal';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';
type StatusFilter = 'all' | 'paid' | 'partial' | 'unpaid' | 'cancelled';

export function BillHistoryPage() {
  const {
    shop,
    invoices,
    returns,
    auditLogs,
    setEditingInvoiceId,
    setDuplicatingInvoiceId,
    setActiveTab,
    cancelInvoice,
    processSalesReturn,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [returnTarget, setReturnTarget] = useState<Invoice | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [returnDate, setReturnDate] = useState(getTodayISO());
  const [auditOpen, setAuditOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = getTodayISO();
    const now = new Date();
    const yestDate = new Date(now);
    yestDate.setDate(now.getDate() - 1);
    const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 6);
    const weekAgoIso = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;

    return invoices.filter((inv) => {
      if (q) {
        const hit =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerMobile.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (statusFilter !== 'all') {
        if (statusFilter === 'cancelled' && inv.status !== 'cancelled') return false;
        if (statusFilter !== 'cancelled' && (inv.status === 'cancelled' || inv.paymentStatus !== statusFilter)) {
          return false;
        }
      }

      if (datePreset === 'today' && inv.invoiceDate !== today) return false;
      if (datePreset === 'yesterday' && inv.invoiceDate !== yesterday) return false;
      if (datePreset === 'week' && inv.invoiceDate < weekAgoIso) return false;
      if (datePreset === 'month' && inv.invoiceDate.slice(0, 7) !== today.slice(0, 7)) return false;
      if (datePreset === 'year' && inv.invoiceDate.slice(0, 4) !== today.slice(0, 4)) return false;
      if (datePreset === 'custom') {
        if (fromDate && inv.invoiceDate < fromDate) return false;
        if (toDate && inv.invoiceDate > toDate) return false;
      }

      return true;
    });
  }, [invoices, search, statusFilter, datePreset, fromDate, toDate]);

  const openReturnModal = (inv: Invoice) => {
    setReturnTarget(inv);
    setReturnQtys({});
    setReturnReason('');
    setReturnDate(getTodayISO());
  };

  const getEligibleReturnQty = (inv: Invoice, productId: string, productName: string, origQty: number) => {
    const returnedAlready = returns
      .filter((r) => r.returnType === 'sales_return' && r.originalId === inv.id)
      .reduce(
        (sum, r) =>
          sum +
          r.items
            .filter((ri) => ri.productId === productId && ri.productName === productName)
            .reduce((s, ri) => s + ri.quantity, 0),
        0
      );
    return round2(Math.max(0, origQty - returnedAlready));
  };

  const handleConfirmSalesReturn = async (e: React.FormEvent) => {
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
          rate: item.price,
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
      const note = await processSalesReturn({
        invoiceId: returnTarget.id,
        items: retItems,
        reason: returnReason,
        date: returnDate,
      });
      notify('success', `Credit Note ${note.noteNumber} generated (${formatINR(note.totalAmount, cur)}). Stock & account updated.`);
      setReturnTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to process sales return.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer name, or mobile..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="year">This Year</option>
            <option value="custom">Custom Range</option>
          </select>

          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            Audit Log ({auditLogs.length})
          </button>
        </div>

        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3">
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <span className="text-xs text-slate-500">to</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'paid', 'partial', 'unpaid', 'cancelled'] as StatusFilter[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-[#0F2342] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Invoices List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<History className="w-6 h-6" />}
          title="No invoices found"
          description="Create your first GST or Non-GST bill, or adjust the active filters."
          actionLabel="Create New Bill"
          onAction={() => setActiveTab('create-bill')}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left font-medium">Invoice #</th>
                  <th className="py-3 px-4 text-left font-medium">Customer</th>
                  <th className="py-3 px-4 text-left font-medium">Date</th>
                  <th className="py-3 px-4 text-right font-medium">Total</th>
                  <th className="py-3 px-4 text-right font-medium">Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Due</th>
                  <th className="py-3 px-4 text-left font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-bold text-[#2563EB] dark:text-blue-400">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-[11px] text-slate-500">{inv.invoiceType}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">{inv.customerName}</div>
                      {inv.customerMobile && (
                        <div className="text-xs text-slate-500">{inv.customerMobile}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {formatDateIN(inv.invoiceDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white">
                      {formatINR(inv.grandTotal, cur)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {formatINR(inv.paidAmount, cur)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-600 dark:text-red-400">
                      {formatINR(inv.dueAmount, cur)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          inv.status === 'cancelled'
                            ? 'text-red-600 dark:text-red-400'
                            : inv.paymentStatus === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : inv.paymentStatus === 'partial'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {inv.status === 'cancelled' ? 'Cancelled' : inv.paymentStatus.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          title="View / Print / WhatsApp"
                          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {shop && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                downloadInvoicePdf(inv, shop);
                                notify('success', `Downloaded PDF for ${inv.invoiceNumber}`);
                              }}
                              title="Download PDF"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await shareInvoicePdf(inv, shop);
                                notify(res.shared ? 'success' : 'info', res.message);
                              }}
                              title="Share Invoice PDF"
                              className="p-1.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingInvoiceId(null);
                            setDuplicatingInvoiceId(inv.id);
                            setActiveTab('create-bill');
                          }}
                          title="Duplicate Invoice"
                          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        {inv.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setDuplicatingInvoiceId(null);
                                setEditingInvoiceId(inv.id);
                                setActiveTab('create-bill');
                              }}
                              title="Edit Invoice"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openReturnModal(inv)}
                              title="Sales Return / Credit Note"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(inv)}
                              title="Cancel Invoice"
                              className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sales Returns (Credit Notes) History */}
      {returns.filter((r) => r.returnType === 'sales_return').length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
            Sales Returns & Credit Notes
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Credit Note</th>
                  <th className="py-2 text-left">Original Bill</th>
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Reason</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {returns
                  .filter((r) => r.returnType === 'sales_return')
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 font-mono font-semibold text-amber-600 dark:text-amber-400">{r.noteNumber}</td>
                      <td className="py-2 font-mono text-slate-600 dark:text-slate-300">{r.originalNumber}</td>
                      <td className="py-2">{r.partyName}</td>
                      <td className="py-2 text-slate-500">{formatDateIN(r.date)}</td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">{r.reason}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatINR(r.totalAmount, cur)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sales Return Modal */}
      <Modal
        open={!!returnTarget}
        onClose={() => setReturnTarget(null)}
        title="Process Sales Return (Credit Note)"
        subtitle={returnTarget ? `Against ${returnTarget.invoiceNumber} · ${returnTarget.customerName}` : ''}
        size="lg"
      >
        {returnTarget && (
          <form onSubmit={handleConfirmSalesReturn} className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2 text-left">Product</th>
                    <th className="py-2 text-right">Billed</th>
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
                        <td className="py-2.5 text-right font-mono">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          {eligible} {item.unit}
                        </td>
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Return Date</label>
                <input
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Return Reason</label>
                <input
                  type="text"
                  placeholder="e.g., Damaged item / Size mismatch"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                Generate Credit Note & Restore Stock
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Invoice Confirmation */}
      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel Invoice?"
        message={
          cancelTarget
            ? `Cancelling ${cancelTarget.invoiceNumber} will restore sold product quantities back to stock and reverse any unpaid customer balance. Cancelled invoices remain locked in history for audit compliance.`
            : ''
        }
        confirmLabel="Yes, Cancel Invoice"
        onCancel={() => setCancelTarget(null)}
        onConfirm={async () => {
          if (!cancelTarget) return;
          try {
            await cancelInvoice(cancelTarget.id);
            notify('success', `Invoice ${cancelTarget.invoiceNumber} cancelled and stock restored.`);
          } catch (err) {
            notify('error', err instanceof Error ? err.message : 'Failed to cancel invoice.');
          } finally {
            setCancelTarget(null);
          }
        }}
      />

      {/* Audit Log Modal */}
      <Modal open={auditOpen} onClose={() => setAuditOpen(false)} title="Financial Audit Log" subtitle="Chronological record of invoices, stock, and payment operations" size="xl">
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">No audit entries logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[60vh] overflow-y-auto">
            {auditLogs.slice(0, 100).map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#2563EB] dark:text-blue-400">{log.action}</span>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">{log.summary}</p>
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {new Date(log.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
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
