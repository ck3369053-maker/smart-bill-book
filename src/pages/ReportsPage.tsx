import React, { useMemo, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel, exportTableToPdf } from '../services/pdfService';

type ReportKind =
  | 'sales'
  | 'pnl'
  | 'purchase'
  | 'customer_outstanding'
  | 'supplier_outstanding'
  | 'expenses'
  | 'payments'
  | 'stock'
  | 'top_products'
  | 'best_customers'
  | 'returns';

type DateScope = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

export function ReportsPage() {
  const {
    shop,
    invoices,
    purchases,
    customers,
    suppliers,
    products,
    expenses,
    payments,
    returns,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const today = getTodayISO();

  const [reportKind, setReportKind] = useState<ReportKind>('pnl');
  const [dateScope, setDateScope] = useState<DateScope>('month');
  const [fromDate, setFromDate] = useState(today.slice(0, 8) + '01');
  const [toDate, setToDate] = useState(today);

  const inDateRange = (dateStr: string) => {
    if (dateScope === 'all') return true;
    if (dateScope === 'today') return dateStr === today;
    if (dateScope === 'month') return dateStr.slice(0, 7) === today.slice(0, 7);
    if (dateScope === 'year') return dateStr.slice(0, 4) === today.slice(0, 4);
    if (dateScope === 'week') {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return dateStr >= iso && dateStr <= today;
    }
    if (fromDate && dateStr < fromDate) return false;
    if (toDate && dateStr > toDate) return false;
    return true;
  };

  const activeInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status === 'active' &&
          (i.invoiceType === 'GST Tax Invoice' || i.invoiceType === 'Non-GST Bill') &&
          inDateRange(i.invoiceDate)
      ),
    [invoices, dateScope, fromDate, toDate]
  );

  const activePurchases = useMemo(
    () => purchases.filter((p) => p.status === 'active' && inDateRange(p.purchaseDate)),
    [purchases, dateScope, fromDate, toDate]
  );

  const scopedExpenses = useMemo(
    () => expenses.filter((e) => inDateRange(e.date)),
    [expenses, dateScope, fromDate, toDate]
  );

  const scopedPayments = useMemo(
    () => payments.filter((p) => inDateRange(p.date)),
    [payments, dateScope, fromDate, toDate]
  );

  const scopedReturns = useMemo(
    () => returns.filter((r) => inDateRange(r.date)),
    [returns, dateScope, fromDate, toDate]
  );

  // Accurate Profit & Loss separating Gross Profit vs Net Profit
  const pnl = useMemo(() => {
    const grossSalesTaxable = round2(activeInvoices.reduce((s, i) => s + i.taxableTotal, 0));
    const grossSalesTotal = round2(activeInvoices.reduce((s, i) => s + i.grandTotal, 0));
    const totalDiscounts = round2(
      activeInvoices.reduce((s, i) => s + i.itemDiscountTotal + i.invoiceDiscountAmount, 0)
    );
    const salesReturnsTaxable = round2(
      scopedReturns.filter((r) => r.returnType === 'sales_return').reduce((s, r) => s + r.taxableAmount, 0)
    );
    const netRevenue = round2(Math.max(0, grossSalesTaxable - salesReturnsTaxable));

    const cogsGross = round2(
      activeInvoices.reduce(
        (s, inv) => s + inv.items.reduce((is, item) => is + round2(item.purchasePrice * item.quantity), 0),
        0
      )
    );
    const returnCostOffset = round2(
      scopedReturns
        .filter((r) => r.returnType === 'sales_return')
        .reduce(
          (s, r) =>
            s +
            r.items.reduce((is, ri) => {
              const p = products.find((prod) => prod.id === ri.productId);
              return is + round2((p?.purchasePrice || 0) * ri.quantity);
            }, 0),
          0
        )
    );
    const cogs = round2(Math.max(0, cogsGross - returnCostOffset));
    const grossProfit = round2(netRevenue - cogs);
    const totalExpenses = round2(scopedExpenses.reduce((s, e) => s + e.amount, 0));
    const netProfit = round2(grossProfit - totalExpenses);

    return {
      grossSalesTotal,
      grossSalesTaxable,
      totalDiscounts,
      salesReturnsTaxable,
      netRevenue,
      cogs,
      grossProfit,
      totalExpenses,
      netProfit,
    };
  }, [activeInvoices, scopedReturns, scopedExpenses, products]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
    for (const inv of activeInvoices) {
      for (const item of inv.items) {
        const entry = map.get(item.productName) || { name: item.productName, qty: 0, revenue: 0, profit: 0 };
        entry.qty = round2(entry.qty + item.quantity);
        entry.revenue = round2(entry.revenue + item.total);
        entry.profit = round2(entry.profit + (item.taxableAmount - item.purchasePrice * item.quantity));
        map.set(item.productName, entry);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [activeInvoices]);

  const bestCustomers = useMemo(() => {
    const map = new Map<string, { name: string; bills: number; total: number; due: number }>();
    for (const inv of activeInvoices) {
      const key = inv.customerId || inv.customerName;
      const entry = map.get(key) || { name: inv.customerName || 'Walk-in', bills: 0, total: 0, due: 0 };
      entry.bills += 1;
      entry.total = round2(entry.total + inv.grandTotal);
      entry.due = round2(entry.due + inv.dueAmount);
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [activeInvoices]);

  const REPORT_TABS: { id: ReportKind; label: string }[] = [
    { id: 'pnl', label: 'Profit & Loss' },
    { id: 'sales', label: 'Sales' },
    { id: 'purchase', label: 'Purchases' },
    { id: 'top_products', label: 'Top Products' },
    { id: 'best_customers', label: 'Best Customers' },
    { id: 'customer_outstanding', label: 'Customer Due' },
    { id: 'supplier_outstanding', label: 'Supplier Due' },
    { id: 'payments', label: 'Payments' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'stock', label: 'Stock & Low Stock' },
    { id: 'returns', label: 'Returns' },
  ];

  const handleExportCurrent = (format: 'pdf' | 'excel') => {
    const title = `${shop?.shopName || 'SMART BILL BOOK'} — ${REPORT_TABS.find((r) => r.id === reportKind)?.label} Report`;
    const subtitle = `Period: ${dateScope.toUpperCase()} | Generated: ${formatDateIN(today)}`;
    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (reportKind === 'pnl') {
      headers = ['Metric', 'Amount'];
      rows = [
        ['Gross Sales (Incl. GST)', pnl.grossSalesTotal],
        ['Taxable Sales', pnl.grossSalesTaxable],
        ['Sales Discounts Given', pnl.totalDiscounts],
        ['Less: Sales Returns (Taxable)', pnl.salesReturnsTaxable],
        ['Net Revenue (Excl. GST)', pnl.netRevenue],
        ['Less: Cost of Goods Sold (COGS)', pnl.cogs],
        ['GROSS PROFIT', pnl.grossProfit],
        ['Less: Operating Expenses', pnl.totalExpenses],
        ['NET PROFIT', pnl.netProfit],
      ];
    } else if (reportKind === 'sales') {
      headers = ['Invoice #', 'Date', 'Customer', 'Taxable', 'GST', 'Grand Total', 'Paid', 'Due'];
      rows = activeInvoices.map((i) => [i.invoiceNumber, i.invoiceDate, i.customerName, i.taxableTotal, i.totalGst, i.grandTotal, i.paidAmount, i.dueAmount]);
    } else if (reportKind === 'purchase') {
      headers = ['Purchase #', 'Date', 'Supplier', 'Taxable', 'Tax', 'Total', 'Paid', 'Due'];
      rows = activePurchases.map((p) => [p.purchaseNumber, p.purchaseDate, p.supplierName, p.taxableTotal, p.totalTax, p.totalAmount, p.paidAmount, p.dueAmount]);
    } else if (reportKind === 'top_products') {
      headers = ['Product', 'Qty Sold', 'Revenue', 'Est. Gross Profit'];
      rows = topProducts.map((p) => [p.name, p.qty, p.revenue, p.profit]);
    } else if (reportKind === 'best_customers') {
      headers = ['Customer', 'Bills', 'Total Spend', 'Pending Due'];
      rows = bestCustomers.map((c) => [c.name, c.bills, c.total, c.due]);
    } else if (reportKind === 'customer_outstanding') {
      headers = ['Customer', 'Mobile', 'Outstanding Receivable'];
      rows = customers.filter((c) => c.currentBalance > 0).map((c) => [c.name, c.mobile, c.currentBalance]);
    } else if (reportKind === 'supplier_outstanding') {
      headers = ['Supplier', 'Mobile', 'Pending Payable'];
      rows = suppliers.filter((s) => s.currentBalance > 0).map((s) => [s.name, s.mobile, s.currentBalance]);
    } else if (reportKind === 'payments') {
      headers = ['Date', 'Receipt #', 'Party', 'Direction', 'Mode', 'Amount'];
      rows = scopedPayments.map((p) => [p.date, p.receiptNumber, p.partyName, p.direction, p.paymentMethod, p.amount]);
    } else if (reportKind === 'expenses') {
      headers = ['Date', 'Title', 'Category', 'Mode', 'Amount'];
      rows = scopedExpenses.map((e) => [e.date, e.title, e.category, e.paymentMode, e.amount]);
    } else if (reportKind === 'stock') {
      headers = ['Product', 'Category', 'Stock', 'Min Stock', 'Cost Valuation'];
      rows = products.map((p) => [p.name, p.category, p.currentStock, p.minStock, round2(p.currentStock * p.purchasePrice)]);
    } else {
      headers = ['Note #', 'Type', 'Original #', 'Party', 'Date', 'Amount'];
      rows = scopedReturns.map((r) => [r.noteNumber, r.returnType, r.originalNumber, r.partyName, r.date, r.totalAmount]);
    }

    if (format === 'pdf') {
      exportTableToPdf(title, subtitle, headers, rows, `SmartBillBook_${reportKind}_${today}`);
      notify('success', 'Report exported as PDF.');
    } else {
      const objects = rows.map((r) => {
        const obj: Record<string, string | number> = {};
        headers.forEach((h, idx) => (obj[h] = r[idx]));
        return obj;
      });
      exportRowsToExcel(objects, reportKind, `SmartBillBook_${reportKind}_${today}`);
      notify('success', 'Report exported as Excel.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Date Scope & Export Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
            {(['today', 'week', 'month', 'year', 'all', 'custom'] as DateScope[]).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setDateScope(sc)}
                className={`px-2.5 py-1.5 rounded-md font-medium capitalize transition-colors ${
                  dateScope === sc
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
          {dateScope === 'custom' && (
            <div className="flex items-center gap-2">
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <span className="text-xs text-slate-500">to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportCurrent('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F2342] text-white hover:bg-[#16335E]"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => handleExportCurrent('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 no-print">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setReportKind(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              reportKind === tab.id
                ? 'bg-[#2563EB] text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active Report Content */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        {reportKind === 'pnl' && (
          <div className="space-y-5 max-w-2xl">
            <div>
              <h2 className="font-display text-base font-bold">Profit & Loss Statement</h2>
              <p className="text-xs text-slate-500">
                Gross Profit uses actual sale taxable revenue minus item purchase cost (COGS) & returns. Net Profit subtracts operating expenses.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm tabular-nums">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Gross Billed Sales (incl. GST)</span>
                <span className="font-mono">{formatINR(pnl.grossSalesTotal, cur)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Taxable Sales Revenue</span>
                <span className="font-mono">{formatINR(pnl.grossSalesTaxable, cur)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-amber-600 dark:text-amber-400">
                <span>Less: Sales Returns (Taxable)</span>
                <span className="font-mono">- {formatINR(pnl.salesReturnsTaxable, cur)}</span>
              </div>
              <div className="py-2.5 flex justify-between font-semibold">
                <span>Net Taxable Revenue</span>
                <span className="font-mono">{formatINR(pnl.netRevenue, cur)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Less: Cost of Goods Sold (Purchase Cost)</span>
                <span className="font-mono">- {formatINR(pnl.cogs, cur)}</span>
              </div>
              <div className="py-3 flex justify-between font-bold text-base bg-slate-50 dark:bg-slate-800/50 px-3 rounded-lg">
                <span>Gross Profit</span>
                <span className={`font-mono ${pnl.grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}`}>
                  {formatINR(pnl.grossProfit, cur)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between text-red-600 dark:text-red-400">
                <span>Less: Operating Expenses</span>
                <span className="font-mono">- {formatINR(pnl.totalExpenses, cur)}</span>
              </div>
              <div className="py-3.5 flex justify-between font-bold text-lg border-t-2 border-slate-900 dark:border-slate-200">
                <span>Net Profit</span>
                <span className={`font-mono ${pnl.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {formatINR(pnl.netProfit, cur)}
                </span>
              </div>
            </div>
          </div>
        )}

        {reportKind === 'sales' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Invoice #</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Taxable</th>
                  <th className="py-2 text-right">GST</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="py-2 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 font-mono text-xs font-semibold">{inv.invoiceNumber}</td>
                    <td className="py-2.5 text-xs text-slate-500">{formatDateIN(inv.invoiceDate)}</td>
                    <td className="py-2.5">{inv.customerName}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(inv.taxableTotal, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(inv.totalGst, cur)}</td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(inv.grandTotal, cur)}</td>
                    <td className="py-2.5 text-right font-mono text-red-600 dark:text-red-400">{formatINR(inv.dueAmount, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'purchase' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Purchase #</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Supplier</th>
                  <th className="py-2 text-right">Taxable</th>
                  <th className="py-2 text-right">Tax</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activePurchases.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 font-mono text-xs font-semibold">{p.purchaseNumber}</td>
                    <td className="py-2.5 text-xs text-slate-500">{formatDateIN(p.purchaseDate)}</td>
                    <td className="py-2.5">{p.supplierName}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(p.taxableTotal, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(p.totalTax, cur)}</td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(p.totalAmount, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'top_products' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-right">Qty Sold</th>
                  <th className="py-2 text-right">Total Revenue</th>
                  <th className="py-2 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topProducts.map((p) => (
                  <tr key={p.name}>
                    <td className="py-2.5 font-medium">{p.name}</td>
                    <td className="py-2.5 text-right font-mono">{p.qty}</td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(p.revenue, cur)}</td>
                    <td className="py-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {formatINR(p.profit, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'best_customers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-right">Bills</th>
                  <th className="py-2 text-right">Total Spend</th>
                  <th className="py-2 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bestCustomers.map((c) => (
                  <tr key={c.name}>
                    <td className="py-2.5 font-medium">{c.name}</td>
                    <td className="py-2.5 text-right font-mono">{c.bills}</td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(c.total, cur)}</td>
                    <td className="py-2.5 text-right font-mono text-red-600 dark:text-red-400">{formatINR(c.due, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'customer_outstanding' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Customer</th>
                  <th className="py-2 text-left">Mobile</th>
                  <th className="py-2 text-right">Outstanding Receivable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customers
                  .filter((c) => c.currentBalance > 0)
                  .sort((a, b) => b.currentBalance - a.currentBalance)
                  .map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-medium">{c.name}</td>
                      <td className="py-2.5 text-xs text-slate-500">{c.mobile || '—'}</td>
                      <td className="py-2.5 text-right font-mono font-bold text-red-600 dark:text-red-400">
                        {formatINR(c.currentBalance, cur)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'supplier_outstanding' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Supplier</th>
                  <th className="py-2 text-left">Mobile</th>
                  <th className="py-2 text-right">Pending Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suppliers
                  .filter((s) => s.currentBalance > 0)
                  .sort((a, b) => b.currentBalance - a.currentBalance)
                  .map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 font-medium">{s.name}</td>
                      <td className="py-2.5 text-xs text-slate-500">{s.mobile || '—'}</td>
                      <td className="py-2.5 text-right font-mono font-bold text-red-600 dark:text-red-400">
                        {formatINR(s.currentBalance, cur)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'payments' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Party</th>
                  <th className="py-2 text-left">Mode</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {scopedPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 text-xs text-slate-500">{formatDateIN(p.date)}</td>
                    <td className="py-2.5 font-medium">{p.partyName}</td>
                    <td className="py-2.5 text-xs">{p.paymentMethod}</td>
                    <td className={`py-2.5 text-right font-mono font-semibold ${p.direction === 'in' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {p.direction === 'in' ? '+' : '-'}{formatINR(p.amount, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'expenses' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Title</th>
                  <th className="py-2 text-left">Category</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {scopedExpenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 text-xs text-slate-500">{formatDateIN(e.date)}</td>
                    <td className="py-2.5 font-medium">{e.title}</td>
                    <td className="py-2.5 text-xs">{e.category}</td>
                    <td className="py-2.5 text-right font-mono font-semibold text-red-600 dark:text-red-400">
                      {formatINR(e.amount, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'stock' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-right">Stock</th>
                  <th className="py-2 text-right">Min</th>
                  <th className="py-2 text-right">Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 font-medium">{p.name}</td>
                    <td className={`py-2.5 text-right font-mono font-bold ${p.currentStock <= p.minStock ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {p.currentStock} {p.unit}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500">{p.minStock}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(Math.max(0, p.currentStock) * p.purchasePrice, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportKind === 'returns' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 text-left">Note #</th>
                  <th className="py-2 text-left">Type</th>
                  <th className="py-2 text-left">Party</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {scopedReturns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-mono text-xs font-semibold">{r.noteNumber}</td>
                    <td className="py-2.5 text-xs uppercase">{r.returnType.replace('_', ' ')}</td>
                    <td className="py-2.5">{r.partyName}</td>
                    <td className="py-2.5 text-xs text-slate-500">{formatDateIN(r.date)}</td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(r.totalAmount, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
