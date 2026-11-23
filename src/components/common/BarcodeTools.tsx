import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Printer, X } from 'lucide-react';
import { Product } from '../../types/models';
import { formatINR } from '../../utils/billingMath';
import { Modal } from './UiPrimitives';

/** Renders a real scannable Code128 SVG barcode using JsBarcode */
export function BarcodeSvg({ value, height = 42, width = 1.6 }: { value: string; height?: number; width?: number }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value.trim()) return;
    try {
      JsBarcode(svgRef.current, value.trim(), {
        format: 'CODE128',
        lineColor: '#0F172A',
        width,
        height,
        displayValue: true,
        fontSize: 11,
        margin: 4,
      });
    } catch {
      // Fallback if unsupported characters
    }
  }, [value, height, width]);

  if (!value.trim()) return null;
  return <svg ref={svgRef} className="max-w-full bg-white rounded p-1" />;
}

/** Real camera barcode scanner modal with graceful fallback if camera permission denied */
export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}) {
  const [error, setError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'sbb_barcode_scanner_region';

  useEffect(() => {
    if (!open) return;
    setError('');
    let stopped = false;

    const startCamera = async () => {
      try {
        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 120 } },
          (decodedText) => {
            if (!stopped && decodedText) {
              stopped = true;
              void scanner.stop().catch(() => {});
              onDetected(decodedText);
              onClose();
            }
          },
          () => {
            // Frame scan miss is normal
          }
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? `Camera unavailable (${err.message}). Enter barcode manually below.`
            : 'Camera permission unavailable. Enter barcode manually below.'
        );
      }
    };

    const timer = setTimeout(() => void startCamera(), 150);
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (scannerRef.current) {
        void scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [open, onDetected, onClose]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    setManualCode('');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Scan Product Barcode" subtitle="Point your camera at a barcode or enter code manually" size="sm">
      <div className="space-y-4">
        <div className="relative rounded-xl overflow-hidden bg-slate-950 min-h-[220px] flex items-center justify-center">
          <div id={regionId} className="w-full" />
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-slate-900/95 text-slate-200">
              <Camera className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-xs leading-relaxed text-slate-300">{error}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or type / USB-scan barcode here..."
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            autoFocus
          />
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            Find
          </button>
        </form>
      </div>
    </Modal>
  );
}

/** Printable Barcode Label Sheet Modal */
export function BarcodeLabelModal({
  open,
  onClose,
  product,
  shopName,
  currency,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  shopName: string;
  currency: string;
}) {
  const [copies, setCopies] = useState(6);
  if (!open || !product) return null;
  const codeValue = product.barcode || product.sku || product.productCode || product.id.slice(-8).toUpperCase();

  return (
    <Modal open={open} onClose={onClose} title="Print Barcode Labels" subtitle={`${product.name} · ${codeValue}`} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Copies:</label>
            <input
              type="number"
              min={1}
              max={48}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(48, Number(e.target.value) || 1)))}
              className="w-20 px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F2342] text-white hover:bg-[#16335E] whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print Labels
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          {Array.from({ length: copies }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-300 rounded-lg p-2.5 flex flex-col items-center text-center text-slate-900"
            >
              <span className="text-[10px] font-semibold tracking-wide text-slate-500 truncate max-w-full">
                {shopName}
              </span>
              <span className="text-xs font-bold truncate max-w-full mt-0.5">{product.name}</span>
              <div className="my-1">
                <BarcodeSvg value={codeValue} height={34} width={1.3} />
              </div>
              <span className="text-xs font-mono font-bold tabular-nums">
                MRP: {formatINR(product.sellingPrice, currency)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
