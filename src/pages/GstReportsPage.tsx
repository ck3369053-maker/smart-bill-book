import React, { useMemo, useState } from 'react';
import { Download, FileText, Info } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateIN, formatINR, getTodayISO, round2 } from '../utils/billingMath';
import { exportRowsToExcel, exportTableToPdf } from '../services/pdfService';

export function GstReportsPage() {
  const { shop, invoices, purchases, returns, notify } = useApp();
  const cur = shop?.currency || '₹';
  const today = getTodayISO();

  const [fromDate, setFromDate] = useState(today.slice(0, 8) + '01');
  const [toDate, setToDate] = useState(today);
  const [view, setView] = useState<'summary' | 'hsn' | 'rates' | 'sales_tax' | 'purchase_tax'>('summary');

  const gstInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status === 'active' &&
          i.gstEnabled &&
          i.invoiceDate >= fromDate &&
          i.invoiceDate <= toDate
      ),
    [invoices, fromDate, toDate]
  );

  const gstPurchases = useMemo(
    () =>
      purchases.filter(
        (p) => p.status === 'active' && p.purchaseDate >= fromDate && p.purchaseDate <= toDate
      ),
    [purchases, fromDate, toDate]
  );

  const salesReturns = useMemo(
    () =>
      returns.filter(
        (r) => r.returnType === 'sales_return' && r.date >= fromDate && r.date <= toDate
      ),
    [returns, fromDate, toDate]
  );

  const summary = useMemo(() => {
    const taxableSales = round2(
      gstInvoices.reduce((s, i) => s + i.taxableTotal, 0) -
        salesReturns.reduce((s, r) => s + r.taxableAmount, 0)
    );
    const outCgst = round2(
      gstInvoices.reduce((s, i) => s + i.cgstTotal, 0) -
        salesReturns.reduce((s, r) => s + r.cgstAmount, 0)
    );
    const outSgst = round2(
      gstInvoices.reduce((s, i) => s + i.sgstTotal, 0) -
        salesReturns.reduce((s, r) => s + r.sgstAmount, 0)
    );
    const outIgst = round2(
      gstInvoices.reduce((s, i) => s + i.igstTotal, 0) -
        salesReturns.reduce((s, r) => s + r.igstAmount, 0)
    );
    const totalOutputGst = round2(outCgst + outSgst + outIgst);

    const taxablePurchases = round2(gstPurchases.reduce((s, p) => s + p.taxableTotal, 0));
    const inCgst = round2(gstPurchases.reduce((s, p) => s + p.cgstTotal, 0));
    const inSgst = round2(gstPurchases.reduce((s, p) => s + p.sgstTotal, 0));
    const inIgst = round2(gstPurchases.reduce((s, p) => s + p.igstTotal, 0));
    const totalInputGst = round2(inCgst + inSgst + inIgst);
    const netGstPayable = round2(totalOutputGst - totalInputGst);

    return {
      taxableSales,
      outCgst,
      outSgst,
      outIgst,
      totalOutputGst,
      taxablePurchases,
      inCgst,
      inSgst,
      inIgst,
      totalInputGst,
      netGstPayable,
    };
  }, [gstInvoices, gstPurchases, salesReturns]);

  const hsnSummary = useMemo(() => {
    const map = new Map<
      string,
      { hsn: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; totalTax: number }
    >();
    for (const inv of gstInvoices) {
      for (const item of inv.items) {
        const key = item.hsnCode || 'UNSPECIFIED';
        const row = map.get(key) || { hsn: key, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 };
        row.qty = round2(row.qty + item.quantity);
        row.taxable = round2(row.taxable + item.taxableAmount);
        row.cgst = round2(row.cgst + item.cgst);
        row.sgst = round2(row.sgst + item.sgst);
        row.igst = round2(row.igst + item.igst);
        row.totalTax = round2(row.cgst + row.sgst + row.igst);
        map.set(key, row);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.taxable - a.taxable);
  }, [gstInvoices]);

  const rateSummary = useMemo(() => {
    const map = new Map<
      number,
      { rate: number; taxable: number; cgst: number; sgst: number; igst: number; totalTax: number }
    >();
    for (const inv of gstInvoices) {
      for (const item of inv.items) {
        const row = map.get(item.gstRate) || {
          rate: item.gstRate,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
        row.taxable = round2(row.taxable + item.taxableAmount);
        row.cgst = round2(row.cgst + item.cgst);
        row.sgst = round2(row.sgst + item.sgst);
        row.igst = round2(row.igst + item.igst);
        row.totalTax = round2(row.cgst + row.sgst + row.igst);
        map.set(item.gstRate, row);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.rate - b.rate);
  }, [gstInvoices]);

  const handleExportExcel = () => {
    if (view === 'hsn') {
      exportRowsToExcel(hsnSummary, 'HSN_Summary', `GST_HSN_${fromDate}_to_${toDate}`);
    } else if (view === 'rates') {
      exportRowsToExcel(rateSummary, 'GST_Rates', `GST_Rates_${fromDate}_to_${toDate}`);
    } else if (view === 'purchase_tax') {
      exportRowsToExcel(
        gstPurchases.map((p) => ({
          Date: p.purchaseDate,
          BillNo: p.purchaseNumber,
          Supplier: p.supplierName,
          GSTIN: p.supplierGstin,
          Taxable: p.taxableTotal,
          CGST: p.cgstTotal,
          SGST: p.sgstTotal,
          IGST: p.igstTotal,
          Total: p.totalAmount,
        })),
        'PurchaseTax',
        `GST_Purchases_${fromDate}_to_${toDate}`
      );
    } else {
      exportRowsToExcel(
        gstInvoices.map((i) => ({
          Date: i.invoiceDate,
          InvoiceNo: i.invoiceNumber,
          Customer: i.customerName,
          CustomerGSTIN: i.customerGstin,
          PlaceOfSupply: i.placeOfSupply,
          Taxable: i.taxableTotal,
          CGST: i.cgstTotal,
          SGST: i.sgstTotal,
          IGST: i.igstTotal,
          GrandTotal: i.grandTotal,
        })),
        'SalesTax',
        `GST_Sales_${fromDate}_to_${toDate}`
      );
    }
    notify('success', 'GST reconciliation data exported to Excel.');
  };

  const handleExportPdf = () => {
    exportTableToPdf(
      `GST Reconciliation Summary — ${shop?.shopName || ''}`,
      `GSTIN: ${shop?.gstin || 'Not Registered'} | Period: ${formatDateIN(fromDate)} to ${formatDateIN(toDate)}`,
      ['Component', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
      [
        ['Output Tax (Sales)', summary.taxableSales, summary.outCgst, summary.outSgst, summary.outIgst, summary.totalOutputGst],
        ['Input Tax Credit (Purchases)', summary.taxablePurchases, summary.inCgst, summary.inSgst, summary.inIgst, summary.totalInputGst],
        ['Net GST Payable', '-', round2(summary.outCgst - summary.inCgst), round2(summary.outSgst - summary.inSgst), round2(summary.outIgst - summary.inIgst), summary.netGstPayable],
      ],
      `GST_Summary_${fromDate}_to_${toDate}`
    );
    notify('success', 'GST Summary PDF downloaded.');
  };

  return (
    <div className="space-y-5">
      {/* Header & GSTIN Info */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            GSTIN:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {shop?.gstRegistered && shop.gstin ? shop.gstin : 'Unregistered / Not Set'}
            </strong>{' '}
            · State: <strong className="text-slate-800 dark:text-slate-200">{shop?.state || '—'}</strong>
          </p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1">
            <Info className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            Export these reconciliation reports for filing GSTR-1 / GSTR-3B on the official GST portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <span className="text-xs text-slate-500">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F2342] text-white"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* GST KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 tabular-nums">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Taxable Sales</p>
          <p className="font-mono text-base font-bold mt-1.5">{formatINR(summary.taxableSales, cur)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Output CGST</p>
          <p className="font-mono text-base font-bold mt-1.5">{formatINR(summary.outCgst, cur)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Output SGST</p>
          <p className="font-mono text-base font-bold mt-1.5">{formatINR(summary.outSgst, cur)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Output IGST</p>
          <p className="font-mono text-base font-bold mt-1.5">{formatINR(summary.outIgst, cur)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Input ITC (Purchases)</p>
          <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1.5">
            {formatINR(summary.totalInputGst, cur)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net GST Payable</p>
          <p className="font-mono text-base font-bold text-[#2563EB] dark:text-blue-400 mt-1.5">
            {formatINR(summary.netGstPayable, cur)}
          </p>
        </div>
      </div>

      {/* GST Sub-views */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'summary', label: 'GST Summary' },
          { id: 'hsn', label: 'HSN-Wise Summary' },
          { id: 'rates', label: 'GST Rate-Wise' },
          { id: 'sales_tax', label: `Sales Tax Register (${gstInvoices.length})` },
          { id: 'purchase_tax', label: `Purchase Tax Register (${gstPurchases.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id as typeof view)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              view === tab.id
                ? 'bg-[#2563EB] text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-x-auto">
        {view === 'summary' && (
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left">GST Component</th>
                <th className="py-2 text-right">Taxable Value</th>
                <th className="py-2 text-right">CGST</th>
                <th className="py-2 text-right">SGST</th>
                <th className="py-2 text-right">IGST</th>
                <th className="py-2 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr>
                <td className="py-3 font-medium">Output GST (Sales - Returns)</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.taxableSales, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.outCgst, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.outSgst, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.outIgst, cur)}</td>
                <td className="py-3 text-right font-mono font-semibold">{formatINR(summary.totalOutputGst, cur)}</td>
              </tr>
              <tr>
                <td className="py-3 font-medium">Input Tax Credit (Purchases)</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.taxablePurchases, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.inCgst, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.inSgst, cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(summary.inIgst, cur)}</td>
                <td className="py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatINR(summary.totalInputGst, cur)}
                </td>
              </tr>
              <tr className="font-bold bg-slate-50 dark:bg-slate-800/60">
                <td className="py-3">Net GST Payable / (Credit)</td>
                <td className="py-3 text-right font-mono">—</td>
                <td className="py-3 text-right font-mono">{formatINR(round2(summary.outCgst - summary.inCgst), cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(round2(summary.outSgst - summary.inSgst), cur)}</td>
                <td className="py-3 text-right font-mono">{formatINR(round2(summary.outIgst - summary.inIgst), cur)}</td>
                <td className="py-3 text-right font-mono text-[#2563EB] dark:text-blue-400">
                  {formatINR(summary.netGstPayable, cur)}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {view === 'hsn' && (
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left">HSN / SAC</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Taxable Value</th>
                <th className="py-2 text-right">CGST</th>
                <th className="py-2 text-right">SGST</th>
                <th className="py-2 text-right">IGST</th>
                <th className="py-2 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {hsnSummary.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    No GST invoices in selected date range.
                  </td>
                </tr>
              ) : (
                hsnSummary.map((h) => (
                  <tr key={h.hsn}>
                    <td className="py-2.5 font-mono font-semibold">{h.hsn}</td>
                    <td className="py-2.5 text-right font-mono">{h.qty}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(h.taxable, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(h.cgst, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(h.sgst, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(h.igst, cur)}</td>
                    <td className="py-2.5 text-right font-mono font-bold">{formatINR(h.totalTax, cur)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {view === 'rates' && (
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left">GST Slab</th>
                <th className="py-2 text-right">Taxable Value</th>
                <th className="py-2 text-right">CGST</th>
                <th className="py-2 text-right">SGST</th>
                <th className="py-2 text-right">IGST</th>
                <th className="py-2 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rateSummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    No GST invoices in selected date range.
                  </td>
                </tr>
              ) : (
                rateSummary.map((r) => (
                  <tr key={r.rate}>
                    <td className="py-2.5 font-mono font-semibold">{r.rate}% GST</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(r.taxable, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(r.cgst, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(r.sgst, cur)}</td>
                    <td className="py-2.5 text-right font-mono">{formatINR(r.igst, cur)}</td>
                    <td className="py-2.5 text-right font-mono font-bold">{formatINR(r.totalTax, cur)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {view === 'sales_tax' && (
          <table className="w-full text-xs sm:text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left">Invoice #</th>
                <th className="py-2 text-left">Date</th>
                <th className="py-2 text-left">Customer / GSTIN</th>
                <th className="py-2 text-right">Taxable</th>
                <th className="py-2 text-right">CGST</th>
                <th className="py-2 text-right">SGST</th>
                <th className="py-2 text-right">IGST</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {gstInvoices.map((i) => (
                <tr key={i.id}>
                  <td className="py-2.5 font-mono font-semibold">{i.invoiceNumber}</td>
                  <td className="py-2.5 text-slate-500">{formatDateIN(i.invoiceDate)}</td>
                  <td className="py-2.5">
                    <div>{i.customerName}</div>
                    {i.customerGstin && <div className="font-mono text-[11px] text-slate-400">{i.customerGstin}</div>}
                  </td>
                  <td className="py-2.5 text-right font-mono">{formatINR(i.taxableTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(i.cgstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(i.sgstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(i.igstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono font-semibold">{formatINR(i.grandTotal, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {view === 'purchase_tax' && (
          <table className="w-full text-xs sm:text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2 text-left">Purchase #</th>
                <th className="py-2 text-left">Date</th>
                <th className="py-2 text-left">Supplier / GSTIN</th>
                <th className="py-2 text-right">Taxable</th>
                <th className="py-2 text-right">CGST</th>
                <th className="py-2 text-right">SGST</th>
                <th className="py-2 text-right">IGST</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {gstPurchases.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 font-mono font-semibold">{p.purchaseNumber}</td>
                  <td className="py-2.5 text-slate-500">{formatDateIN(p.purchaseDate)}</td>
                  <td className="py-2.5">
                    <div>{p.supplierName}</div>
                    {p.supplierGstin && <div className="font-mono text-[11px] text-slate-400">{p.supplierGstin}</div>}
                  </td>
                  <td className="py-2.5 text-right font-mono">{formatINR(p.taxableTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(p.cgstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(p.sgstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono">{formatINR(p.igstTotal, cur)}</td>
                  <td className="py-2.5 text-right font-mono font-semibold">{formatINR(p.totalAmount, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
