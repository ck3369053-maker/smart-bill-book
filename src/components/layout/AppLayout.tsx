import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Boxes,
  FilePlus2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Plus,
  ReceiptIndianRupee,
  Settings,
  ShoppingCart,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { NavTab } from '../../types/models';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface NavItemDef {
  id: NavTab;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', labelKey: 'nav_dashboard', icon: LayoutDashboard },
  { id: 'create-bill', labelKey: 'nav_create_bill', icon: FilePlus2 },
  { id: 'bill-history', labelKey: 'nav_bill_history', icon: History },
  { id: 'products', labelKey: 'nav_products', icon: Package },
  { id: 'customers', labelKey: 'nav_customers', icon: Users },
  { id: 'udhar', labelKey: 'nav_udhar', icon: BookOpen },
  { id: 'purchases', labelKey: 'nav_purchases', icon: ShoppingCart },
  { id: 'stock', labelKey: 'nav_stock', icon: Boxes },
  { id: 'suppliers', labelKey: 'nav_suppliers', icon: Truck },
  { id: 'expenses', labelKey: 'nav_expenses', icon: ReceiptIndianRupee },
  { id: 'reports', labelKey: 'nav_reports', icon: BarChart3 },
  { id: 'gst', labelKey: 'nav_gst', icon: FileSpreadsheet },
  { id: 'settings', labelKey: 'nav_settings', icon: Settings },
];

const MOBILE_PRIMARY_TABS: NavTab[] = ['dashboard', 'create-bill', 'products', 'udhar'];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    shop,
    activeTab,
    setActiveTab,
    setEditingInvoiceId,
    setDuplicatingInvoiceId,
    t,
    language,
    setLanguage,
    theme,
    setTheme,
  } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);

  const navigate = (tab: NavTab) => {
    if (tab === 'create-bill') {
      setEditingInvoiceId(null);
      setDuplicatingInvoiceId(null);
    }
    setActiveTab(tab);
    setMoreOpen(false);
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab);

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0F2342] text-slate-100 border-r border-slate-800/40 sticky top-0 h-screen no-print">
        <div className="px-5 py-4 border-b border-white/10">
          <BrandLogo />
          {shop && (
            <p className="text-xs text-blue-200/80 truncate mt-2 font-medium">{shop.shopName}</p>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-white/10 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => void setLanguage('en')}
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  language === 'en' ? 'bg-white text-[#0F2342]' : 'text-blue-100 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => void setLanguage('hi')}
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  language === 'hi' ? 'bg-white text-[#0F2342]' : 'text-blue-100 hover:text-white'
                }`}
              >
                हिंदी
              </button>
            </div>
            <button
              type="button"
              onClick={() => void setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-blue-100 transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean, single-row, compact on mobile to stay well within 15% sticky cap) */}
        <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <BrandLogo size={28} showWordmark={false} darkText />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                {activeNav ? t(activeNav.labelKey) : t('appName')}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void setLanguage(language === 'en' ? 'hi' : 'en')}
              className="lg:hidden px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {language === 'en' ? 'हिंदी' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => void setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Toggle color mode"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {activeTab !== 'create-bill' && (
              <button
                type="button"
                onClick={() => navigate('create-bill')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('createNewBill')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 no-print"
        aria-label="Mobile navigation"
      >
        {MOBILE_PRIMARY_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => navigate(tabId)}
              className={`flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                active ? 'text-[#2563EB] dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium truncate max-w-full">{t(item.labelKey)}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            moreOpen || !MOBILE_PRIMARY_TABS.includes(activeTab)
              ? 'text-[#2563EB] dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t('more')}</span>
        </button>
      </nav>

      {/* Mobile More Menu Sheet */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 flex items-end no-print">
          <div className="w-full bg-white dark:bg-slate-900 rounded-t-2xl border-t border-slate-200 dark:border-slate-800 p-5 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size={36} showWordmark={false} darkText />
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                    {shop?.shopName || t('appName')}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">{t('tagline')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton variant="light" />
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex flex-col items-center justify-center gap-2 p-3 rounded-xl border text-center transition-colors ${
                      active
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight">{t(item.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
