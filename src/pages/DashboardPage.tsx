import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart2,
  BookOpen,
  FilePlus2,
  Package,
  PackagePlus,
  ReceiptIndianRupee,
  ShoppingCart,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../store/AppContext';
import { Invoice } from '../types/models';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { InvoicePreviewModal } from '../components/invoice/InvoicePreviewModal';

type SalesChartRange = 'daily' | 'weekly' | 'monthly' | 'yearly';

const PIE_COLORS = ['#2563EB', '#0F2342', '#16A34A', '#D97706', '#0EA5E9', '#64748B'];

export function DashboardPage() {
  const {
    shop,
    invoices,
    products,
    customers,
    suppliers,
    payments,
    expenses,
    returns,
    setActiveTab,
    setEditingInvoiceId,
    t,
    notify,
  } = useApp();

  const [chartRange, setChartRange] = useState<SalesChartRange>('daily');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const cur = shop?.currency || '₹';
  const today = getTodayISO();

  const stats = useMemo(() => {
    const activeSalesInvoices = invoices.filter(
      (i) => i.status === 'active' && (i.invoiceType === 'GST Tax Invoice' || i.invoiceType === 'Non-GST Bill')
    );
    const salesReturns = returns.filter((r) => r.returnType === 'sales_return');

    const todayInvoices = activeSalesInvoices.filter((i) => i.invoiceDate === today);
    const todayReturns = salesReturns.filter((r) => r.date === today);

    const calcGrossProfit = (invs: Invoice[]) =>
      round2(
        invs.reduce((sum, inv) => {
          const itemProfit = inv.items.reduce((pSum, item) => {
            const cost = round2(item.purchasePrice * item.quantity);
            return pSum + (item.taxableAmount - cost);
          }, 0);
          return sum + itemProfit - inv.invoiceDiscountAmount;
        }, 0)
      );

    const todaySalesRaw = round2(todayInvoices.reduce((s, i) => s + i.grandTotal, 0));
    const todayReturnVal = round2(todayReturns.reduce((s, r) => s + r.totalAmount, 0));
    const todaySales = round2(Math.max(0, todaySalesRaw - todayReturnVal));

    const totalSalesRaw = round2(activeSalesInvoices.reduce((s, i) => s + i.grandTotal, 0));
    const totalReturnVal = round2(salesReturns.reduce((s, r) => s + r.totalAmount, 0));
    const totalSales = round2(Math.max(0, totalSalesRaw - totalReturnVal));

    const todayExpenses = round2(expenses.filter((e) => e.date === today).reduce((s, e) => s + e.amount, 0));
    const totalExpenses = round2(expenses.reduce((s, e) => s + e.amount, 0));

    const todayProfit = round2(calcGrossProfit(todayInvoices) - todayExpenses);
    const totalProfit = round2(calcGrossProfit(activeSalesInvoices) - totalExpenses);

    const totalReceivable = round2(
      customers.reduce((s, c) => s + (c.currentBalance > 0 ? c.currentBalance : 0), 0)
    );
    const totalPayable = round2(
      suppliers.reduce((s, sup) => s + (sup.currentBalance > 0 ? sup.currentBalance : 0), 0)
    );
    const lowStockProducts = products.filter((p) => p.status === 'active' && p.currentStock <= p.minStock);

    return {
      todaySales,
      totalSales,
      todayProfit,
      totalProfit,
      totalBills: activeSalesInvoices.length,
      totalCustomers: customers.length,
      totalProducts: products.length,
      totalReceivable,
      totalPayable,
      lowStockProducts,
      activeSalesInvoices,
    };
  }, [invoices, returns, expenses, customers, suppliers, products, today]);

  // Sales chart series computed from real invoices
  const salesChartData = useMemo(() => {
    const active = stats.activeSalesInvoices;
    const now = new Date();

    if (chartRange === 'daily') {
      const days: { label: string; iso: string; sales: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        days.push({ label, iso, sales: 0 });
      }
      for (const inv of active) {
        const slot = days.find((d) => d.iso === inv.invoiceDate);
        if (slot) slot.sales = round2(slot.sales + inv.grandTotal);
      }
      return days;
    }

    if (chartRange === 'weekly') {
      const weeks: { label: string; start: Date; end: Date; sales: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const end = new Date(now);
        end.setDate(now.getDate() - i * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        weeks.push({
          label: `${start.getDate()}/${start.getMonth() + 1}–${end.getDate()}/${end.getMonth() + 1}`,
          start,
          end,
          sales: 0,
        });
      }
      for (const inv of active) {
        const invD = new Date(inv.invoiceDate + 'T00:00:00');
        for (const w of weeks) {
          if (invD >= new Date(w.start.toDateString()) && invD <= new Date(w.end.toDateString())) {
            w.sales = round2(w.sales + inv.grandTotal);
            break;
          }
        }
      }
      return weeks.map(({ label, sales }) => ({ label, sales }));
    }

    if (chartRange === 'monthly') {
      const months: { label: string; key: string; sales: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        months.push({ label, key, sales: 0 });
      }
      for (const inv of active) {
        const mKey = inv.invoiceDate.slice(0, 7);
        const slot = months.find((m) => m.key === mKey);
        if (slot) slot.sales = round2(slot.sales + inv.grandTotal);
      }
      return months;
    }

    // Yearly
    const years: { label: string; sales: number }[] = [];
    for (let i = 3; i >= 0; i--) {
      const yr = String(now.getFullYear() - i);
      years.push({ label: yr, sales: 0 });
    }
    for (const inv of active) {
      const yr = inv.invoiceDate.slice(0, 4);
      const slot = years.find((y) => y.label === yr);
      if (slot) slot.sales = round2(slot.sales + inv.grandTotal);
    }
    return years;
  }, [stats.activeSalesInvoices, chartRange]);

  const paymentMethodData = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of stats.activeSalesInvoices) {
      if (inv.paidAmount > 0) {
        map.set(inv.paymentMethod, round2((map.get(inv.paymentMethod) || 0) + inv.paidAmount));
      }
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [stats.activeSalesInvoices]);

  const topProductsData = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const inv of stats.activeSalesInvoices) {
      for (const item of inv.items) {
        const prev = map.get(item.productName) || { name: item.productName, qty: 0, revenue: 0 };
        prev.qty = round2(prev.qty + item.quantity);
        prev.revenue = round2(prev.revenue + item.total);
        map.set(item.productName, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [stats.activeSalesInvoices]);

  const summaryCards = [
    { label: t('todaySales'), value: formatINR(stats.todaySales, cur), accent: 'text-[#2563EB] dark:text-blue-400' },
    { label: t('totalSales'), value: formatINR(stats.totalSales, cur), accent: 'text-slate-900 dark:text-white' },
    {
      label: t('todayProfit'),
      value: formatINR(stats.todayProfit, cur),
      accent: stats.todayProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
    },
    {
      label: t('totalProfit'),
      value: formatINR(stats.totalProfit, cur),
      accent: stats.totalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
    },
    { label: t('totalBills'), value: String(stats.totalBills), accent: 'text-slate-900 dark:text-white' },
    { label: t('totalCustomers'), value: String(stats.totalCustomers), accent: 'text-slate-900 dark:text-white' },
    { label: t('totalProducts'), value: String(stats.totalProducts), accent: 'text-slate-900 dark:text-white' },
    { label: t('totalReceivable'), value: formatINR(stats.totalReceivable, cur), accent: 'text-amber-600 dark:text-amber-400' },
    { label: t('totalPayable'), value: formatINR(stats.totalPayable, cur), accent: 'text-red-600 dark:text-red-400' },
    {
      label: t('lowStock'),
      value: String(stats.lowStockProducts.length),
      accent: stats.lowStockProducts.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  const quickActions = [
    { label: t('createNewBill'), icon: FilePlus2, primary: true, onClick: () => { setEditingInvoiceId(null); setActiveTab('create-bill'); } },
    { label: t('addProduct'), icon: PackagePlus, onClick: () => setActiveTab('products') },
    { label: t('addCustomer'), icon: UserPlus, onClick: () => setActiveTab('customers') },
    { label: t('addPurchase'), icon: ShoppingCart, onClick: () => setActiveTab('purchases') },
    { label: t('receivePayment'), icon: Wallet, onClick: () => setActiveTab('udhar') },
    { label: t('addExpense'), icon: ReceiptIndianRupee, onClick: () => setActiveTab('expenses') },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Actions Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('quickActions')}
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {shop?.shopName} · {formatDateIN(today)}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  act.primary
                    ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                    : 'bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{act.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 10 Real-Time Summary KPI Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              {card.label}
            </span>
            <span className={`font-mono text-lg sm:text-xl font-bold tabular-nums mt-2 truncate ${card.accent}`}>
              {card.value}
            </span>
          </div>
        ))}
      </section>

      {/* Analytics Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sales Chart (Daily / Weekly / Monthly / Yearly) */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Sales Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Computed directly from saved active invoices
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              {(['daily', 'weekly', 'monthly', 'yearly'] as SalesChartRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-3 py-1.5 rounded-md font-medium capitalize transition-colors ${
                    chartRange === r
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(value) => [formatINR(Number(value ?? 0), cur), 'Sales']}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="sales" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment Method Breakdown */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Payment Methods
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Collected sales by mode</p>
          {paymentMethodData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-slate-400">
              <BarChart2 className="w-8 h-8 mb-2 opacity-60" />
              <p className="text-xs">No collected payments yet</p>
            </div>
          ) : (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentMethodData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {paymentMethodData.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(Number(v ?? 0), cur)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {paymentMethodData.slice(0, 5).map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {idx + 1}. {item.name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatINR(item.value, cur)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Top Selling Products + Low Stock Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Top Selling Products
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1"
            >
              Full Report
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {topProductsData.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Create your first invoice to see top-selling products here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2 text-left font-medium">Product</th>
                    <th className="py-2 text-right font-medium">Qty Sold</th>
                    <th className="py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
                  {topProductsData.map((p) => (
                    <tr key={p.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{p.name}</td>
                      <td className="py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">{p.qty}</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                        {formatINR(p.revenue, cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Low Stock Alerts */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              {t('lowStockAlerts')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('stock')}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Manage Stock
            </button>
          </div>
          {stats.lowStockProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {products.length === 0
                ? 'Add products to track stock alerts automatically.'
                : 'All active products are above their minimum stock threshold.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
              {stats.lowStockProducts.slice(0, 8).map((prod) => (
                <div key={prod.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{prod.name}</p>
                    <p className="text-xs text-slate-500">
                      Min: {prod.minStock} {prod.unit}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                      prod.currentStock <= 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {prod.currentStock} {prod.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Invoices & Recent Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t('recentInvoices')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('bill-history')}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              View All
            </button>
          </div>
          {invoices.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Package className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-500">No invoices created yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab('create-bill')}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                {t('createNewBill')}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2 text-left font-medium">Invoice</th>
                    <th className="py-2 text-left font-medium">Customer</th>
                    <th className="py-2 text-left font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
                  {invoices.slice(0, 6).map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => setPreviewInvoice(inv)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5">
                        <div className="font-mono text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">{formatDateIN(inv.invoiceDate)}</div>
                      </td>
                      <td className="py-2.5 text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                        {inv.customerName || 'Walk-in'}
                      </td>
                      <td className="py-2.5 text-xs font-medium">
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
                      <td className="py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                        {formatINR(inv.grandTotal, cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Payments / Transactions */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t('recentTransactions')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('udhar')}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Udhar Khata
            </button>
          </div>
          {payments.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-500">Payment receipts & payouts will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {payments.slice(0, 6).map((pay) => (
                <div key={pay.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{pay.partyName}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateIN(pay.date)} · {pay.paymentMethod}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                      pay.direction === 'in'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {pay.direction === 'in' ? '+' : '-'}
                    {formatINR(pay.amount, cur)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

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
