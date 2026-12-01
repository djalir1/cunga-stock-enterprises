import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { ErrorState } from '@/shared/components/DataView';

/**
 * Wraps a printable document: Back / Print bar on screen (hidden on paper), white page in light and dark mode,
 * and opens the print dialog once the data is in. `size` sets the paper: 80 mm thermal roll or A4.
 */
export function PrintFrame({ size, ready, error, children }: { size: '80mm' | 'A4'; ready: boolean; error?: unknown; children: ReactNode }) {
  const t = useT();
  const navigate = useNavigate();
  useEffect(() => {
    if (!ready) return;
    const h = setTimeout(() => window.print(), 400);
    return () => clearTimeout(h);
  }, [ready]);
  return (
    <div className="min-h-screen bg-muted/40 print:bg-white">
      <style>{`@page { size: ${size === '80mm' ? '80mm auto' : 'A4'}; margin: ${size === '80mm' ? '3mm' : '14mm'}; }
        @media print { body { background: #fff !important; } }`}</style>
      <div className="print:hidden sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
        <Button variant="ghost" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-2" aria-hidden />{t('common.back')}</Button>
        <Button onClick={() => window.print()} disabled={!ready}><Printer className="w-4 h-4 mr-2" aria-hidden />{t('common.print')}</Button>
      </div>
      <div className="py-6 print:py-0 px-2">
        {error ? <ErrorState error={error} /> : !ready ? <div className="max-w-xl mx-auto"><PageSkeleton /></div> : (
          <div className={size === '80mm'
            ? 'mx-auto w-[76mm] bg-white text-black p-3 shadow print:shadow-none print:p-0 font-mono text-[11px] leading-snug'
            : 'mx-auto w-full max-w-[210mm] bg-white text-black p-10 shadow print:shadow-none print:p-0 text-[13px]'}>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
