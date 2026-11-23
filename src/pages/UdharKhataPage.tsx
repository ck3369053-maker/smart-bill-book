import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Plus,
  Search,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Customer, PaymentMethod } from '../types/models';
import { PAYMENT_METHODS } from '../utils/constants';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { downloadPaymentReceiptPdf } from '../services/pdfService';
import {
  buildPaymentReceiptMessage,
  buildPaymentReminderMessage,
  getWhatsAppHref,
} from '../services/whatsappService';
import { EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

export function UdharKhataPage() {
  const {
    shop,
    customers,
    suppliers,
    invoices,
    payments,
    recordPayment,
    recordManualUdhar,
    notify,
    setActiveTab,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [subTab, setSubTab] = useState<'khata' | 'payments'>('khata');
  const [search, setSearch] = useState('');

  // Receive / Make Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payPartyType, setPayPartyType] = useState<'customer' | 'supplier'>('customer');
  const [payPartyId, setPayPartyId] = useState('');
  const [payType, setPayType] = useState<'payment' | 'partial' | 'advance' | 'refund'>('payment');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payNotes, setPayNotes] = useState('');

  // Manual Udhar Entry Modal
  const [udharOpen, setUdharOpen] = useState(false);
  const [udharCustId, setUdharCustId] = useState('');
  const [udharType, setUdharType] = useState<'debit' | 'credit'>('debit');
  const [udharAmount, setUdharAmount] = useState('');
  const [udharDate, setUdharDate] = useState(getTodayISO());
  const [udharDesc, setUdharDesc] = useState('');

  const summary = useMemo(() => {
    const totalReceivable = round2(customers.reduce((s, c) => s + (c.currentBalance > 0 ? c.currentBalance : 0), 0));
    const totalPayable = round2(suppliers.reduce((s, sup) => s + (sup.currentBalance > 0 ? sup.currentBalance : 0), 0));
    const today = getTodayISO();
    const collectedToday = round2(
      payments.filter((p) => p.direction === 'in' && p.date === today).reduce((s, p) => s + p.amount, 0)
    );
    const totalCollected = round2(
      payments.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount, 0)
    );
    return { totalReceivable, totalPayable, collectedToday, totalCollected };
  }, [customers, suppliers, payments]);

  const khataCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customers]
      .filter((c) => {
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || c.mobile.toLowerCase().includes(q);
      })
      .sort((a, b) => b.currentBalance - a.currentBalance);
  }, [customers, search]);

  const unpaidInvoicesForParty = useMemo(() => {
    if (payPartyType !== 'customer' || !payPartyId) return [];
    return invoices.filter(
      (i) => i.customerId === payPartyId && i.status === 'active' && i.dueAmount > 0
    );
  }, [invoices, payPartyType, payPartyId]);

  const openReceiveForCustomer = (c: Customer) => {
    setPayPartyType('customer');
    setPayPartyId(c.id);
    setPayType(c.currentBalance > 0 ? 'partial' : 'advance');
    setPayAmount(c.currentBalance > 0 ? String(c.currentBalance) : '');
    setPayMethod('Cash');
    setPayInvoiceId('');
    setPayDate(getTodayISO());
    setPayNotes('');
    setPayModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!payPartyId || !amt || amt <= 0) {
      notify('error', 'Select a party and enter a valid amount.');
      return;
    }
    const linkedInv = unpaidInvoicesForParty.find((i) => i.id === payInvoiceId);
    const direction =
      payPartyType === 'customer'
        ? payType === 'refund'
          ? 'out'
          : 'in'
        : payType === 'refund'
        ? 'in'
        : 'out';

    try {
      await recordPayment({
        partyType: payPartyType,
        partyId: payPartyId,
        direction,
        paymentType: payType,
        amount: amt,
        paymentMethod: payMethod,
        referenceId: linkedInv?.id,
        referenceNumber: linkedInv?.invoiceNumber,
        date: payDate,
        notes: payNotes.trim(),
      });
      notify('success', `Payment of ${formatINR(amt, cur)} recorded successfully.`);
      setPayModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save payment.');
    }
  };

  const handleManualUdhar = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(udharAmount);
    if (!udharCustId || !amt || amt <= 0) {
      notify('error', 'Select customer and enter valid amount.');
      return;
    }
    try {
      await recordManualUdhar({
        partyType: 'customer',
        partyId: udharCustId,
        entryType: udharType,
        amount: amt,
        date: udharDate,
        description: udharDesc.trim() || (udharType === 'debit' ? 'Udhar Given' : 'Udhar Received'),
      });
      notify('success', 'Udhar Khata entry recorded.');
      setUdharOpen(false);
      setUdharAmount('');
      setUdharDesc('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to record entry.');
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 tabular-nums">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Receivable (Udhar)</p>
          <p className="font-mono text-lg font-bold text-amber-600 dark:text-amber-400 mt-1.5">
            {formatINR(summary.totalReceivable, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Payable (Suppliers)</p>
          <p className="font-mono text-lg font-bold text-red-600 dark:text-red-400 mt-1.5">
            {formatINR(summary.totalPayable, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Collected Today</p>
          <p className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1.5">
            {formatINR(summary.collectedToday, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Received</p>
          <p className="font-mono text-lg font-bold text-[#2563EB] dark:text-blue-400 mt-1.5">
            {formatINR(summary.totalCollected, cur)}
          </p>
        </div>
      </div>

      {/* Sub-tabs & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-200/80 dark:bg-slate-800 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSubTab('khata')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              subTab === 'khata'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Customer Udhar Khata
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payments')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              subTab === 'payments'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Payment History ({payments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={customers.length === 0}
            onClick={() => {
              setUdharCustId(customers[0]?.id || '');
              setUdharOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Udhar Entry
          </button>
          <button
            type="button"
            disabled={customers.length === 0 && suppliers.length === 0}
            onClick={() => {
              setPayPartyType('customer');
              setPayPartyId(customers[0]?.id || '');
              setPayType('payment');
              setPayAmount('');
              setPayModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-50"
          >
            <Wallet className="w-3.5 h-3.5" />
            Receive / Make Payment
          </button>
        </div>
      </div>

      {subTab === 'khata' ? (
        <>
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer khata..."
              className={`${inputClass} pl-9`}
            />
          </div>

          {khataCustomers.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-6 h-6" />}
              title="No customer accounts yet"
              description="Add customers to manage credit/udhar balances, partial payments, and WhatsApp payment reminders."
              actionLabel="Add Customer"
              onAction={() => setActiveTab('customers')}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                      <th className="py-3 px-4 text-left font-medium">Customer</th>
                      <th className="py-3 px-4 text-left font-medium">Mobile</th>
                      <th className="py-3 px-4 text-right font-medium">Opening Bal</th>
                      <th className="py-3 px-4 text-right font-medium">Remaining Udhar</th>
                      <th className="py-3 px-4 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {khataCustomers.map((c) => {
                      const reminderHref = shop
                        ? getWhatsAppHref(c.mobile, buildPaymentReminderMessage(c, shop))
                        : '#';
                      return (
                        <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{c.name}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">{c.mobile || '—'}</td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-400">
                            {formatINR(c.openingBalance, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold">
                            <span
                              className={
                                c.currentBalance > 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : c.currentBalance < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500'
                              }
                            >
                              {formatINR(c.currentBalance, cur)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openReceiveForCustomer(c)}
                                className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
                              >
                                Receive Payment
                              </button>
                              {c.currentBalance > 0 && (
                                <a
                                  href={reminderHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Remind
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left">Receipt #</th>
                  <th className="py-3 px-4 text-left">Date</th>
                  <th className="py-3 px-4 text-left">Party</th>
                  <th className="py-3 px-4 text-left">Type / Mode</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      No payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((pay) => {
                    const cust = customers.find((c) => c.id === pay.partyId);
                    const waReceipt = shop
                      ? getWhatsAppHref(cust?.mobile || '', buildPaymentReceiptMessage(pay, shop))
                      : '#';
                    return (
                      <tr key={pay.id}>
                        <td className="py-3 px-4 font-mono text-xs font-semibold">{pay.receiptNumber}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">{formatDateIN(pay.date)}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium">{pay.partyName}</div>
                          <div className="text-[11px] text-slate-500 capitalize">{pay.partyType}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {pay.paymentMethod} · {pay.paymentType}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-bold ${
                            pay.direction === 'in'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {pay.direction === 'in' ? '+' : '-'}
                          {formatINR(pay.amount, cur)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-2">
                            {shop && (
                              <button
                                type="button"
                                onClick={() => downloadPaymentReceiptPdf(pay, shop)}
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                title="Download Receipt PDF"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            )}
                            {pay.partyType === 'customer' && (
                              <a
                                href={waReceipt}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-emerald-600"
                                title="Share Payment Receipt on WhatsApp"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receive / Make Payment Modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record Payment" size="md">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Party Type</label>
              <select
                value={payPartyType}
                onChange={(e) => {
                  const next = e.target.value as 'customer' | 'supplier';
                  setPayPartyType(next);
                  setPayPartyId(next === 'customer' ? customers[0]?.id || '' : suppliers[0]?.id || '');
                  setPayInvoiceId('');
                }}
                className={inputClass}
              >
                <option value="customer">Customer (Receive In)</option>
                <option value="supplier">Supplier (Pay Out)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Payment Type</label>
              <select value={payType} onChange={(e) => setPayType(e.target.value as typeof payType)} className={inputClass}>
                <option value="payment">Full Payment</option>
                <option value="partial">Partial Payment</option>
                <option value="advance">Advance Payment</option>
                <option value="refund">Refund</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Select {payPartyType === 'customer' ? 'Customer' : 'Supplier'} *</label>
            <select value={payPartyId} onChange={(e) => setPayPartyId(e.target.value)} className={inputClass}>
              <option value="">Choose...</option>
              {payPartyType === 'customer'
                ? customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (Due: {formatINR(c.currentBalance, cur)})
                    </option>
                  ))
                : suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Payable: {formatINR(s.currentBalance, cur)})
                    </option>
                  ))}
            </select>
          </div>

          {unpaidInvoicesForParty.length > 0 && (
            <div>
              <label className={labelClass}>Link to Specific Unpaid Invoice (Optional)</label>
              <select
                value={payInvoiceId}
                onChange={(e) => {
                  setPayInvoiceId(e.target.value);
                  const inv = unpaidInvoicesForParty.find((i) => i.id === e.target.value);
                  if (inv) setPayAmount(String(inv.dueAmount));
                }}
                className={inputClass}
              >
                <option value="">General Account Balance</option>
                {unpaidInvoicesForParty.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — Due {formatINR(inv.dueAmount, cur)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Amount ({cur}) *</label>
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={`${inputClass} font-mono font-bold`}
              />
            </div>
            <div>
              <label className={labelClass}>Payment Mode</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                {PAYMENT_METHODS.filter((m) => m !== 'Credit / Udhar').map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Date</label>
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <input type="text" placeholder="UTR / Cheque No / Remarks" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputClass} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              Save Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Udhar Entry Modal */}
      <Modal open={udharOpen} onClose={() => setUdharOpen(false)} title="Manual Udhar Entry" size="sm">
        <form onSubmit={handleManualUdhar} className="space-y-4">
          <div>
            <label className={labelClass}>Customer *</label>
            <select value={udharCustId} onChange={(e) => setUdharCustId(e.target.value)} className={inputClass}>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Entry Type</label>
            <select value={udharType} onChange={(e) => setUdharType(e.target.value as 'debit' | 'credit')} className={inputClass}>
              <option value="debit">You Gave Udhar (Increase Receivable)</option>
              <option value="credit">You Received Cash / Credit (Decrease Receivable)</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Amount ({cur}) *</label>
              <input type="number" min={0.01} step="any" required value={udharAmount} onChange={(e) => setUdharAmount(e.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Date</label>
              <input type="date" value={udharDate} onChange={(e) => setUdharDate(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <input type="text" placeholder="Details of credit entry" value={udharDesc} onChange={(e) => setUdharDesc(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUdharOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white">
              Save Entry
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
