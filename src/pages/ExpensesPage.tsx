import React, { useMemo, useState } from 'react';
import { Download, Edit3, Eye, Plus, ReceiptIndianRupee, Search, Trash2, Upload } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Expense, ExpenseCategory, PaymentMethod } from '../types/models';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../utils/constants';
import { compressImageFile, formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel } from '../services/pdfService';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

const EMPTY_EXPENSE = {
  title: '',
  category: 'Rent' as ExpenseCategory,
  amount: 0,
  date: getTodayISO(),
  paymentMode: 'Cash' as PaymentMethod,
  description: '',
  receiptDataUrl: '',
};

export function ExpensesPage() {
  const { shop, expenses, saveExpense, deleteExpense, notify } = useApp();
  const cur = shop?.currency || '₹';

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_EXPENSE);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  const today = getTodayISO();
  const currentMonth = today.slice(0, 7);
  const currentYear = today.slice(0, 4);

  const summary = useMemo(() => {
    const monthly = round2(
      expenses.filter((e) => e.date.slice(0, 7) === currentMonth).reduce((s, e) => s + e.amount, 0)
    );
    const yearly = round2(
      expenses.filter((e) => e.date.slice(0, 4) === currentYear).reduce((s, e) => s + e.amount, 0)
    );
    const total = round2(expenses.reduce((s, e) => s + e.amount, 0));
    return { monthly, yearly, total };
  }, [expenses, currentMonth, currentYear]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      );
    });
  }, [expenses, search, catFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || Number(form.amount) <= 0) {
      notify('error', 'Enter a valid expense title and amount greater than zero.');
      return;
    }
    try {
      await saveExpense(
        {
          ...form,
          title: form.title.trim(),
          amount: round2(Number(form.amount)),
          description: form.description.trim(),
        },
        editingId || undefined
      );
      notify('success', `Expense "${form.title.trim()}" saved.`);
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save expense.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 tabular-nums">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">This Month Expenses</p>
          <p className="font-mono text-lg font-bold text-red-600 dark:text-red-400 mt-1.5">
            {formatINR(summary.monthly, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">This Year Expenses</p>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-1.5">
            {formatINR(summary.yearly, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">All-Time Expenses</p>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-1.5">
            {formatINR(summary.total, cur)}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expenses..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={expenses.length === 0}
            onClick={() => {
              exportRowsToExcel(
                expenses.map((e) => ({
                  Date: e.date,
                  Title: e.title,
                  Category: e.category,
                  Amount: e.amount,
                  PaymentMode: e.paymentMode,
                  Description: e.description,
                })),
                'Expenses',
                `SmartBillBook_Expenses_${today}`
              );
              notify('success', 'Exported expenses to Excel.');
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
              setForm({ ...EMPTY_EXPENSE, date: getTodayISO() });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ReceiptIndianRupee className="w-6 h-6" />}
          title="No expenses recorded"
          description="Track rent, electricity, staff salaries, transport, and packaging to calculate true Net Profit."
          actionLabel="Add First Expense"
          onAction={() => {
            setEditingId(null);
            setForm({ ...EMPTY_EXPENSE, date: getTodayISO() });
            setModalOpen(true);
          }}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                  <th className="py-3 px-4 text-left">Date</th>
                  <th className="py-3 px-4 text-left">Title</th>
                  <th className="py-3 px-4 text-left">Category</th>
                  <th className="py-3 px-4 text-left">Mode</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-xs text-slate-500">{formatDateIN(exp.date)}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-white">{exp.title}</p>
                      {exp.description && <p className="text-xs text-slate-500">{exp.description}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{exp.category}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{exp.paymentMode}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-red-600 dark:text-red-400">
                      {formatINR(exp.amount, cur)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {exp.receiptDataUrl && (
                          <button
                            type="button"
                            onClick={() => setReceiptPreview(exp.receiptDataUrl)}
                            title="View Receipt"
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(exp.id);
                            setForm({
                              title: exp.title,
                              category: exp.category,
                              amount: exp.amount,
                              date: exp.date,
                              paymentMode: exp.paymentMode,
                              description: exp.description,
                              receiptDataUrl: exp.receiptDataUrl,
                            });
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Expense' : 'Add Expense'} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Expense Title *</label>
              <input type="text" required placeholder="e.g., Shop Monthly Rent" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })} className={inputClass}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Amount ({cur}) *</label>
              <input type="number" min={0.01} step="any" required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Date</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Payment Mode</label>
              <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value as PaymentMethod })} className={inputClass}>
                {PAYMENT_METHODS.filter((m) => m !== 'Credit / Udhar').map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </div>

          <div>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              {form.receiptDataUrl ? 'Change Receipt Attachment' : 'Attach Receipt Photo (Optional)'}
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const url = await compressImageFile(file, 640, 0.75);
                    setForm((prev) => ({ ...prev, receiptDataUrl: url }));
                  } catch {
                    notify('error', 'Could not read receipt image.');
                  }
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              Save Expense
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!receiptPreview} onClose={() => setReceiptPreview(null)} title="Expense Receipt Attachment" size="md">
        {receiptPreview && <img src={receiptPreview} alt="Expense Receipt" className="w-full rounded-lg border border-slate-200 dark:border-slate-800" />}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Expense?"
        message={deleteTarget ? `Delete "${deleteTarget.title}" (${formatINR(deleteTarget.amount, cur)})?` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteExpense(deleteTarget.id);
          notify('success', 'Expense deleted.');
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
