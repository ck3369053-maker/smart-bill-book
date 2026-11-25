import { Customer, Invoice, PaymentRecord, PrinterType, ShopProfile } from '../types/models';
import { formatDateIN, formatINR } from '../utils/billingMath';
import { runWithAdSuppression } from './adMobBridge';
import { buildInvoicePdf } from './pdfService';

interface AndroidShareBridge {
  isNativeShareAvailable?: () => boolean;
  sharePdf?: (base64Pdf: string, fileName: string, subject: string, message: string) => boolean;
  sharePdfToWhatsApp?: (
    base64Pdf: string,
    fileName: string,
    phoneNumber: string,
    subject: string,
    message: string
  ) => boolean;
}

declare global {
  interface Window {
    SmartBillBookShare?: AndroidShareBridge;
  }
}

export function isNativeAndroidShareAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.SmartBillBookShare;
  return Boolean(bridge && typeof bridge.sharePdf === 'function');
}

export function cleanWhatsAppPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildInvoiceWhatsAppMessage(invoice: Invoice, shop: ShopProfile): string {
  const cur = shop.currency || '₹';
  const customerGreeting = invoice.customerName && invoice.customerName !== 'Walk-in Customer'
    ? `Dear ${invoice.customerName},`
    : 'Dear Customer,';
  return [
    customerGreeting,
    '',
    `Thank you for shopping with ${shop.shopName}.`,
    '',
    `Invoice Number: ${invoice.invoiceNumber}`,
    `Invoice Date: ${formatDateIN(invoice.invoiceDate)}`,
    `Total Amount: ${formatINR(invoice.grandTotal, cur)}`,
    `Paid Amount: ${formatINR(invoice.paidAmount, cur)}`,
    `Remaining Due: ${formatINR(invoice.dueAmount, cur)}`,
    '',
    'Please find your PDF invoice attached.',
    '',
    'Thank you for your business!',
    shop.shopName,
  ].join('\n');
}

export function buildPaymentReminderMessage(customer: Customer, shop: ShopProfile): string {
  const cur = shop.currency || '₹';
  return [
    `Dear ${customer.name},`,
    '',
    `This is a gentle reminder from ${shop.shopName} regarding your pending Udhar / credit balance of ${formatINR(customer.currentBalance, cur)}.`,
    '',
    'Kindly clear the balance at your earliest convenience. Please ignore if already paid.',
    '',
    'Thank you,',
    shop.shopName,
    shop.mobile ? `Contact: ${shop.mobile}` : '',
  ]
    .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
    .join('\n');
}

export function buildPaymentReceiptMessage(payment: PaymentRecord, shop: ShopProfile): string {
  const cur = shop.currency || '₹';
  return [
    `Dear ${payment.partyName},`,
    '',
    `We have received your payment of ${formatINR(payment.amount, cur)} via ${payment.paymentMethod} on ${formatDateIN(payment.date)}.`,
    `Receipt No: ${payment.receiptNumber || payment.id}`,
    '',
    'Thank you for your prompt payment!',
    shop.shopName,
  ].join('\n');
}

export function buildCustomerStatementMessage(
  customer: Customer,
  totalPurchase: number,
  totalPaid: number,
  shop: ShopProfile
): string {
  const cur = shop.currency || '₹';
  return [
    `Account Statement — ${shop.shopName}`,
    `Customer: ${customer.name}`,
    `Total Purchases: ${formatINR(totalPurchase, cur)}`,
    `Total Paid: ${formatINR(totalPaid, cur)}`,
    `Current Outstanding Balance: ${formatINR(customer.currentBalance, cur)}`,
    '',
    `Thank you for your business — ${shop.shopName}`,
  ].join('\n');
}

