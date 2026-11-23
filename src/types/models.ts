export type TaxType = 'exclusive' | 'inclusive';
export type InvoiceType =
  | 'GST Tax Invoice'
  | 'Non-GST Bill'
  | 'Estimate / Quotation'
  | 'Proforma Invoice'
  | 'Delivery Challan'
  | 'Credit Note'
  | 'Debit Note';

export type InvoiceTemplate =
  | 'modern'
  | 'classic'
  | 'minimal'
  | 'gst_tax'
  | 'retail_receipt';

export type PrinterType = 'A4' | '80mm' | '58mm';
export type LanguageCode = 'en' | 'hi';
export type ThemeMode = 'light' | 'dark';

export type PaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm'
  | 'Bank Transfer'
  | 'Debit Card'
  | 'Credit Card'
  | 'Cheque'
  | 'Credit / Udhar';

export type ProductUnit =
  | 'PCS'
  | 'KG'
  | 'GRAM'
  | 'LTR'
  | 'ML'
  | 'BOX'
  | 'PACKET'
  | 'DOZEN'
  | 'METER'
  | 'FEET'
  | 'SET'
  | 'PAIR'
  | 'BAG'
  | 'CARTON';

export type CustomerType =
  | 'Retail Customer'
  | 'Wholesale Customer'
  | 'Regular Customer';

export type ExpenseCategory =
  | 'Rent'
  | 'Electricity'
  | 'Staff Salary'
  | 'Transport'
  | 'Internet'
  | 'Packaging'
  | 'Maintenance'
  | 'Other Expenses';

export type BusinessCategory =
  | 'Grocery Store'
  | 'Clothing Store'
  | 'Electronics Store'
  | 'Mobile Shop'
  | 'Hardware Store'
  | 'Medical Store'
  | 'Cosmetics Shop'
  | 'Restaurant'
  | 'Stationery Shop'
  | 'General Store'
  | 'Other';

export type NavTab =
  | 'dashboard'
  | 'create-bill'
  | 'products'
  | 'customers'
  | 'purchases'
  | 'stock'
  | 'udhar'
  | 'expenses'
  | 'reports'
  | 'gst'
  | 'suppliers'
  | 'bill-history'
  | 'settings';

export interface ShopProfile {
  id: string;
  ownerId: string;
  shopName: string;
  ownerName: string;
  mobile: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  gstRegistered: boolean;
  gstin: string;
  businessType: string;
  businessCategory: BusinessCategory;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  currency: string;
  defaultTaxType: TaxType;
  logoDataUrl: string;
  signatureDataUrl: string;
  termsAndConditions: string;
  thankYouMessage: string;
  defaultInvoiceType: InvoiceType;
  defaultTemplate: InvoiceTemplate;
  defaultGstRate: number;
  printerType: PrinterType;
  language: LanguageCode;
  theme: ThemeMode;
  allowNegativeStock: boolean;
  pinEnabled: boolean;
  pinHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  ownerId: string;
  shopId: string;
  name: string;
  description: string;
  imageDataUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  ownerId: string;
  shopId: string;
  name: string;
  imageDataUrl: string;
  productCode: string;
  sku: string;
  barcode: string;
  category: string;
  brand: string;
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  wholesalePrice: number;
  unit: ProductUnit;
  gstRate: number;
  hsnCode: string;
  openingStock: number;
  currentStock: number;
  minStock: number;
  supplierName: string;
  expiryDate: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  ownerId: string;
  shopId: string;
  name: string;
  mobile: string;
  alternateMobile: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  gstin: string;
  openingBalance: number;
  currentBalance: number; // Positive means customer owes shop (Receivable)
  customerType: CustomerType;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  ownerId: string;
  shopId: string;
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  address: string;
  state: string;
  gstin: string;
  openingBalance: number;
  currentBalance: number; // Positive means shop owes supplier (Payable)
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  purchasePrice: number;
  price: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  shopId: string;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceTime: string; // HH:mm
  invoiceType: InvoiceType;
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  customerGstin: string;
  placeOfSupply: string;
  gstEnabled: boolean;
  taxMode: TaxType;
  isInterState: boolean;
  items: InvoiceItem[];
  subtotal: number;
  itemDiscountTotal: number;
  invoiceDiscountType: 'fixed' | 'percent';
  invoiceDiscountValue: number;
  invoiceDiscountAmount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalGst: number;
  extraCharges: number;
  extraChargesLabel: string;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'partial' | 'unpaid' | 'cancelled';
  status: 'active' | 'cancelled';
  notes: string;
  template: InvoiceTemplate;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseItem {
  id: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  discountAmount: number;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  taxAmount: number;
  total: number;
}

export interface Purchase {
  id: string;
  ownerId: string;
  shopId: string;
  purchaseNumber: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  isInterState: boolean;
  items: PurchaseItem[];
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalTax: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMode: PaymentMethod;
  status: 'active' | 'cancelled';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  shopId: string;
  receiptNumber: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  direction: 'in' | 'out';
  paymentType: 'payment' | 'partial' | 'advance' | 'refund';
  amount: number;
  paymentMethod: PaymentMethod;
  referenceId: string;
  referenceNumber: string;
  date: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  ownerId: string;
  shopId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  paymentMode: PaymentMethod;
  description: string;
  receiptDataUrl: string;
  createdAt: string;
  updatedAt: string;
}

export type StockTransactionType =
  | 'opening'
  | 'sale'
  | 'sale_edit_reversal'
  | 'sale_cancel'
  | 'sale_return'
  | 'purchase'
  | 'purchase_edit_reversal'
  | 'purchase_cancel'
  | 'purchase_return'
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'transfer'
  | 'damaged';

export interface StockTransaction {
  id: string;
  ownerId: string;
  shopId: string;
  productId: string;
  productName: string;
  type: StockTransactionType;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  referenceId: string;
  referenceNumber: string;
  notes: string;
  date: string;
  createdAt: string;
}

export interface ReturnItem {
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  gstRate: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface ReturnRecord {
  id: string;
  ownerId: string;
  shopId: string;
  returnType: 'sales_return' | 'purchase_return';
  noteNumber: string;
  originalId: string;
  originalNumber: string;
  partyId: string;
  partyName: string;
  items: ReturnItem[];
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  reason: string;
  date: string;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  ownerId: string;
  shopId: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  entryType: 'debit' | 'credit';
  amount: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  description: string;
  date: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  shopId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  appName: 'SMART BILL BOOK';
  shop: ShopProfile;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  invoices: Invoice[];
  purchases: Purchase[];
  payments: PaymentRecord[];
  expenses: Expense[];
  stockTransactions: StockTransaction[];
  returns: ReturnRecord[];
  ledger: LedgerEntry[];
  auditLogs: AuditLog[];
}
