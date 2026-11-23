import React, { useMemo, useState } from 'react';
import { Download, Edit3, Eye, Plus, Search, Trash2, Truck, Wallet } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PaymentMethod, Supplier } from '../types/models';
import { INDIAN_STATES, PAYMENT_METHODS } from '../utils/constants';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel } from '../services/pdfService';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

const EMPTY_SUPPLIER = {
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  state: 'Maharashtra',
  gstin: '',
  openingBalance: 0,
  currentBalance: 0,
};

export function SuppliersPage() {
  const {
    shop,
    suppliers,
    purchases,
    payments,
    ledger,
    saveSupplier,
    deleteSupplier,
    recordPayment,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_SUPPLIER);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank Transfer');
  const [payNotes, setPayNotes] = useState('');

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedId) || null,
    [suppliers, selectedId]
  );

  const statsMap = useMemo(() => {
    const map = new Map<string, { totalPurchases: number; totalPaid: number }>();
    for (const s of suppliers) {
      const sPur = purchases.filter((p) => p.supplierId === s.id && p.status === 'active');
      const totalPurchases = round2(sPur.reduce((sum, p) => sum + p.totalAmount, 0));
      const sPay = payments.filter((p) => p.partyType === 'supplier' && p.partyId === s.id && p.direction === 'out');
      const totalPaid = round2(sPay.reduce((sum, p) => sum + p.amount, 0));
      map.set(s.id, { totalPurchases, totalPaid });
    }
    return map;
  }, [suppliers, purchases, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.mobile.toLowerCase().includes(q) ||
        s.gstin.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      await saveSupplier(
        {
          ...form,
          name: form.name.trim(),
          gstin: form.gstin.trim().toUpperCase(),
          openingBalance: Number(form.openingBalance) || 0,
          currentBalance: editingId ? Number(form.currentBalance) || 0 : Number(form.openingBalance) || 0,
        },
        editingId || undefined
      );
      notify('success', `Supplier "${form.name.trim()}" saved.`);
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save supplier.');
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      notify('error', 'Enter a valid payment amount.');
      return;
    }
    try {
      await recordPayment({
        partyType: 'supplier',
        partyId: selectedSupplier.id,
        direction: 'out',
        paymentType: amt < selectedSupplier.currentBalance ? 'partial' : 'payment',
        amount: amt,
        paymentMethod: payMethod,
        date: getTodayISO(),
        notes: payNotes.trim(),
      });
      setPayAmount('');
      setPayNotes('');
      notify('success', `Paid ${formatINR(amt, cur)} to ${selectedSupplier.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not record payment.');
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
            placeholder="Search supplier by name, contact person, mobile, GSTIN..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={suppliers.length === 0}
            onClick={() => {
              exportRowsToExcel(
                suppliers.map((s) => ({
                  Name: s.name,
                  ContactPerson: s.contactPerson,
                  Mobile: s.mobile,
                  Email: s.email,
                  GSTIN: s.gstin,
                  State: s.state,
                  PendingPayable: s.currentBalance,
                })),
                'Suppliers',
                `SmartBillBook_Suppliers_${getTodayISO()}`
              );
              notify('success', 'Exported supplier list to Excel.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm({ ...EMPTY_SUPPLIER, state: shop?.state || 'Maharashtra' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="w-6 h-6" />}
          title="No suppliers added yet"
          description="Add your wholesalers and distributors to track purchases, input GST, and pending payables."
          actionLabel="Add First Supplier"
          onAction={() => {
            setEditingId(null);
            setForm({ ...EMPTY_SUPPLIER, state: shop?.state || 'Maharashtra' });
            setModalOpen(true);
          }}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left font-medium">Supplier</th>
                  <th className="py-3 px-4 text-left font-medium">Contact / GSTIN</th>
                  <th className="py-3 px-4 text-right font-medium">Total Purchases</th>
                  <th className="py-3 px-4 text-right font-medium">Total Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Pending Payable</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {filtered.map((s) => {
                  const st = statsMap.get(s.id) || { totalPurchases: 0, totalPaid: 0 };
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                        <p className="text-xs text-slate-500">{s.contactPerson || s.state || 'Vendor'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <div>{s.mobile || '—'}</div>
                        {s.gstin && <div className="font-mono text-[11px] text-slate-400">{s.gstin}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{formatINR(st.totalPurchases, cur)}</td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        {formatINR(st.totalPaid, cur)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-red-600 dark:text-red-400">
                        {formatINR(s.currentBalance, cur)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedId(s.id)}
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-[#2563EB] dark:text-blue-400"
                            title="Supplier Ledger & Pay"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(s.id);
                              setForm({
                                name: s.name,
                                contactPerson: s.contactPerson,
                                mobile: s.mobile,
                                email: s.email,
                                address: s.address,
                                state: s.state,
                                gstin: s.gstin,
                                openingBalance: s.openingBalance,
                                currentBalance: s.currentBalance,
                              });
                              setModalOpen(true);
                            }}
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Supplier' : 'Add Supplier'} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Supplier Name *</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Contact Person</label>
              <input type="text" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Mobile Number</label>
              <input type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>State</label>
              <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputClass}>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>GSTIN</label>
              <input type="text" maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Address</label>
              <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Opening Payable Balance ({cur})</label>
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
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!selectedSupplier}
        onClose={() => setSelectedId(null)}
        title={selectedSupplier ? `${selectedSupplier.name} — Supplier Ledger` : ''}
        size="xl"
      >
        {selectedSupplier && (() => {
          const st = statsMap.get(selectedSupplier.id) || { totalPurchases: 0, totalPaid: 0 };
          const sLedger = ledger.filter((l) => l.partyType === 'supplier' && l.partyId === selectedSupplier.id);
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3 tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Total Purchases</p>
                  <p className="font-mono text-base font-bold mt-1">{formatINR(st.totalPurchases, cur)}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Total Paid</p>
                  <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {formatINR(st.totalPaid, cur)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">Pending Payable</p>
                  <p className="font-mono text-base font-bold text-red-600 dark:text-red-400 mt-1">
                    {formatINR(selectedSupplier.currentBalance, cur)}
                  </p>
                </div>
              </div>

              <form onSubmit={handlePaySupplier} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#2563EB]" />
                  Make Supplier Payment
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input type="number" min={0.01} step="any" placeholder={`Amount (${cur})`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputClass} font-mono`} />
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                    {PAYMENT_METHODS.filter((m) => m !== 'Credit / Udhar').map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <input type="text" placeholder="Reference / Notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputClass} />
                  <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white">
                    Pay Supplier
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Description</th>
                      <th className="py-2 px-3 text-right">Purchase (Cr)</th>
                      <th className="py-2 px-3 text-right">Paid (Dr)</th>
                      <th className="py-2 px-3 text-right">Payable Bal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sLedger.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No ledger transactions yet.
                        </td>
                      </tr>
                    ) : (
                      sLedger.map((entry) => (
                        <tr key={entry.id}>
                          <td className="py-2 px-3">{formatDateIN(entry.date)}</td>
                          <td className="py-2 px-3">{entry.description}</td>
                          <td className="py-2 px-3 text-right font-mono text-red-600 dark:text-red-400">
                            {entry.entryType === 'credit' ? formatINR(entry.amount, cur) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                            {entry.entryType === 'debit' ? formatINR(entry.amount, cur) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">
                            {formatINR(entry.balanceAfter, cur)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Supplier?"
        message={deleteTarget ? `Delete supplier "${deleteTarget.name}"?` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteSupplier(deleteTarget.id);
          notify('success', `Deleted supplier "${deleteTarget.name}".`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
