import React from 'react';

export const OFFICIAL_LOGO_SRC = '/smart-bill-book-logo.png';

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  darkText?: boolean;
}

export function BrandLogo({ size = 38, showWordmark = true, darkText = false }: BrandLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <img
        src={OFFICIAL_LOGO_SRC}
        alt="SMART BILL BOOK Logo"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 aspect-square object-contain drop-shadow-xs"
        draggable={false}
      />
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight text-base whitespace-nowrap ${
            darkText ? 'text-slate-900 dark:text-white' : 'text-white'
          }`}
        >
          SMART BILL BOOK
        </span>
      )}
    </div>
  );
}
