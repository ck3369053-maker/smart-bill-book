import { NavTab } from '../types/models';

/**
 * AdMob Adaptive Banner Placement Policy for SMART BILL BOOK.
 *
 * Strictly enforces:
 * - Only ONE bottom adaptive banner ad exists (hosted by the native Android SDK).
 * - NEVER shows ads during bill creation, invoice editing, payments, customer/product entry,
 *   PDF generation, printing, GST calculations, splash, setup wizard, or PIN lock.
 * - NEVER creates pop-up, interstitial, back-button, or exit ads.
 * - When no native banner ad is available (e.g. web browser or ad load failure),
 *   remains completely hidden without disturbing layout.
 */

export interface NativeSmartBillBookAdsBridge {
  setBannerAllowed: (allowed: boolean, reason: string) => void;
}

declare global {
  interface Window {
    SmartBillBookAds?: NativeSmartBillBookAdsBridge;
  }
}

/** Screens where showing ANY ad is strictly prohibited */
const BLOCKED_TABS: ReadonlySet<NavTab> = new Set<NavTab>([
  'create-bill', // Bill creation & invoice editing
  'udhar',       // Payment entry & collection
  'gst',         // GST calculations & filing
]);

export interface BannerScreenContext {
  activeTab: NavTab;
  isSplash: boolean;
  isSetup: boolean;
  isPinLocked: boolean;
}

class AdMobPlacementController {
  private screenContext: BannerScreenContext = {
    activeTab: 'dashboard',
    isSplash: true,
    isSetup: false,
    isPinLocked: false,
  };

  /** Active suppression tokens (modals, entry forms, PDF export, printing) */
  private activeSuppressions = new Map<string, number>();
  private lastDispatched: { allowed: boolean; reason: string } | null = null;
  private printListenersAttached = false;

  constructor() {
    this.attachPrintListeners();
  }

  private attachPrintListeners() {
    if (typeof window === 'undefined' || this.printListenersAttached) return;
    this.printListenersAttached = true;
    window.addEventListener('beforeprint', () => {
      this.pushSuppression('print');
    });
    window.addEventListener('afterprint', () => {
      this.popSuppression('print');
    });
  }

  setScreenContext(next: BannerScreenContext) {
    this.screenContext = next;
    this.syncWithNativeHost();
  }

  pushSuppression(key: string) {
    const count = this.activeSuppressions.get(key) ?? 0;
    this.activeSuppressions.set(key, count + 1);
    this.syncWithNativeHost();
  }

  popSuppression(key: string) {
    const count = this.activeSuppressions.get(key) ?? 0;
    if (count <= 1) {
      this.activeSuppressions.delete(key);
    } else {
      this.activeSuppressions.set(key, count - 1);
    }
    this.syncWithNativeHost();
  }

  evaluatePolicy(): { allowed: boolean; reason: string } {
    if (this.screenContext.isSplash) {
      return { allowed: false, reason: 'splash_screen' };
    }
    if (this.screenContext.isSetup) {
      return { allowed: false, reason: 'shop_setup' };
    }
    if (this.screenContext.isPinLocked) {
      return { allowed: false, reason: 'pin_lock' };
    }
    if (BLOCKED_TABS.has(this.screenContext.activeTab)) {
      return { allowed: false, reason: `blocked_tab:${this.screenContext.activeTab}` };
    }
    if (this.activeSuppressions.size > 0) {
      const reasons = Array.from(this.activeSuppressions.keys()).join(',');
      return { allowed: false, reason: `suppressed:${reasons}` };
    }
    return { allowed: true, reason: `allowed_tab:${this.screenContext.activeTab}` };
  }

  private syncWithNativeHost() {
    const state = this.evaluatePolicy();
    if (
      this.lastDispatched &&
      this.lastDispatched.allowed === state.allowed &&
      this.lastDispatched.reason === state.reason
    ) {
      return;
    }
    this.lastDispatched = state;

    if (typeof window !== 'undefined' && typeof window.SmartBillBookAds?.setBannerAllowed === 'function') {
      try {
        window.SmartBillBookAds.setBannerAllowed(state.allowed, state.reason);
      } catch {
        // Ignore bridge call errors cleanly so app functionality is never disrupted
      }
    }
  }
}

export const adMobBridge = new AdMobPlacementController();

/** Run a PDF/print/export task while guaranteeing the bottom banner ad is hidden */
export function runWithAdSuppression<T>(reason: string, fn: () => T): T {
  adMobBridge.pushSuppression(reason);
  try {
    return fn();
  } finally {
    // Brief release delay ensures browser download/print dialog transitions stay clean
    if (typeof window !== 'undefined') {
      window.setTimeout(() => adMobBridge.popSuppression(reason), 600);
    } else {
      adMobBridge.popSuppression(reason);
    }
  }
}
