import { Customer, Invoice, PaymentRecord, ShopProfile } from '../types/models';
import { formatDateIN, formatINR } from '../utils/billingMath';
import { buildInvoicePdf } from './pdfService';

export function cleanWhatsAppPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildInvoiceWhatsAppMessage(invoice: Invoice, shop: ShopProfile): string {
  const cur = shop.currency || '₹';
  return [
    'Dear Customer,',
    '',
    'Thank you for shopping with us.',
    '',
    `Your invoice number is ${invoice.invoiceNumber}.`,
    `Total Amount: ${formatINR(invoice.grandTotal, cur)}`,
    `Paid Amount: ${formatINR(invoice.paidAmount, cur)}`,
    `Due Amount: ${formatINR(invoice.dueAmount, cur)}`,
    '',
    'Thank you for your business.',
    '',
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

/** Attempt native Web Share with PDF attachment if browser supports it; returns status note honestly */
export async function tryNativePdfShare(
  invoice: Invoice,
  shop: ShopProfile
): Promise<{ shared: boolean; message: string }> {
  const text = buildInvoiceWhatsAppMessage(invoice, shop);
  try {
    const doc = buildInvoicePdf(invoice, shop);
    const blob = doc.output('blob');
    const fileName = `${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    const file = new File([blob], fileName, { type: 'application/pdf' });

    if (
      typeof navigator !== 'undefined' &&
      'share' in navigator &&
      'canShare' in navigator &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: `Invoice ${invoice.invoiceNumber} — ${shop.shopName}`,
        text,
        files: [file],
      });
      return { shared: true, message: 'Share sheet opened with invoice PDF.' };
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { shared: false, message: 'Share cancelled.' };
    }
  }
  return {
    shared: false,
    message: 'Direct PDF sharing is not supported on this browser. Download the PDF and attach it after opening WhatsApp.',
  };
}
