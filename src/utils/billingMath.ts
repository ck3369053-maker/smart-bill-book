import { InvoiceItem, PurchaseItem, TaxType } from '../types/models';

/** Safe 2-decimal financial rounding */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Generate clean alphanumeric ID compliant with Firestore isValidId regex */
export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/** Format Indian Rupees (e.g., ₹1,24,500.00) */
export function formatINR(amount: number, currency = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNeg = safe < 0;
  const formatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNeg ? '-' : ''}${currency}${formatted}`;
}

/** Format Indian number without currency */
export function formatIndianNumber(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Today YYYY-MM-DD in local timezone */
export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Current time HH:mm */
export function getCurrentTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Format YYYY-MM-DD or ISO string into DD/MM/YYYY (Indian standard) */
export function formatDateIN(dateStr: string): string {
  if (!dateStr) return '—';
  const pure = dateStr.slice(0, 10);
  const parts = pure.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** Calculate single invoice line item with exact Indian GST rules */
export function calculateInvoiceItem(params: {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  purchasePrice: number;
  price: number;
  discountPercent: number;
  gstRate: number;
  gstEnabled: boolean;
  taxMode: TaxType;
  isInterState: boolean;
}): InvoiceItem {
  const qty = Math.max(0, Number(params.quantity) || 0);
  const price = Math.max(0, Number(params.price) || 0);
  const discPct = Math.min(100, Math.max(0, Number(params.discountPercent) || 0));
  const effectiveGstRate = params.gstEnabled ? Math.max(0, Number(params.gstRate) || 0) : 0;

  const gross = round2(qty * price);
  const discountAmount = round2((gross * discPct) / 100);
  const afterDiscount = round2(gross - discountAmount);

  let taxableAmount = afterDiscount;
  let totalTax = 0;

  if (effectiveGstRate > 0) {
    if (params.taxMode === 'inclusive') {
      taxableAmount = round2(afterDiscount / (1 + effectiveGstRate / 100));
      totalTax = round2(afterDiscount - taxableAmount);
    } else {
      taxableAmount = afterDiscount;
      totalTax = round2((taxableAmount * effectiveGstRate) / 100);
    }
  }

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (totalTax > 0) {
    if (params.isInterState) {
      igst = totalTax;
    } else {
      cgst = round2(totalTax / 2);
      sgst = round2(totalTax - cgst);
    }
  }

  const total = round2(taxableAmount + cgst + sgst + igst);

  return {
    id: params.id,
    productId: params.productId,
    productName: params.productName,
    hsnCode: params.hsnCode,
    unit: params.unit,
    quantity: qty,
    purchasePrice: Number(params.purchasePrice) || 0,
    price,
    discountPercent: discPct,
    discountAmount,
    taxableAmount,
    gstRate: effectiveGstRate,
    cgst,
    sgst,
    igst,
    total,
  };
}

/** Calculate invoice summary totals with invoice-level discount, extra charges & round-off */
export function calculateInvoiceSummary(params: {
  items: InvoiceItem[];
  invoiceDiscountType: 'fixed' | 'percent';
  invoiceDiscountValue: number;
  extraCharges: number;
  paidAmount: number;
  applyRoundOff?: boolean;
}) {
  const subtotal = round2(params.items.reduce((sum, i) => sum + round2(i.quantity * i.price), 0));
  const itemDiscountTotal = round2(params.items.reduce((sum, i) => sum + i.discountAmount, 0));
  const rawTaxable = round2(params.items.reduce((sum, i) => sum + i.taxableAmount, 0));
  const rawCgst = round2(params.items.reduce((sum, i) => sum + i.cgst, 0));
  const rawSgst = round2(params.items.reduce((sum, i) => sum + i.sgst, 0));
  const rawIgst = round2(params.items.reduce((sum, i) => sum + i.igst, 0));
  const rawItemsTotal = round2(params.items.reduce((sum, i) => sum + i.total, 0));

  const discVal = Math.max(0, Number(params.invoiceDiscountValue) || 0);
  let invoiceDiscountAmount = 0;
  if (params.invoiceDiscountType === 'percent') {
    const pct = Math.min(100, discVal);
    invoiceDiscountAmount = round2((rawTaxable * pct) / 100);
  } else {
    invoiceDiscountAmount = Math.min(rawItemsTotal, round2(discVal));
  }

  // Proportionally reduce tax if invoice-level discount is applied
  const ratio = rawTaxable > 0 ? Math.max(0, (rawTaxable - Math.min(rawTaxable, invoiceDiscountAmount)) / rawTaxable) : 1;
  const taxableTotal = params.invoiceDiscountType === 'percent' && discVal > 0
    ? round2(rawTaxable * ratio)
    : round2(Math.max(0, rawTaxable - invoiceDiscountAmount));

  const cgstTotal = params.invoiceDiscountType === 'percent' && discVal > 0 ? round2(rawCgst * ratio) : rawCgst;
  const sgstTotal = params.invoiceDiscountType === 'percent' && discVal > 0 ? round2(rawSgst * ratio) : rawSgst;
  const igstTotal = params.invoiceDiscountType === 'percent' && discVal > 0 ? round2(rawIgst * ratio) : rawIgst;
  const totalGst = round2(cgstTotal + sgstTotal + igstTotal);

  const extraCharges = Math.max(0, round2(Number(params.extraCharges) || 0));
  const preRoundTotal =
    params.invoiceDiscountType === 'percent' && discVal > 0
      ? round2(taxableTotal + totalGst + extraCharges)
      : round2(Math.max(0, rawItemsTotal - invoiceDiscountAmount) + extraCharges);

  const shouldRound = params.applyRoundOff !== false;
  const roundedGrandTotal = shouldRound ? Math.round(preRoundTotal) : preRoundTotal;
  const roundOff = round2(roundedGrandTotal - preRoundTotal);
  const grandTotal = Math.max(0, round2(roundedGrandTotal));

  const paidAmount = Math.max(0, round2(Number(params.paidAmount) || 0));
  const dueAmount = round2(Math.max(0, grandTotal - paidAmount));

  let paymentStatus: 'paid' | 'partial' | 'unpaid' = 'unpaid';
  if (grandTotal === 0 || dueAmount === 0) {
    paymentStatus = 'paid';
  } else if (paidAmount > 0 && paidAmount < grandTotal) {
    paymentStatus = 'partial';
  }

  return {
    subtotal,
    itemDiscountTotal,
    invoiceDiscountAmount,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    totalGst,
    extraCharges,
    roundOff,
    grandTotal,
    paidAmount,
    dueAmount,
    paymentStatus,
  };
}

/** Calculate single purchase item */
export function calculatePurchaseItem(params: {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  discountAmount: number;
  gstRate: number;
  isInterState: boolean;
}): PurchaseItem {
  const qty = Math.max(0, Number(params.quantity) || 0);
  const rate = Math.max(0, Number(params.rate) || 0);
  const gross = round2(qty * rate);
  const discount = Math.min(gross, Math.max(0, round2(Number(params.discountAmount) || 0)));
  const taxableAmount = round2(gross - discount);
  const gstRate = Math.max(0, Number(params.gstRate) || 0);
  const taxAmount = round2((taxableAmount * gstRate) / 100);
  const cgst = params.isInterState ? 0 : round2(taxAmount / 2);
  const sgst = params.isInterState ? 0 : round2(taxAmount - cgst);
  const igst = params.isInterState ? taxAmount : 0;
  const total = round2(taxableAmount + taxAmount);

  return {
    id: params.id,
    productId: params.productId,
    productName: params.productName,
    hsnCode: params.hsnCode,
    unit: params.unit,
    quantity: qty,
    rate,
    discountAmount: discount,
    taxableAmount,
    gstRate,
    cgst,
    sgst,
    igst,
    taxAmount,
    total,
  };
}

/** Convert Indian Rupee amount into words (Lakhs / Crores format) */
export function amountInWordsINR(amount: number): string {
  const safe = Math.max(0, round2(amount));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`;
  };

  const convertInt = (num: number): string => {
    if (num === 0) return 'Zero';
    let str = '';
    const crore = Math.floor(num / 10000000);
    num %= 10000000;
    const lakh = Math.floor(num / 100000);
    num %= 100000;
    const thousand = Math.floor(num / 1000);
    num %= 1000;
    const hundred = Math.floor(num / 100);
    const rest = num % 100;

    if (crore > 0) str += `${convertInt(crore)} Crore `;
    if (lakh > 0) str += `${twoDigits(lakh)} Lakh `;
    if (thousand > 0) str += `${twoDigits(thousand)} Thousand `;
    if (hundred > 0) str += `${ones[hundred]} Hundred `;
    if (rest > 0) str += `${str ? 'and ' : ''}${twoDigits(rest)} `;
    return str.trim();
  };

  let result = `Rupees ${convertInt(rupees)}`;
  if (paise > 0) {
    result += ` and ${twoDigits(paise)} Paise`;
  }
  return `${result} Only`;
}

/** Simple deterministic SHA-256 PIN hash in browser */
export async function hashPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`sbb_pin_${pin}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(`sbb_pin_${pin}`);
}

/** Compress uploaded logo/receipt image to safe Firestore-compliant DataURL */
export function compressImageFile(file: File, maxDim = 480, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
