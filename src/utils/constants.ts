import {
  BusinessCategory,
  CustomerType,
  ExpenseCategory,
  InvoiceTemplate,
  InvoiceType,
  PaymentMethod,
  ProductUnit,
} from '../types/models';

export const BUSINESS_CATEGORIES: BusinessCategory[] = [
  'Grocery Store',
  'Clothing Store',
  'Electronics Store',
  'Mobile Shop',
  'Hardware Store',
  'Medical Store',
  'Cosmetics Shop',
  'Restaurant',
  'Stationery Shop',
  'General Store',
  'Other',
];

export const BUSINESS_TYPES = [
  'Retail',
  'Wholesale',
  'Distributor',
  'Manufacturer',
  'Services',
  'Retail & Wholesale',
];

export const PRODUCT_UNITS: ProductUnit[] = [
  'PCS',
  'KG',
  'GRAM',
  'LTR',
  'ML',
  'BOX',
  'PACKET',
  'DOZEN',
  'METER',
  'FEET',
  'SET',
  'PAIR',
  'BAG',
  'CARTON',
];

export const GST_RATES = [0, 0.1, 0.25, 1.5, 3, 5, 6, 12, 18, 28];

export const INVOICE_TYPES: InvoiceType[] = [
  'GST Tax Invoice',
  'Non-GST Bill',
  'Estimate / Quotation',
  'Proforma Invoice',
  'Delivery Challan',
  'Credit Note',
  'Debit Note',
];

export const INVOICE_TEMPLATES: { id: InvoiceTemplate; name: string; desc: string }[] = [
  { id: 'modern', name: 'Modern Professional', desc: 'Clean navy header with crisp item breakdown' },
  { id: 'classic', name: 'Classic Business', desc: 'Traditional Indian ledger-style bordered layout' },
  { id: 'minimal', name: 'Minimal Invoice', desc: 'High-whitespace minimalist layout for quick printing' },
  { id: 'gst_tax', name: 'GST Tax Invoice', desc: 'Detailed HSN, CGST/SGST/IGST compliance summary' },
  { id: 'retail_receipt', name: 'Retail Receipt', desc: 'Compact POS style ideal for thermal printers' },
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Google Pay',
  'PhonePe',
  'Paytm',
  'Bank Transfer',
  'Debit Card',
  'Credit Card',
  'Cheque',
  'Credit / Udhar',
];

export const CUSTOMER_TYPES: CustomerType[] = [
  'Retail Customer',
  'Wholesale Customer',
  'Regular Customer',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Electricity',
  'Staff Salary',
  'Transport',
  'Internet',
  'Packaging',
  'Maintenance',
  'Other Expenses',
];

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
];

export const DEFAULT_TERMS =
  '1. Goods once sold will not be taken back or exchanged without original bill.\n2. All disputes are subject to local jurisdiction only.\n3. Interest @ 18% p.a. will be charged on overdue bills.';

export const DEFAULT_THANK_YOU = 'Thank you for shopping with us! Visit again.';
