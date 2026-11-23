import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Barcode,
  Copy,
  Download,
  Edit3,
  FolderPlus,
  Package,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Category, Product, ProductUnit } from '../types/models';
import { GST_RATES, PRODUCT_UNITS } from '../utils/constants';
import { compressImageFile, formatINR } from '../utils/billingMath';
import { exportRowsToExcel } from '../services/pdfService';
import { BarcodeLabelModal, BarcodeScannerModal, BarcodeSvg } from '../components/common/BarcodeTools';
import { ConfirmDialog, EmptyState, Modal, inputClass, labelClass } from '../components/common/UiPrimitives';

const EMPTY_PRODUCT = {
  name: '',
  imageDataUrl: '',
  productCode: '',
  sku: '',
  barcode: '',
  category: '',
  brand: '',
  description: '',
  purchasePrice: 0,
  sellingPrice: 0,
  wholesalePrice: 0,
  unit: 'PCS' as ProductUnit,
  gstRate: 18,
  hsnCode: '',
  openingStock: 0,
  currentStock: 0,
  minStock: 5,
  supplierName: '',
  expiryDate: '',
  status: 'active' as 'active' | 'inactive',
};

export function ProductsPage() {
  const {
    shop,
    products,
    categories,
    suppliers,
    saveProduct,
    deleteProduct,
    duplicateProduct,
    importProductsBulk,
    saveCategory,
    deleteCategory,
    notify,
  } = useApp();

  const cur = shop?.currency || '₹';
  const [subTab, setSubTab] = useState<'products' | 'categories'>('products');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc'>('newest');

  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [customGst, setCustomGst] = useState(false);

  const [deleteProdTarget, setDeleteProdTarget] = useState<Product | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', imageDataUrl: '' });
  const [deleteCatTarget, setDeleteCatTarget] = useState<Category | null>(null);

  const allCategoryNames = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    products.forEach((p) => {
      if (p.category) names.add(p.category);
    });
    return Array.from(names).sort();
  }, [categories, products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.sellingPrice - b.sellingPrice;
      if (sortBy === 'price_desc') return b.sellingPrice - a.sellingPrice;
      if (sortBy === 'stock_asc') return a.currentStock - b.currentStock;
      if (sortBy === 'stock_desc') return b.currentStock - a.currentStock;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [products, search, catFilter, sortBy]);

  const openAddProduct = () => {
    setEditingProductId(null);
    setForm({
      ...EMPTY_PRODUCT,
      gstRate: shop?.defaultGstRate ?? 18,
      category: categories[0]?.name || '',
    });
    setCustomGst(false);
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setForm({
      name: p.name,
      imageDataUrl: p.imageDataUrl,
      productCode: p.productCode,
      sku: p.sku,
      barcode: p.barcode,
      category: p.category,
      brand: p.brand,
      description: p.description,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      wholesalePrice: p.wholesalePrice,
      unit: p.unit,
      gstRate: p.gstRate,
      hsnCode: p.hsnCode,
      openingStock: p.openingStock,
      currentStock: p.currentStock,
      minStock: p.minStock,
      supplierName: p.supplierName,
      expiryDate: p.expiryDate,
      status: p.status,
    });
    setCustomGst(!GST_RATES.includes(p.gstRate));
    setProdModalOpen(true);
  };

  const handleGenerateBarcode = () => {
    const code = `890${Math.floor(100000000 + Math.random() * 900000000)}`;
    setForm((prev) => ({
      ...prev,
      barcode: code,
      sku: prev.sku || `SKU-${code.slice(-6)}`,
      productCode: prev.productCode || `P-${code.slice(-5)}`,
    }));
  };

  const handleProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageFile(file, 360, 0.78);
      setForm((prev) => ({ ...prev, imageDataUrl: url }));
    } catch {
      notify('error', 'Could not process product image.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('error', 'Product name is required.');
      return;
    }
    try {
      await saveProduct(
        {
          ...form,
          name: form.name.trim(),
          purchasePrice: Number(form.purchasePrice) || 0,
          sellingPrice: Number(form.sellingPrice) || 0,
          wholesalePrice: Number(form.wholesalePrice) || 0,
          gstRate: Number(form.gstRate) || 0,
          openingStock: Number(form.openingStock) || 0,
          currentStock: editingProductId ? Number(form.currentStock) || 0 : Number(form.openingStock) || 0,
          minStock: Number(form.minStock) || 0,
        },
        editingProductId || undefined
      );
      notify('success', `Product "${form.name.trim()}" ${editingProductId ? 'updated' : 'added'}.`);
      setProdModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save product.');
    }
  };

  const handleExportProducts = () => {
    const rows = products.map((p) => ({
      Name: p.name,
      ProductCode: p.productCode,
      SKU: p.sku,
      Barcode: p.barcode,
      Category: p.category,
      Brand: p.brand,
      PurchasePrice: p.purchasePrice,
      SellingPrice: p.sellingPrice,
      WholesalePrice: p.wholesalePrice,
      Unit: p.unit,
      GSTRate: p.gstRate,
      HSNCode: p.hsnCode,
      CurrentStock: p.currentStock,
      MinStock: p.minStock,
      Supplier: p.supplierName,
      ExpiryDate: p.expiryDate,
      Status: p.status,
    }));
    exportRowsToExcel(rows, 'Products', `SmartBillBook_Products_${new Date().toISOString().slice(0, 10)}`);
    notify('success', `Exported ${products.length} products to Excel.`);
  };

  const handleImportProducts = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const mapped = rows.map((r) => {
        const unitRaw = String(r.Unit || r.unit || 'PCS').toUpperCase() as ProductUnit;
        const unit = PRODUCT_UNITS.includes(unitRaw) ? unitRaw : 'PCS';
        const stock = Number(r.CurrentStock ?? r.OpeningStock ?? r.Stock ?? r.stock ?? 0) || 0;
        return {
          name: String(r.Name || r.ProductName || r.name || '').trim(),
          imageDataUrl: '',
          productCode: String(r.ProductCode || r.Code || '').trim(),
          sku: String(r.SKU || r.sku || '').trim(),
          barcode: String(r.Barcode || r.barcode || '').trim(),
          category: String(r.Category || r.category || '').trim(),
          brand: String(r.Brand || r.brand || '').trim(),
          description: String(r.Description || '').trim(),
          purchasePrice: Number(r.PurchasePrice ?? r.purchasePrice ?? 0) || 0,
          sellingPrice: Number(r.SellingPrice ?? r.Price ?? r.sellingPrice ?? 0) || 0,
          wholesalePrice: Number(r.WholesalePrice ?? 0) || 0,
          unit,
          gstRate: Number(r.GSTRate ?? r.GST ?? r.gstRate ?? 0) || 0,
          hsnCode: String(r.HSNCode || r.HSN || '').trim(),
          openingStock: stock,
          currentStock: stock,
          minStock: Number(r.MinStock ?? 5) || 5,
          supplierName: String(r.Supplier || '').trim(),
          expiryDate: String(r.ExpiryDate || '').trim(),
          status: 'active' as const,
        };
      });
      const res = await importProductsBulk(mapped);
      notify('success', `Imported ${res.imported} products${res.skipped > 0 ? ` (${res.skipped} skipped due to blank name or duplicate SKU/barcode)` : ''}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to import CSV/Excel file.');
    } finally {
      e.target.value = '';
    }
  };

  // Category CRUD
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    try {
      await saveCategory(
        {
          name: catForm.name.trim(),
          description: catForm.description.trim(),
          imageDataUrl: catForm.imageDataUrl,
        },
        editingCatId || undefined
      );
      notify('success', `Category "${catForm.name.trim()}" saved.`);
      setCatModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save category.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-200/80 dark:bg-slate-800 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSubTab('products')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              subTab === 'products'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Products ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              subTab === 'categories'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Categories ({categories.length})
          </button>
        </div>

        {subTab === 'products' ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              Import CSV/Excel
              <input type="file" accept=".csv,.xlsx,.xls" onChange={handleImportProducts} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleExportProducts}
              disabled={products.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={openAddProduct}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingCatId(null);
              setCatForm({ name: '', description: '', imageDataUrl: '' });
              setCatModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            Add Category
          </button>
        )}
      </div>

      {subTab === 'products' ? (
        <>
          {/* Search, Category Filter, Sort & Barcode Scan */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Name, SKU, Barcode, HSN, Brand..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan
            </button>

            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Categories</option>
              {allCategoryNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="newest">Sort: Newest</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="stock_asc">Stock: Low to High</option>
              <option value="stock_desc">Stock: High to Low</option>
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Package className="w-6 h-6" />}
              title="No products yet"
              description="Add your products with purchase price, selling price, GST slab, HSN code, and barcode."
              actionLabel="Add First Product"
              onAction={openAddProduct}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                      <th className="py-3 px-4 text-left font-medium">Product</th>
                      <th className="py-3 px-4 text-left font-medium">SKU / Barcode</th>
                      <th className="py-3 px-4 text-right font-medium">Purchase</th>
                      <th className="py-3 px-4 text-right font-medium">Selling</th>
                      <th className="py-3 px-4 text-right font-medium">GST</th>
                      <th className="py-3 px-4 text-right font-medium">Stock</th>
                      <th className="py-3 px-4 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {filteredProducts.map((p) => {
                      const low = p.currentStock <= p.minStock;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              {p.imageDataUrl ? (
                                <img
                                  src={p.imageDataUrl}
                                  alt={p.name}
                                  className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
                                  {p.name}
                                </p>
                                <p className="text-xs text-slate-500 truncate">
                                  {[p.category, p.brand, p.hsnCode ? `HSN ${p.hsnCode}` : ''].filter(Boolean).join(' · ') || 'Uncategorized'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                            <div>{p.sku || p.productCode || '—'}</div>
                            {p.barcode && <div className="text-[11px] text-slate-400">{p.barcode}</div>}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                            {formatINR(p.purchasePrice, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white">
                            {formatINR(p.sellingPrice, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 dark:text-slate-300">
                            {p.gstRate}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold">
                            <span
                              className={
                                p.currentStock <= 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : low
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {p.currentStock} {p.unit}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setLabelProduct(p)}
                                title="Print Barcode Labels"
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                              >
                                <Barcode className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                title="Edit Product"
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const dup = await duplicateProduct(p.id);
                                  if (dup) notify('success', `Duplicated "${p.name}".`);
                                }}
                                title="Duplicate Product"
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteProdTarget(p)}
                                title="Delete Product"
                                className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Categories Management Tab */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <EmptyState
                icon={<FolderPlus className="w-6 h-6" />}
                title="No categories created yet"
                description="Organize your catalog into custom categories like Groceries, Electronics, Beverages, or Apparel."
                actionLabel="Add Category"
                onAction={() => {
                  setEditingCatId(null);
                  setCatForm({ name: '', description: '', imageDataUrl: '' });
                  setCatModalOpen(true);
                }}
              />
            </div>
          ) : (
            categories.map((cat) => {
              const count = products.filter((p) => p.category === cat.name).length;
              return (
                <div
                  key={cat.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {cat.imageDataUrl && (
                      <img
                        src={cat.imageDataUrl}
                        alt={cat.name}
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                        {cat.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                        {cat.description || 'No description'}
                      </p>
                      <p className="text-xs font-mono font-semibold text-[#2563EB] dark:text-blue-400 mt-1.5">
                        {count} {count === 1 ? 'Product' : 'Products'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatForm({ name: cat.name, description: cat.description, imageDataUrl: cat.imageDataUrl });
                        setCatModalOpen(true);
                      }}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteCatTarget(cat)}
                      className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProductId ? 'Edit Product' : 'Add New Product'}
        size="xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
              {form.imageDataUrl ? (
                <img src={form.imageDataUrl} alt="Product" className="w-full h-full object-cover" />
              ) : (
                <Package className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              Upload Product Image
              <input type="file" accept="image/*" onChange={handleProductImage} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <input
                list="sbb_categories_list"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Select or type category"
                className={inputClass}
              />
              <datalist id="sbb_categories_list">
                {allCategoryNames.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className={labelClass}>Product Code</label>
              <input
                type="text"
                value={form.productCode}
                onChange={(e) => setForm({ ...form, productCode: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>SKU (Unique)</label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Barcode</label>
                <button
                  type="button"
                  onClick={handleGenerateBarcode}
                  className="text-[11px] font-medium text-[#2563EB] hover:underline"
                >
                  Auto Generate
                </button>
              </div>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>Purchase Price ({cur}) *</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Selling Price ({cur}) *</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Wholesale Price ({cur})</label>
              <input
                type="number"
                min={0}
                step="any"
                value={form.wholesalePrice}
                onChange={(e) => setForm({ ...form, wholesalePrice: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>Unit</label>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                className={inputClass}
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>GST Rate (%)</label>
              {!customGst ? (
                <select
                  value={GST_RATES.includes(form.gstRate) ? form.gstRate : 'custom'}
                  onChange={(e) => {
                    if (e.target.value === 'custom') {
                      setCustomGst(true);
                    } else {
                      setForm({ ...form, gstRate: Number(e.target.value) });
                    }
                  }}
                  className={inputClass}
                >
                  {GST_RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                  <option value="custom">Custom Rate...</option>
                </select>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                    className={`${inputClass} font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setCustomGst(false)}
                    className="px-2 text-xs rounded border border-slate-300 dark:border-slate-700"
                  >
                    Slabs
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className={labelClass}>HSN / SAC Code</label>
              <input
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>{editingProductId ? 'Current Stock' : 'Opening Stock'}</label>
              <input
                type="number"
                step="any"
                value={editingProductId ? form.currentStock : form.openingStock}
                onChange={(e) =>
                  editingProductId
                    ? setForm({ ...form, currentStock: Number(e.target.value) })
                    : setForm({ ...form, openingStock: Number(e.target.value), currentStock: Number(e.target.value) })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Minimum Stock Alert</label>
              <input
                type="number"
                min={0}
                step="any"
                value={form.minStock}
                onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Brand</label>
              <input
                type="text"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Supplier Name</label>
              <input
                list="sbb_suppliers_list"
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                className={inputClass}
              />
              <datalist id="sbb_suppliers_list">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelClass}>Expiry Date (Optional)</label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
            />
          </div>

          {form.barcode && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 inline-block">
              <p className="text-[11px] text-slate-500 mb-1">Live Barcode Preview</p>
              <BarcodeSvg value={form.barcode} height={36} />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
            >
              {editingProductId ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCatId ? 'Edit Category' : 'Add Category'}
        size="sm"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label className={labelClass}>Category Name *</label>
            <input
              type="text"
              required
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Category Image (Optional)</label>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const url = await compressImageFile(f, 260, 0.78);
                  setCatForm((prev) => ({ ...prev, imageDataUrl: url }));
                } catch {
                  notify('error', 'Invalid image.');
                }
              }}
              className="text-xs text-slate-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              Save Category
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setSearch(code);
          notify('info', `Filtered products by barcode "${code}".`);
        }}
      />

      <BarcodeLabelModal
        open={!!labelProduct}
        onClose={() => setLabelProduct(null)}
        product={labelProduct}
        shopName={shop?.shopName || 'SMART BILL BOOK'}
        currency={cur}
      />

      <ConfirmDialog
        open={!!deleteProdTarget}
        title="Delete Product?"
        message={
          deleteProdTarget
            ? `Delete "${deleteProdTarget.name}" from inventory? Historical invoices containing this product will remain intact.`
            : ''
        }
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteProdTarget(null)}
        onConfirm={async () => {
          if (!deleteProdTarget) return;
          await deleteProduct(deleteProdTarget.id);
          notify('success', `Deleted "${deleteProdTarget.name}".`);
          setDeleteProdTarget(null);
        }}
      />

      <ConfirmDialog
        open={!!deleteCatTarget}
        title="Delete Category?"
        message={deleteCatTarget ? `Delete category "${deleteCatTarget.name}"?` : ''}
        confirmLabel="Yes, Delete"
        onCancel={() => setDeleteCatTarget(null)}
        onConfirm={async () => {
          if (!deleteCatTarget) return;
          await deleteCategory(deleteCatTarget.id);
          notify('success', `Deleted category "${deleteCatTarget.name}".`);
          setDeleteCatTarget(null);
        }}
      />
    </div>
  );
}
