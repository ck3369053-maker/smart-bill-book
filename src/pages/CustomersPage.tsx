import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Customer, CustomerType, PaymentMethod } from '../types/models';
import { CUSTOMER_TYPES, INDIAN_STATES, PAYMENT_METHODS } from '../utils/constants';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel } from '../services/pdfService';
import { buildCustomerStatementMessage, getWhatsAppHref } from '../services/whatsappService';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

const EMPTY_CUSTOMER = {
  name: '',
  mobile: '',
  alternateMobile: '',
  email: '',
  address: '',
  city: '',
  state: 'Maharashtra',
  pinCode: '',
  gstin: '',
  openingBalance: 0,
  currentBalance: 0,
  customerType: 'Retail Customer' as CustomerType,
};

export function CustomersPage() {
  const {
    shop,
    customers,
    invoices,
    payments,
    ledger,
    saveCustomer,
    deleteCustomer,
    recordPayment,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  // Detail & ledger viewer
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [payNotes, setPayNotes] = useState('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const customerStatsMap = useMemo(() => {
    const map = new Map<string, { totalPurchase: number; totalPaid: number; billCount: number }>();
    for (const c of customers) {
      const cInvs = invoices.filter((i) => i.customerId === c.id && i.status === 'active');
      const totalPurchase = round2(cInvs.reduce((s, i) => s + i.grandTotal, 0));
      const cPays = payments.filter((p) => p.partyType === 'customer' && p.partyId === c.id && p.direction === 'in');
      const totalPaid = round2(cPays.reduce((s, p) => s + p.amount, 0));
      map.set(c.id, { totalPurchase, totalPaid, billCount: cInvs.length });
    }
    return map;
  }, [customers, invoices, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (typeFilter !== 'all' && c.customerType !== typeFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q)
      );
    });
  }, [customers, search, typeFilter]);

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...EMPTY_CUSTOMER, state: shop?.state || 'Maharashtra' });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      mobile: c.mobile,
      alternateMobile: c.alternateMobile,
      email: c.email,
      address: c.address,
      city: c.city,
      state: c.state,
      pinCode: c.pinCode,
      gstin: c.gstin,
      openingBalance: c.openingBalance,
      currentBalance: c.currentBalance,
      customerType: c.customerType,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('error', 'Customer name is required.');
      return;
    }
    try {
      await saveCustomer(
        {
          ...form,
          name: form.name.trim(),
          gstin: form.gstin.trim().toUpperCase(),
          openingBalance: Number(form.openingBalance) || 0,
          currentBalance: editingId ? Number(form.currentBalance) || 0 : Number(form.openingBalance) || 0,
        },
        editingId || undefined
      );
      notify('success', `Customer "${form.name.trim()}" saved.`);
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save customer.');
    }
  };

  const handleQuickReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      notify('error', 'Enter a valid amount.');
      return;
    }
    try {
      await recordPayment({
        partyType: 'customer',
        partyId: selectedCustomer.id,
        direction: 'in',
        paymentType: amt < selectedCustomer.currentBalance ? 'partial' : 'payment',
        amount: amt,
        paymentMethod: payMethod,
        date: getTodayISO(),
        notes: payNotes.trim(),
      });
      setPayAmount('');
      setPayNotes('');
      notify('success', `Recorded payment of ${formatINR(amt, cur)} from ${selectedCustomer.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not record payment.');
    }
  };

  const handleExport = () => {
    const rows = customers.map((c) => {
      const st = customerStatsMap.get(c.id);
      return {
        Name: c.name,
        Type: c.customerType,
        Mobile: c.mobile,
        AlternateMobile: c.alternateMobile,
        Email: c.email,
        Address: c.address,
        City: c.city,
        State: c.state,
        PIN: c.pinCode,
        GSTIN: c.gstin,
        TotalPurchase: st?.totalPurchase || 0,
        TotalPaid: st?.totalPaid || 0,
        OutstandingBalance: c.currentBalance,
      };
    });
    exportRowsToExcel(rows, 'Customers', `SmartBillBook_Customers_${getTodayISO()}`);
    notify('success', `Exported ${customers.length} customers to Excel.`);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name, mobile, city, GSTIN..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">All Types</option>
            {CUSTOMER_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={customers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Customer Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No customers added yet"
          description="Save retail, wholesale, and regular customers to track purchase history, GSTIN, and Udhar balances."
          actionLabel="Add First Customer"
          onAction={openAdd}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left font-medium">Customer</th>
                  <th className="py-3 px-4 text-left font-medium">Contact / GSTIN</th>
                  <th className="py-3 px-4 text-right font-medium">Total Purchase</th>
                  <th className="py-3 px-4 text-right font-medium">Total Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Outstanding</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {filtered.map((c) => {
                  const st = customerStatsMap.get(c.id) || { totalPurchase: 0, totalPaid: 0, billCount: 0 };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500">
                          {c.customerType} {c.city ? `· ${c.city}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <div>{c.mobile || '—'}</div>
                        {c.gstin && <div className="font-mono text-[11px] text-slate-400">{c.gstin}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-800 dark:text-slate-200">
                        {formatINR(st.totalPurchase, cur)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        {formatINR(st.totalPaid, cur)}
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
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(c.id)}
                            title="Ledger & Purchase History"
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-[#2563EB] dark:text-blue-400"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="Edit Customer"
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title="Delete Customer"
                            className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add/Edit Customer Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Customer' : 'Add Customer'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Customer Name *</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Customer Type</label>
              <select value={form.customerType} onChange={(e) => setForm({ ...form, customerType: e.target.value as CustomerType })} className={inputClass}>
                {CUSTOMER_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Mobile Number</label>
              <input type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Alternate Number</label>
              <input type="tel" value={form.alternateMobile} onChange={(e) => setForm({ ...form, alternateMobile: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>GSTIN</label>
              <input type="text" maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} />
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
              <input type="text" maxLength={10} value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Opening Balance ({cur} Receivable)</label>
              <input
                type="number"
                step="any"
                disabled={!!editingId}
                value={form.openingBalance}
                onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value), currentBalance: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger & History Modal */}
      <Modal
        open={!!selectedCustomer}
        onClose={() => setSelectedCustomerId(null)}
        title={selectedCustomer ? `${selectedCustomer.name} — Ledger & History` : ''}
        subtitle={selectedCustomer ? `${selectedCustomer.customerType} · ${selectedCustomer.mobile || 'No phone'}` : ''}
        size="xl"
      >
        {selectedCustomer && shop && (() => {
          const st = customerStatsMap.get(selectedCustomer.id) || { totalPurchase: 0, totalPaid: 0, billCount: 0 };
          const cLedger = ledger.filter((l) => l.partyType === 'customer' && l.partyId === selectedCustomer.id);
          const cInvs = invoices.filter((i) => i.customerId === selectedCustomer.id);
          const stmtMsg = buildCustomerStatementMessage(selectedCustomer, st.totalPurchase, st.totalPaid, shop);
          const waHref = getWhatsAppHref(selectedCustomer.mobile, stmtMsg);

          return (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3 tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Total Purchase</p>
                  <p className="font-mono text-base font-bold mt-1">{formatINR(st.totalPurchase, cur)}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Total Paid</p>
                  <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {formatINR(st.totalPaid, cur)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Outstanding</p>
                  <p className="font-mono text-base font-bold text-red-600 dark:text-red-400 mt-1">
                    {formatINR(selectedCustomer.currentBalance, cur)}
                  </p>
                </div>
              </div>

              {/* Quick Receive Payment */}
              <form onSubmit={handleQuickReceive} className="p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/60 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#2563EB]" />
                    Receive Payment
                  </p>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Share Statement on WhatsApp
                  </a>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder={`Amount (${cur})`}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                    {PAYMENT_METHODS.filter((m) => m !== 'Credit / Udhar').map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Notes (Optional)"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    className={inputClass}
                  />
                  <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white">
                    Record Payment
                  </button>
                </div>
              </form>

              {/* Ledger Entries */}
              <div>
                <h3 className="font-display text-sm font-bold mb-2">Customer Ledger ({cLedger.length})</h3>
                {cLedger.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No ledger entries yet.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 px-3 text-left">Date</th>
                          <th className="py-2 px-3 text-left">Description</th>
                          <th className="py-2 px-3 text-right">Debit (+)</th>
                          <th className="py-2 px-3 text-right">Credit (-)</th>
                          <th className="py-2 px-3 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {cLedger.map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2 px-3">{formatDateIN(entry.date)}</td>
                            <td className="py-2 px-3">{entry.description}</td>
                            <td className="py-2 px-3 text-right font-mono text-red-600 dark:text-red-400">
                              {entry.entryType === 'debit' ? formatINR(entry.amount, cur) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                              {entry.entryType === 'credit' ? formatINR(entry.amount, cur) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold">
                              {formatINR(entry.balanceAfter, cur)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Purchase History */}
              <div>
                <h3 className="font-display text-sm font-bold mb-2">Invoice History ({cInvs.length})</h3>
                {cInvs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No invoices for this customer yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {cInvs.map((inv) => (
                      <div key={inv.id} className="px-3 py-2 flex items-center justify-between text-xs tabular-nums">
                        <div>
                          <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                            {inv.invoiceNumber}
                          </span>{' '}
                          · {formatDateIN(inv.invoiceDate)} · {inv.paymentStatus.toUpperCase()}
                        </div>
                        <div className="font-mono font-semibold">{formatINR(inv.grandTotal, cur)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Customer?"
        message={deleteTarget ? `Delete "${deleteTarget.name}"? Past invoices will preserve customer name snapshots.` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteCustomer(deleteTarget.id);
          notify('success', `Deleted customer "${deleteTarget.name}".`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
