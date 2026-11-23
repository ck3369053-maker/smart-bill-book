import React from 'react';
import { OFFICIAL_LOGO_SRC } from './BrandLogo';

interface SplashScreenProps {
  statusText?: string;
}

export function SplashScreen({ statusText = 'Loading your billing workspace...' }: SplashScreenProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 bg-gradient-to-b from-[#0F2342] via-[#0B2A6B] to-[#071B47] text-white select-none">
      <div className="flex flex-col items-center text-center max-w-xs w-full">
        {/* Official SMART BILL BOOK Logo — preserved 1:1 aspect ratio, zero cropping or stretching */}
        <div className="w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center mb-6">
          <img
            src={OFFICIAL_LOGO_SRC}
            alt="SMART BILL BOOK"
            className="w-full h-full object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.45)]"
            draggable={false}
          />
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          SMART <span className="text-[#FACC15]">BILL</span> BOOK
        </h1>
        <p className="mt-1.5 text-sm font-medium text-blue-100/90">
          Smart Billing, Easy Business Management.
        </p>

        {/* Subtle brand accent bar using original blue, yellow, and green colors */}
        <div className="mt-6 w-36 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#2563EB] via-[#FACC15] to-[#22C55E] animate-pulse" />
        </div>

        <p className="mt-3 text-xs text-blue-200/75 font-medium">{statusText}</p>
      </div>
    </div>
  );
}
