import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, MessageCircle, Printer, Share2 } from 'lucide-react';
import { Invoice, InvoiceTemplate, PrinterType, ShopProfile } from '../../types/models';
import { downloadInvoicePdf } from '../../services/pdfService';
import {
  buildInvoiceWhatsAppMessage,
  getWhatsAppHref,
  shareInvoicePdf,
  shareInvoiceViaWhatsApp,
} from '../../services/whatsappService';
import { INVOICE_TEMPLATES } from '../../utils/constants';
import { amountInWordsINR, formatDateIN, formatINR } from '../../utils/billingMath';
import { Modal } from '../common/UiPrimitives';

interface InvoicePreviewModalProps {
  open: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  shop: ShopProfile;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}

export function InvoicePreviewModal({
  open,
  onClose,
  invoice,
  shop,
  onNotify,
}: InvoicePreviewModalProps) {
  const [template, setTemplate] = useState<InvoiceTemplate>(
    invoice?.template || shop.defaultTemplate || 'modern'
  );
  const [printer, setPrinter] = useState<PrinterType>(shop.printerType || 'A4');
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open || !invoice) return null;

  const cur = shop.currency || '₹';
  const shopContact = shop.mobile || shop.whatsapp || '';
  const waMessage = buildInvoiceWhatsAppMessage(invoice, shop);
  const waLink = getWhatsAppHref(invoice.customerMobile, waMessage);
  const isThermal = printer === '58mm' || printer === '80mm';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waMessage);
      setCopied(true);
      onNotify('success', 'Invoice message copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('error', 'Unable to copy to clipboard.');
    }
  };

  const handleNativeShare = async () => {
    const res = await shareInvoicePdf({ ...invoice, template }, shop, printer);
    onNotify(res.shared ? 'success' : 'info', res.message);
  };

  const handleWhatsAppPdfShare = async () => {
    const res = await shareInvoiceViaWhatsApp({ ...invoice, template }, shop, printer);
    onNotify(res.shared ? 'success' : 'info', res.message);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${invoice.invoiceType} — ${invoice.invoiceNumber}`}
      subtitle={`Date: ${formatDateIN(invoice.invoiceDate)} · ${invoice.customerName || 'Walk-in Customer'}`}
      size="2xl"
    >
      <div className="space-y-4">
        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as InvoiceTemplate)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              aria-label="Select invoice template"
            >
              {INVOICE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  Template: {tpl.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              {(['A4', '80mm', '58mm'] as PrinterType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrinter(p)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                    printer === p
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                downloadInvoicePdf({ ...invoice, template }, shop, printer);
                onNotify('success', `Downloaded ${printer} PDF for ${invoice.invoiceNumber}.`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F2342] hover:bg-[#16335E] text-white transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Invoice
            </button>
            <button
              type="button"
              onClick={() => setShowSharePanel((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </button>
          </div>
        </div>

        {/* WhatsApp & Native PDF Share Panel */}
        {showSharePanel && (
          <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                Share Invoice PDF via WhatsApp {invoice.customerMobile ? `(${invoice.customerMobile})` : ''}
              </p>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Attaches PDF invoice file with pre-filled customer message.
              </span>
            </div>
            <pre className="text-xs whitespace-pre-wrap font-sans bg-white dark:bg-slate-900 p-3 rounded-lg border border-emerald-200/80 dark:border-emerald-900/80 text-slate-700 dark:text-slate-200">
              {waMessage}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleWhatsAppPdfShare()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send PDF on WhatsApp
              </button>
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-indigo-600 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share to Other Apps (PDF)
              </button>
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-600 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                WhatsApp Text Link
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
            </div>
          </div>
        )}

        {/* Live Rendered Invoice Preview (Printable!) */}
        <div className="bg-slate-100 dark:bg-slate-950 p-3 sm:p-5 rounded-xl overflow-x-auto">
          {isThermal || template === 'retail_receipt' ? (
            <div
              className={`mx-auto bg-white text-slate-900 p-4 rounded-lg shadow-sm font-mono ${
                printer === '58mm' ? 'w-[240px] text-[10px]' : 'w-[320px] text-[11px]'
              }`}
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                {shop.logoDataUrl && (
                  <img
                    src={shop.logoDataUrl}
                    alt={shop.shopName}
                    className="w-10 h-10 object-contain mx-auto mb-1"
                  />
                )}
                <p className="font-bold text-sm uppercase">{shop.shopName}</p>
                {shop.address && (
                  <p className="text-[10px] text-slate-600">
                    {[shop.address, shop.city, shop.state, shop.pinCode].filter(Boolean).join(', ')}
                  </p>
                )}
                {shopContact && <p className="text-[10px]">Ph: {shopContact}</p>}
                {shop.gstRegistered && shop.gstin && (
                  <p className="text-[10px] font-semibold">GSTIN: {shop.gstin}</p>
                )}
              </div>

              <div className="border-b border-dashed border-slate-400 pb-2 mb-2 space-y-0.5">
                <p className="font-bold text-center uppercase">{invoice.invoiceType}</p>
                <div className="flex justify-between">
                  <span>Bill: {invoice.invoiceNumber}</span>
                  <span>{formatDateIN(invoice.invoiceDate)}</span>
                </div>
                <p>Customer: {invoice.customerName || 'Walk-in Customer'}</p>
                {invoice.customerMobile && <p>Mob: {invoice.customerMobile}</p>}
                {invoice.customerAddress && <p className="text-[10px] text-slate-600">Addr: {invoice.customerAddress}</p>}
              </div>

              <table className="w-full mb-2">
                <thead>
                  <tr className="border-b border-dashed border-slate-400">
                    <th className="text-left py-1">Item</th>
                    <th className="text-right py-1">Qty</th>
                    <th className="text-right py-1">Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item) => (
                    <tr key={item.id} className="border-b border-dotted border-slate-200">
                      <td className="py-1 pr-1">
                        <div className="font-semibold">{item.productName}</div>
                        <div className="text-[9px] text-slate-500">
                          @{item.price.toFixed(2)} {item.gstRate > 0 ? `+${item.gstRate}%` : ''}
                        </div>
                      </td>
                      <td className="text-right align-top py-1 tabular-nums">{item.quantity}</td>
                      <td className="text-right align-top py-1 tabular-nums font-semibold">
                        {item.total.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-dashed border-slate-400 pt-2 space-y-0.5 tabular-nums">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatINR(invoice.subtotal, cur)}</span>
                </div>
                {invoice.itemDiscountTotal + invoice.invoiceDiscountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>-{formatINR(invoice.itemDiscountTotal + invoice.invoiceDiscountAmount, cur)}</span>
                  </div>
                )}
                {invoice.cgstTotal > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>CGST</span>
                      <span>{formatINR(invoice.cgstTotal, cur)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>SGST</span>
                      <span>{formatINR(invoice.sgstTotal, cur)}</span>
                    </div>
                  </>
                )}
                {invoice.igstTotal > 0 && (
                  <div className="flex justify-between">
                    <span>IGST</span>
                    <span>{formatINR(invoice.igstTotal, cur)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm border-t border-dashed border-slate-400 pt-1.5 mt-1">
                  <span>TOTAL</span>
                  <span>{formatINR(invoice.grandTotal, cur)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Paid ({invoice.paymentMethod})</span>
                  <span>{formatINR(invoice.paidAmount, cur)}</span>
                </div>
                <div className={`flex justify-between ${invoice.dueAmount > 0 ? 'font-bold' : ''}`}>
                  <span>Remaining Due</span>
                  <span>{formatINR(invoice.dueAmount, cur)}</span>
                </div>
              </div>

              {invoice.notes && (
                <div className="mt-2 pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-700">
                  <p className="font-bold uppercase">Notes:</p>
                  <p className="whitespace-pre-line">{invoice.notes}</p>
                </div>
              )}

              <p className="text-center text-[10px] text-slate-600 mt-3 pt-2 border-t border-dashed border-slate-400">
                {shop.thankYouMessage || 'Thank you for shopping with us!'}
              </p>
            </div>
          ) : (
            <div
              className={`mx-auto max-w-[794px] bg-white text-slate-900 rounded-lg shadow-sm overflow-hidden ${
                template === 'classic' ? 'border-2 border-slate-800' : 'border border-slate-200'
              }`}
            >
              {/* Invoice Header */}
              <div
                className={`px-6 py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  template === 'modern' || template === 'gst_tax'
                    ? 'bg-[#0F2342] text-white'
                    : template === 'classic'
                    ? 'bg-slate-100 text-slate-900 border-b-2 border-slate-800'
                    : 'bg-white text-slate-900 border-b border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  {shop.logoDataUrl && (
                    <img
                      src={shop.logoDataUrl}
                      alt={shop.shopName}
                      className="w-14 h-14 rounded-lg object-cover bg-white p-0.5 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="font-display text-xl font-bold tracking-tight">{shop.shopName}</h3>
                    <p
                      className={`text-xs mt-0.5 ${
                        template === 'modern' || template === 'gst_tax' ? 'text-blue-100' : 'text-slate-600'
                      }`}
                    >
                      {[shop.address, shop.city, shop.state, shop.pinCode].filter(Boolean).join(', ')}
                    </p>
                    <p
                      className={`text-xs mt-0.5 ${
                        template === 'modern' || template === 'gst_tax' ? 'text-blue-100' : 'text-slate-600'
                      }`}
                    >
                      {[
                        shopContact ? `Mob: ${shopContact}` : '',
                        shop.email ? shop.email : '',
                        shop.gstRegistered && shop.gstin ? `GSTIN: ${shop.gstin}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <p className="font-display text-sm font-bold uppercase tracking-wider">
                    {invoice.invoiceType}
                  </p>
                  <p className="font-mono text-sm font-semibold mt-1">{invoice.invoiceNumber}</p>
                  <p
                    className={`text-xs mt-0.5 ${
                      template === 'modern' || template === 'gst_tax' ? 'text-blue-200' : 'text-slate-500'
                    }`}
                  >
                    {formatDateIN(invoice.invoiceDate)} {invoice.invoiceTime}
                  </p>
                </div>
              </div>

              {/* Cancelled Watermark Bar */}
              {invoice.status === 'cancelled' && (
                <div className="bg-red-600 text-white text-center py-1.5 text-xs font-bold tracking-widest uppercase">
                  Cancelled Invoice
                </div>
              )}

              {/* Party & Meta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200 text-xs">
                <div>
                  <p className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">Bill To</p>
                  <p className="font-bold text-sm text-slate-900 mt-0.5">
                    {invoice.customerName || 'Walk-in Customer'}
                  </p>
                  {invoice.customerAddress && <p className="text-slate-600 mt-0.5">{invoice.customerAddress}</p>}
                  <p className="text-slate-600 mt-0.5">
                    {[
                      invoice.customerMobile ? `Mob: ${invoice.customerMobile}` : '',
                      invoice.customerGstin ? `GSTIN: ${invoice.customerGstin}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="sm:text-right space-y-0.5">
                  <p>
                    <span className="text-slate-500">Place of Supply:</span>{' '}
                    <span className="font-medium">{invoice.placeOfSupply || shop.state || 'Local'}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Payment Mode:</span>{' '}
                    <span className="font-medium">{invoice.paymentMethod}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Status:</span>{' '}
                    <span className="font-bold uppercase">{invoice.paymentStatus}</span>
                  </p>
                  {invoice.gstEnabled && (
                    <p>
                      <span className="text-slate-500">Tax Regime:</span>{' '}
                      <span className="font-medium">
                        {invoice.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* Item Table */}
              <div className="px-6 py-4 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-200 text-slate-600">
                      <th className="py-2 text-left w-8">#</th>
                      <th className="py-2 text-left">Item Description</th>
                      {invoice.gstEnabled && <th className="py-2 text-left">HSN</th>}
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Selling Price</th>
                      <th className="py-2 text-right">Disc</th>
                      {invoice.gstEnabled && <th className="py-2 text-right">Taxable</th>}
                      {invoice.gstEnabled && <th className="py-2 text-right">GST</th>}
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {invoice.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="py-2.5 text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 font-medium text-slate-900">{item.productName}</td>
                        {invoice.gstEnabled && <td className="py-2.5 font-mono text-slate-600">{item.hsnCode || '—'}</td>}
                        <td className="py-2.5 text-right">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 text-right">{formatINR(item.price, cur)}</td>
                        <td className="py-2.5 text-right text-slate-500">
                          {item.discountAmount > 0 ? formatINR(item.discountAmount, cur) : '—'}
                        </td>
                        {invoice.gstEnabled && (
                          <td className="py-2.5 text-right">{formatINR(item.taxableAmount, cur)}</td>
                        )}
                        {invoice.gstEnabled && (
                          <td className="py-2.5 text-right">
                            {item.gstRate}% ({formatINR(item.cgst + item.sgst + item.igst, cur)})
                          </td>
                        )}
                        <td className="py-2.5 text-right font-semibold">{formatINR(item.total, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Words */}
              <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-6">
                <div className="sm:col-span-7 space-y-3">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                      Amount in Words
                    </p>
                    <p className="text-xs font-semibold text-slate-900 mt-0.5">
                      {amountInWordsINR(invoice.grandTotal)}
                    </p>
                  </div>
                  {invoice.notes && invoice.notes.trim() && (
                    <div>
                      <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                        Invoice Notes
                      </p>
                      <p className="text-xs text-slate-700 whitespace-pre-line mt-0.5 leading-relaxed">
                        {invoice.notes}
                      </p>
                    </div>
                  )}
                  {shop.termsAndConditions && (
                    <div>
                      <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                        Terms & Conditions
                      </p>
                      <p className="text-[11px] text-slate-600 whitespace-pre-line mt-0.5 leading-relaxed">
                        {shop.termsAndConditions}
                      </p>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-5 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Subtotal</span>
                    <span>{formatINR(invoice.subtotal, cur)}</span>
                  </div>
                  {invoice.itemDiscountTotal > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Item Discount</span>
                      <span>- {formatINR(invoice.itemDiscountTotal, cur)}</span>
                    </div>
                  )}
                  {invoice.invoiceDiscountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Invoice Discount</span>
                      <span>- {formatINR(invoice.invoiceDiscountAmount, cur)}</span>
                    </div>
                  )}
                  {invoice.gstEnabled && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Taxable Value</span>
                        <span>{formatINR(invoice.taxableTotal, cur)}</span>
                      </div>
                      {invoice.isInterState ? (
                        <div className="flex justify-between">
                          <span className="text-slate-600">IGST</span>
                          <span>{formatINR(invoice.igstTotal, cur)}</span>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span className="text-slate-600">CGST</span>
                            <span>{formatINR(invoice.cgstTotal, cur)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">SGST</span>
                            <span>{formatINR(invoice.sgstTotal, cur)}</span>
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {invoice.extraCharges > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">{invoice.extraChargesLabel || 'Extra Charges'}</span>
                      <span>{formatINR(invoice.extraCharges, cur)}</span>
                    </div>
                  )}
                  {invoice.roundOff !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Round Off</span>
                      <span>{invoice.roundOff > 0 ? `+${invoice.roundOff.toFixed(2)}` : invoice.roundOff.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-2 mt-1 border-t-2 border-slate-800 text-sm font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span>{formatINR(invoice.grandTotal, cur)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Paid ({invoice.paymentMethod})</span>
                    <span>{formatINR(invoice.paidAmount, cur)}</span>
                  </div>
                  <div className="flex justify-between text-red-700 font-semibold">
                    <span>Remaining Due</span>
                    <span>{formatINR(invoice.dueAmount, cur)}</span>
                  </div>
                </div>
              </div>

              {/* Footer Signature */}
              <div className="px-6 py-4 border-t border-slate-200 flex items-end justify-between text-xs">
                <p className="text-slate-500">{shop.thankYouMessage}</p>
                <div className="text-right">
                  {shop.signatureDataUrl && (
                    <img
                      src={shop.signatureDataUrl}
                      alt="Authorized Signature"
                      className="h-10 object-contain ml-auto mb-1"
                    />
                  )}
                  <div className="border-t border-slate-400 pt-1 min-w-[140px]">
                    <p className="font-semibold text-slate-900">For {shop.shopName}</p>
                    <p className="text-[10px] text-slate-500">Authorized Signatory</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
