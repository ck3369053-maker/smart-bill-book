import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { hashPin } from '../../utils/billingMath';
import { OFFICIAL_LOGO_SRC } from './BrandLogo';

export function PinLockScreen() {
  const { shop, unlockWithPin } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop?.pinHash) {
      unlockWithPin();
      return;
    }
    const hashed = await hashPin(pin);
    if (hashed === shop.pinHash) {
      setError('');
      setPin('');
      unlockWithPin();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#0F2342] via-[#0B2A6B] to-[#071B47] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 text-center">
        <div className="flex flex-col items-center mb-4">
          <div className="w-24 h-24 flex items-center justify-center mb-3">
            <img
              src={OFFICIAL_LOGO_SRC}
              alt="SMART BILL BOOK"
              className="w-full h-full object-contain drop-shadow-sm"
              draggable={false}
            />
          </div>
          <p className="font-display text-sm font-extrabold tracking-tight text-[#0F2342] dark:text-white">
            SMART BILL BOOK
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-blue-400 mb-1.5">
          <Lock className="w-3.5 h-3.5" />
          <span>Security PIN Lock</span>
        </div>
        <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          {shop?.shopName || 'App Locked'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Enter your security PIN to access billing records
        </p>

        <form onSubmit={handleUnlock} className="mt-5 space-y-4">
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setError('');
            }}
            placeholder="••••"
            className="w-full text-center tracking-[0.5em] font-mono text-2xl py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            autoFocus
          />
          {error && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>}
          <button
            type="submit"
            className="w-full py-2.5 text-sm font-semibold rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors"
          >
            Unlock
          </button>
        </form>
      </div>
    </div>
  );
}
