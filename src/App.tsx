import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './store/AppContext';
import { ErrorBoundary, ToastContainer } from './components/common/UiPrimitives';
import { SplashScreen } from './components/common/SplashScreen';
import { ShopSetupWizard } from './components/setup/ShopSetupWizard';
import { PinLockScreen } from './components/common/PinLockScreen';
import { AppLayout } from './components/layout/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { CreateBillPage } from './pages/CreateBillPage';
import { BillHistoryPage } from './pages/BillHistoryPage';
import { ProductsPage } from './pages/ProductsPage';
import { CustomersPage } from './pages/CustomersPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { StockPage } from './pages/StockPage';
import { UdharKhataPage } from './pages/UdharKhataPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { GstReportsPage } from './pages/GstReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { adMobBridge } from './services/adMobBridge';

function AppShell() {
  const { loading, shop, pinLocked, activeTab, toasts, dismissToast } = useApp();
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 850);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    adMobBridge.setScreenContext({
      activeTab,
      isSplash: loading || showSplash,
      isSetup: !shop,
      isPinLocked: pinLocked,
    });
  }, [activeTab, loading, showSplash, shop, pinLocked]);

  if (loading || showSplash) {
    return (
      <SplashScreen
        statusText={loading ? 'Loading SMART BILL BOOK...' : 'Preparing your billing workspace...'}
      />
    );
  }

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {!shop ? (
        <ShopSetupWizard />
      ) : pinLocked ? (
        <PinLockScreen />
      ) : (
        <AppLayout>
          {activeTab === 'dashboard' && <DashboardPage />}
          {activeTab === 'create-bill' && <CreateBillPage />}
          {activeTab === 'bill-history' && <BillHistoryPage />}
          {activeTab === 'products' && <ProductsPage />}
          {activeTab === 'customers' && <CustomersPage />}
          {activeTab === 'suppliers' && <SuppliersPage />}
          {activeTab === 'purchases' && <PurchasesPage />}
          {activeTab === 'stock' && <StockPage />}
          {activeTab === 'udhar' && <UdharKhataPage />}
          {activeTab === 'expenses' && <ExpensesPage />}
          {activeTab === 'reports' && <ReportsPage />}
          {activeTab === 'gst' && <GstReportsPage />}
          {activeTab === 'settings' && <SettingsPage />}
        </AppLayout>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
