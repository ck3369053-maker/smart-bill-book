import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Invoice, PaymentRecord, PrinterType, Purchase, ShopProfile } from '../types/models';
import { amountInWordsINR, formatDateIN, formatIndianNumber } from '../utils/billingMath';
import { runWithAdSuppression } from './adMobBridge';

function pdfMoney(val: number): string {
  return `Rs. ${formatIndianNumber(val, 2)}`;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.includes('image/png')) return 'PNG';
  if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return 'JPEG';
  return 'WEBP';
}

function tryAddDataUrlImage(
  doc: jsPDF,
  dataUrl: string,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  const primary = detectImageFormat(dataUrl);
  const formats: ('PNG' | 'JPEG' | 'WEBP')[] = [primary, 'PNG', 'JPEG', 'WEBP'];
  const tried = new Set<string>();
  for (const fmt of formats) {
    if (tried.has(fmt)) continue;
    tried.add(fmt);
    try {
      doc.addImage(dataUrl, fmt, x, y, w, h);
      return true;
    } catch {
      // Try next supported jsPDF image format
    }
  }
  return false;
}

/** Generate clean A4 or Thermal (80mm / 58mm) Invoice PDF (Selling Price only; Purchase Price is never rendered) */
export function buildInvoicePdf(
  invoice: Invoice,
  shop: ShopProfile,
  printerOverride?: PrinterType
): jsPDF {
  const printer = printerOverride || shop.printerType || 'A4';
  const shopContact = shop.mobile || shop.whatsapp || '';

  if (printer === '58mm' || printer === '80mm') {
    const widthMm = printer === '58mm' ? 58 : 80;
    const extraNotesHeight = invoice.notes ? 14 : 0;
    const extraAddrHeight = invoice.customerAddress ? 8 : 0;
    const extraLogoHeight = shop.logoDataUrl ? 14 : 0;
    const estHeight = Math.max(
      145,
      108 + invoice.items.length * 10.5 + extraNotesHeight + extraAddrHeight + extraLogoHeight
    );
    const doc = new jsPDF({ unit: 'mm', format: [widthMm, estHeight] });
    const margin = 3;
    const usable = widthMm - margin * 2;
    let y = 5;

    if (shop.logoDataUrl && tryAddDataUrlImage(doc, shop.logoDataUrl, (widthMm - 11) / 2, y, 11, 11)) {
      y += 13.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(printer === '58mm' ? 9 : 11);
    doc.text(shop.shopName.toUpperCase(), widthMm / 2, y, { align: 'center' });
    y += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const shopAddr = [shop.address, shop.city, shop.state, shop.pinCode].filter(Boolean).join(', ');
    if (shopAddr) {
      const lines = doc.splitTextToSize(shopAddr, usable);
      doc.text(lines, widthMm / 2, y, { align: 'center' });
      y += lines.length * 3.2;
    }
    if (shopContact) {
      doc.text(`Ph: ${shopContact}`, widthMm / 2, y, { align: 'center' });
      y += 3.2;
    }
    if (shop.gstRegistered && shop.gstin) {
      doc.text(`GSTIN: ${shop.gstin}`, widthMm / 2, y, { align: 'center' });
      y += 3.5;
    }

    doc.line(margin, y, widthMm - margin, y);
    y += 3.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(invoice.invoiceType, widthMm / 2, y, { align: 'center' });
    y += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Bill: ${invoice.invoiceNumber}`, margin, y);
    doc.text(formatDateIN(invoice.invoiceDate), widthMm - margin, y, { align: 'right' });
    y += 3.5;
    doc.text(`Customer: ${invoice.customerName || 'Walk-in Customer'}`, margin, y);
    y += 3.5;
    if (invoice.customerMobile) {
      doc.text(`Mob: ${invoice.customerMobile}`, margin, y);
      y += 3.5;
    }
    if (invoice.customerAddress) {
      const custAddrLines = doc.splitTextToSize(`Addr: ${invoice.customerAddress}`, usable);
      doc.text(custAddrLines, margin, y);
      y += custAddrLines.length * 3.2;
    }

    doc.line(margin, y, widthMm - margin, y);
    y += 3.5;

    doc.setFont('helvetica', 'bold');
    doc.text('Item', margin, y);
    doc.text('Qty', widthMm * 0.56, y, { align: 'right' });
    doc.text('Amt', widthMm - margin, y, { align: 'right' });
    y += 3;
    doc.line(margin, y, widthMm - margin, y);
    y += 3.5;

    doc.setFont('helvetica', 'normal');
    for (const item of invoice.items) {
      const nameLines = doc.splitTextToSize(item.productName, usable * 0.52);
      doc.text(nameLines, margin, y);
      doc.text(`${item.quantity}`, widthMm * 0.56, y, { align: 'right' });
      doc.text(formatIndianNumber(item.total, 2), widthMm - margin, y, { align: 'right' });
      y += Math.max(4, nameLines.length * 3.2);
      doc.setFontSize(6);
      doc.text(
        `@${formatIndianNumber(item.price, 2)}${item.discountAmount > 0 ? ` -${formatIndianNumber(item.discountAmount, 2)}` : ''}${item.gstRate > 0 ? ` +${item.gstRate}% GST` : ''}`,
        margin,
        y - 1
      );
      doc.setFontSize(7);
      y += 2.5;
    }

    doc.line(margin, y, widthMm - margin, y);
    y += 3.5;

    const addRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(bold ? 8.5 : 7);
      doc.text(label, margin, y);
      doc.text(val, widthMm - margin, y, { align: 'right' });
      y += bold ? 4.2 : 3.4;
    };

    addRow('Subtotal', formatIndianNumber(invoice.subtotal, 2));
    if (invoice.itemDiscountTotal + invoice.invoiceDiscountAmount > 0) {
      addRow('Discount', `-${formatIndianNumber(invoice.itemDiscountTotal + invoice.invoiceDiscountAmount, 2)}`);
    }
    if (invoice.cgstTotal > 0) {
      addRow('CGST', formatIndianNumber(invoice.cgstTotal, 2));
      addRow('SGST', formatIndianNumber(invoice.sgstTotal, 2));
    }
    if (invoice.igstTotal > 0) {
      addRow('IGST', formatIndianNumber(invoice.igstTotal, 2));
    }
    if (invoice.extraCharges > 0) {
      addRow(invoice.extraChargesLabel || 'Extra', formatIndianNumber(invoice.extraCharges, 2));
    }
    addRow('GRAND TOTAL', pdfMoney(invoice.grandTotal), true);
    addRow(`Paid (${invoice.paymentMethod})`, pdfMoney(invoice.paidAmount));
    addRow('Remaining Due', pdfMoney(invoice.dueAmount), invoice.dueAmount > 0);

    if (invoice.notes) {
      y += 1.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.text('Notes:', margin, y);
      y += 3;
      doc.setFont('helvetica', 'normal');
      const noteLines = doc.splitTextToSize(invoice.notes, usable);
      doc.text(noteLines, margin, y);
      y += noteLines.length * 3;
    }

    y += 2;
    doc.line(margin, y, widthMm - margin, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(shop.thankYouMessage || 'Thank you for shopping with us!', widthMm / 2, y, {
      align: 'center',
      maxWidth: usable,
    });
    return doc;
  }

  // Standard A4 PDF tailored by selected template
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 14;
  const tpl = invoice.template || shop.defaultTemplate || 'modern';

  const primaryRgb: [number, number, number] =
    tpl === 'classic'
      ? [30, 41, 59]
      : tpl === 'minimal'
      ? [15, 23, 42]
      : tpl === 'gst_tax'
      ? [22, 51, 94]
      : [15, 35, 66];

  const accentRgb: [number, number, number] =
    tpl === 'minimal' ? [71, 85, 105] : [37, 99, 235];

  // Header band
  if (tpl === 'modern' || tpl === 'gst_tax') {
    doc.setFillColor(...primaryRgb);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setTextColor(255, 255, 255);
  } else {
    doc.setDrawColor(...primaryRgb);
    doc.setLineWidth(0.5);
    doc.line(margin, 32, pageWidth - margin, 32);
    doc.setTextColor(15, 23, 42);
  }

  let leftX = margin;
  if (shop.logoDataUrl && tryAddDataUrlImage(doc, shop.logoDataUrl, margin, 6, 20, 20)) {
    leftX = margin + 24;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(shop.shopName, leftX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addressLine = [shop.address, shop.city, shop.state, shop.pinCode].filter(Boolean).join(', ');
  if (addressLine) doc.text(addressLine.slice(0, 85), leftX, 19);
  const contactLine = [
    shopContact ? `Mob: ${shopContact}` : '',
    shop.email ? `Email: ${shop.email}` : '',
    shop.gstRegistered && shop.gstin ? `GSTIN: ${shop.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) doc.text(contactLine, leftX, 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(invoice.invoiceType.toUpperCase(), pageWidth - margin, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Invoice #: ${invoice.invoiceNumber}`, pageWidth - margin, 19.5, { align: 'right' });
  doc.text(`Date: ${formatDateIN(invoice.invoiceDate)} ${invoice.invoiceTime || ''}`, pageWidth - margin, 24.5, {
    align: 'right',
  });

  // Reset to dark text
  doc.setTextColor(15, 23, 42);
  let y = 42;

  // Customer & Meta box (dynamically sized for multi-line customer addresses)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const custAddrLines = invoice.customerAddress
    ? doc.splitTextToSize(invoice.customerAddress, pageWidth / 2 - margin - 6)
    : [];
  const metaBoxHeight = Math.max(25, 19 + custAddrLines.length * 4);

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, pageWidth - margin * 2, metaBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', margin + 4, y + 6);
  doc.text('INVOICE DETAILS', pageWidth / 2 + 6, y + 6);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(invoice.customerName || 'Walk-in Customer', margin + 4, y + 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let custY = y + 16;
  if (custAddrLines.length > 0) {
    doc.text(custAddrLines, margin + 4, custY);
    custY += custAddrLines.length * 4;
  }
  const custMeta = [
    invoice.customerMobile ? `Mob: ${invoice.customerMobile}` : '',
    invoice.customerGstin ? `GSTIN: ${invoice.customerGstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (custMeta) doc.text(custMeta, margin + 4, custY);

  doc.text(`Place of Supply: ${invoice.placeOfSupply || shop.state || 'Local'}`, pageWidth / 2 + 6, y + 11.5);
  doc.text(`Payment Method: ${invoice.paymentMethod}`, pageWidth / 2 + 6, y + 16.5);
  doc.text(
    `Status: ${invoice.status === 'cancelled' ? 'CANCELLED' : invoice.paymentStatus.toUpperCase()}`,
    pageWidth / 2 + 6,
    y + 21.5
  );

  y += metaBoxHeight + 6;

  // Item table (Selling Price only — Purchase Price is never shown on customer invoices)
  const headCols = invoice.gstEnabled
    ? ['#', 'Product / Description', 'HSN', 'Qty', 'Selling Price', 'Disc', 'Taxable', 'GST %', 'Tax Amt', 'Amount']
    : ['#', 'Product / Description', 'Qty', 'Unit', 'Selling Price', 'Disc', 'Amount'];

  const bodyRows = invoice.items.map((item, idx) => {
    const taxAmt = item.cgst + item.sgst + item.igst;
    if (invoice.gstEnabled) {
      return [
        String(idx + 1),
        item.productName,
        item.hsnCode || '-',
        `${item.quantity} ${item.unit}`,
        formatIndianNumber(item.price, 2),
        item.discountAmount > 0 ? formatIndianNumber(item.discountAmount, 2) : '-',
        formatIndianNumber(item.taxableAmount, 2),
        `${item.gstRate}%`,
        formatIndianNumber(taxAmt, 2),
        formatIndianNumber(item.total, 2),
      ];
    }
    return [
      String(idx + 1),
      item.productName,
      String(item.quantity),
      item.unit,
      formatIndianNumber(item.price, 2),
      item.discountAmount > 0 ? formatIndianNumber(item.discountAmount, 2) : '-',
      formatIndianNumber(item.total, 2),
    ];
  });

  autoTable(doc, {
    startY: y,
    head: [headCols],
    body: bodyRows,
    margin: { left: margin, right: margin },
    styles: { fontSize: 8, cellPadding: 2.4, textColor: [15, 23, 42] },
    headStyles: { fillColor: primaryRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: invoice.gstEnabled
      ? {
          0: { halign: 'center', cellWidth: 8 },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
          8: { halign: 'right' },
          9: { halign: 'right', fontStyle: 'bold' },
        }
      : {
          0: { halign: 'center', cellWidth: 10 },
          2: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right', fontStyle: 'bold' },
        },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let finalY = ((doc as any).lastAutoTable?.finalY || y + 30) + 6;
  if (finalY > 225) {
    doc.addPage();
    finalY = 20;
  }

  // Left: Amount in words & Terms
  const leftWidth = 104;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS', margin, finalY + 4);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const wordLines = doc.splitTextToSize(amountInWordsINR(invoice.grandTotal), leftWidth);
  doc.text(wordLines, margin, finalY + 9);

  let termsY = finalY + 9 + wordLines.length * 4.5 + 4;
  if (invoice.notes && invoice.notes.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('INVOICE NOTES', margin, termsY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const nLines = doc.splitTextToSize(invoice.notes.trim(), leftWidth);
    doc.text(nLines, margin, termsY + 4.5);
    termsY += 4.5 + nLines.length * 3.8 + 3;
  }
  if (shop.termsAndConditions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('TERMS & CONDITIONS', margin, termsY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    const tLines = doc.splitTextToSize(shop.termsAndConditions, leftWidth);
    doc.text(tLines, margin, termsY + 4.5);
    termsY += 4.5 + tLines.length * 3.5;
  }

  // Right: Totals summary
  const sumX = margin + leftWidth + 8;
  const sumW = pageWidth - margin - sumX;
  let sy = finalY;

  const drawSumRow = (label: string, val: string, highlight = false) => {
    if (highlight) {
      doc.setFillColor(...accentRgb);
      doc.rect(sumX, sy - 4, sumW, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(label, sumX + 3, sy + 1.2);
      doc.text(val, sumX + sumW - 3, sy + 1.2, { align: 'right' });
      doc.setTextColor(15, 23, 42);
      sy += 9;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(label, sumX + 2, sy);
      doc.text(val, sumX + sumW - 2, sy, { align: 'right' });
      sy += 5.2;
    }
  };

  drawSumRow('Subtotal', pdfMoney(invoice.subtotal));
  if (invoice.itemDiscountTotal > 0) drawSumRow('Item Discount', `- ${pdfMoney(invoice.itemDiscountTotal)}`);
  if (invoice.invoiceDiscountAmount > 0) drawSumRow('Invoice Discount', `- ${pdfMoney(invoice.invoiceDiscountAmount)}`);
  if (invoice.gstEnabled) {
    drawSumRow('Taxable Amount', pdfMoney(invoice.taxableTotal));
    if (invoice.isInterState) {
      drawSumRow('IGST', pdfMoney(invoice.igstTotal));
    } else {
      drawSumRow('CGST', pdfMoney(invoice.cgstTotal));
      drawSumRow('SGST', pdfMoney(invoice.sgstTotal));
    }
  }
  if (invoice.extraCharges > 0) {
    drawSumRow(invoice.extraChargesLabel || 'Extra Charges', pdfMoney(invoice.extraCharges));
  }
  if (invoice.roundOff !== 0) {
    drawSumRow('Round Off', `${invoice.roundOff > 0 ? '+' : ''}${formatIndianNumber(invoice.roundOff, 2)}`);
  }
  sy += 2;
  drawSumRow('Grand Total', pdfMoney(invoice.grandTotal), true);
  drawSumRow(`Paid (${invoice.paymentMethod})`, pdfMoney(invoice.paidAmount));
  drawSumRow('Remaining Due', pdfMoney(invoice.dueAmount));

  // Signature block
  const sigY = Math.max(termsY, sy) + 12;
  if (sigY < 270) {
    if (shop.signatureDataUrl) {
      tryAddDataUrlImage(doc, shop.signatureDataUrl, pageWidth - margin - 38, sigY - 12, 34, 12);
    }
    doc.setDrawColor(148, 163, 184);
    doc.line(pageWidth - margin - 46, sigY + 2, pageWidth - margin, sigY + 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`For ${shop.shopName}`, pageWidth - margin, sigY + 7, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Authorized Signatory', pageWidth - margin, sigY + 11, { align: 'right' });

    if (shop.thankYouMessage) {
      doc.text(shop.thankYouMessage, margin, sigY + 11);
    }
  }

  return doc;
}

export function downloadInvoicePdf(invoice: Invoice, shop: ShopProfile, printer?: PrinterType): void {
  runWithAdSuppression('pdf_invoice', () => {
    const doc = buildInvoicePdf(invoice, shop, printer);
    doc.save(`${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
  });
}

export function downloadPurchasePdf(purchase: Purchase, shop: ShopProfile): void {
  runWithAdSuppression('pdf_purchase', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const margin = 14;
  doc.setFillColor(15, 35, 66);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(shop.shopName, margin, 12);
  doc.setFontSize(11);
  doc.text('PURCHASE VOUCHER', 210 - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Bill #: ${purchase.purchaseNumber} | Date: ${formatDateIN(purchase.purchaseDate)}`, 210 - margin, 19, {
    align: 'right',
  });
  doc.text(`Supplier: ${purchase.supplierName}${purchase.supplierGstin ? ` (${purchase.supplierGstin})` : ''}`, margin, 19);

  autoTable(doc, {
    startY: 36,
    head: [['#', 'Product', 'Qty', 'Rate', 'Disc', 'Taxable', 'GST %', 'Tax', 'Total']],
    body: purchase.items.map((i, idx) => [
      String(idx + 1),
      i.productName,
      `${i.quantity} ${i.unit}`,
      formatIndianNumber(i.rate, 2),
      formatIndianNumber(i.discountAmount, 2),
      formatIndianNumber(i.taxableAmount, 2),
      `${i.gstRate}%`,
      formatIndianNumber(i.taxAmount, 2),
      formatIndianNumber(i.total, 2),
    ]),
    headStyles: { fillColor: [15, 35, 66] },
    styles: { fontSize: 8.5 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const y = ((doc as any).lastAutoTable?.finalY || 90) + 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Total Amount: ${pdfMoney(purchase.totalAmount)}`, 210 - margin, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Paid: ${pdfMoney(purchase.paidAmount)} | Due: ${pdfMoney(purchase.dueAmount)}`, 210 - margin, y + 6, {
    align: 'right',
  });

  doc.save(`Purchase_${purchase.purchaseNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
  });
}

export function downloadPaymentReceiptPdf(payment: PaymentRecord, shop: ShopProfile): void {
  runWithAdSuppression('pdf_receipt', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  const margin = 12;
  doc.setFillColor(15, 35, 66);
  doc.rect(0, 0, 148, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(shop.shopName, margin, 11);
  doc.setFontSize(10);
  doc.text('PAYMENT RECEIPT', 148 - margin, 11, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Receipt #: ${payment.receiptNumber || payment.id}`, margin, 19);
  doc.text(`Date: ${formatDateIN(payment.date)}`, 148 - margin, 19, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  let y = 38;
  const rows: [string, string][] = [
    [payment.direction === 'in' ? 'Received From' : 'Paid To', payment.partyName],
    ['Payment Type', payment.paymentType.toUpperCase()],
    ['Payment Mode', payment.paymentMethod],
    ['Amount', pdfMoney(payment.amount)],
    ['Amount in Words', amountInWordsINR(payment.amount)],
    ['Reference', payment.referenceNumber || 'Account Balance'],
    ['Notes', payment.notes || '-'],
  ];

  autoTable(doc, {
    startY: y,
    body: rows,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42, fillColor: [248, 250, 252] } },
    margin: { left: margin, right: margin },
  });

  doc.save(`Receipt_${(payment.receiptNumber || payment.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
  });
}

export function exportTableToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string
): void {
  runWithAdSuppression('pdf_report', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: headers.length > 7 ? 'landscape' : 'portrait' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 35, 66);
  doc.text(title, 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, 22);

  autoTable(doc, {
    startY: 28,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c))),
    headStyles: { fillColor: [15, 35, 66] },
    styles: { fontSize: 8 },
  });

  doc.save(`${filename}.pdf`);
  });
}

export function exportRowsToExcel(rows: Record<string, unknown>[], sheetName: string, filename: string): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}