export function getWhatsAppHref(phone: string, message: string): string {
  const cleaned = cleanWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return cleaned ? `https://wa.me/${cleaned}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function getInvoicePdfFileName(invoice: Invoice): string {
  const safeNo = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Invoice';
  return `${safeNo}.pdf`;
}

function extractBase64FromDataUri(dataUri: string): string {
  const marker = 'base64,';
  const idx = dataUri.indexOf(marker);
  return idx >= 0 ? dataUri.slice(idx + marker.length) : dataUri;
}

/**
 * Share the generated PDF invoice file via:
 * 1) Android Native Sharesheet (FileProvider content:// PDF attachment)
 * 2) Web Share API with real PDF File (mobile browsers)
 * 3) Clean PDF download fallback on desktop browsers without file sharing
 */
export async function shareInvoicePdf(
  invoice: Invoice,
  shop: ShopProfile,
  printer?: PrinterType
): Promise<{ shared: boolean; message: string }> {
  const fileName = getInvoicePdfFileName(invoice);
  const subject = `Invoice ${invoice.invoiceNumber} — ${shop.shopName}`;
  const text = buildInvoiceWhatsAppMessage(invoice, shop);

  return runWithAdSuppression('share_invoice_pdf', async () => {
    const doc = buildInvoicePdf(invoice, shop, printer);

    // 1. Android Native Sharesheet (attaches actual PDF file via FileProvider)
    const bridge = typeof window !== 'undefined' ? window.SmartBillBookShare : undefined;
    if (bridge && typeof bridge.sharePdf === 'function') {
      const base64Pdf = extractBase64FromDataUri(doc.output('datauristring'));
      const ok = bridge.sharePdf(base64Pdf, fileName, subject, text);
      if (ok) {
        return { shared: true, message: `Opened Share menu with ${fileName} attached.` };
      }
    }

    // 2. Web Share API with PDF file attachment
    try {
      const blob = doc.output('blob');
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (
        typeof navigator !== 'undefined' &&
        'share' in navigator &&
        'canShare' in navigator &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: subject,
          text,
          files: [file],
        });
        return { shared: true, message: `Shared ${fileName} successfully.` };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { shared: false, message: 'Share cancelled.' };
      }
    }

    // 3. Fallback: download the PDF so the user has the actual file ready to share
    doc.save(fileName);
    return {
      shared: false,
      message: `Downloaded ${fileName}. Direct app share menu is available on Android and supported mobile browsers.`,
    };
  });
}

/**
 * Share the generated PDF invoice directly to WhatsApp with the customer's
 * mobile number, pre-filled invoice message, and attached PDF file.
 * Falls back to Android's standard Share menu if WhatsApp is not installed.
 */
export async function shareInvoiceViaWhatsApp(
  invoice: Invoice,
  shop: ShopProfile,
  printer?: PrinterType
): Promise<{ shared: boolean; message: string }> {
  const fileName = getInvoicePdfFileName(invoice);
  const subject = `Invoice ${invoice.invoiceNumber} — ${shop.shopName}`;
  const text = buildInvoiceWhatsAppMessage(invoice, shop);
  const cleanedPhone = cleanWhatsAppPhone(invoice.customerMobile);

  return runWithAdSuppression('share_invoice_whatsapp', async () => {
    const doc = buildInvoicePdf(invoice, shop, printer);

    // 1. Android Native WhatsApp Share Intent with FileProvider PDF attachment
    //    (automatically falls back to Android Sharesheet if WhatsApp is not installed)
    const bridge = typeof window !== 'undefined' ? window.SmartBillBookShare : undefined;
    if (bridge && typeof bridge.sharePdfToWhatsApp === 'function') {
      const base64Pdf = extractBase64FromDataUri(doc.output('datauristring'));
      const ok = bridge.sharePdfToWhatsApp(base64Pdf, fileName, cleanedPhone, subject, text);
      if (ok) {
        return {
          shared: true,
          message: cleanedPhone
            ? `Opening WhatsApp with ${fileName} attached for ${invoice.customerMobile}.`
            : `Opening WhatsApp with ${fileName} attached.`,
        };
      }
    }

    // 2. Web Share API with real PDF attachment on mobile browsers
    try {
      const blob = doc.output('blob');
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (
        typeof navigator !== 'undefined' &&
        'share' in navigator &&
        'canShare' in navigator &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: subject,
          text,
          files: [file],
        });
        return { shared: true, message: `Shared ${fileName} via Share menu.` };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { shared: false, message: 'Share cancelled.' };
      }
    }

    // 3. Desktop web fallback: download PDF & launch WhatsApp chat link safely
    doc.save(fileName);
    const waUrl = getWhatsAppHref(invoice.customerMobile, text);
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    return {
      shared: true,
      message: `Downloaded ${fileName} and opened WhatsApp with pre-filled invoice message.`,
    };
  });
}

/** Backward-compatible alias for native PDF sharing */
export async function tryNativePdfShare(
  invoice: Invoice,
  shop: ShopProfile,
  printer?: PrinterType
): Promise<{ shared: boolean; message: string }> {
  return shareInvoicePdf(invoice, shop, printer);
}
