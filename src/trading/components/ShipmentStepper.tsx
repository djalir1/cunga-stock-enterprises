import { Check } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { cn } from '@/shared/lib/utils';
import { SHIPMENT_STEPS, type ShipmentStatus } from '../lib/shipments';

/** Ordered → Shipped → At port → Clearing → In warehouse (text under each step, the current one highlighted) */
export function ShipmentStepper({ status, compact = false }: { status: ShipmentStatus; compact?: boolean }) {
  const t = useT();
  const cur = SHIPMENT_STEPS.indexOf(status as typeof SHIPMENT_STEPS[number]);
  return (
    <ol className={cn('flex items-start w-full', compact ? 'gap-0.5' : 'gap-1')} aria-label={t('trading.shipments.progress')}>
      {SHIPMENT_STEPS.map((s, i) => {
        const done = cur >= 0 && i < cur;
        const now = i === cur;
        return (
          <li key={s} className="flex-1 min-w-0" aria-current={now ? 'step' : undefined}>
            <div className={cn('h-1.5 rounded-full', done || now ? (s === 'in_warehouse' && now ? 'bg-success' : 'bg-primary') : 'bg-muted')} />
            {!compact && (
              <p className={cn('mt-1 text-[11px] leading-tight truncate', now ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {done && <Check className="inline w-3 h-3 mr-0.5 -mt-0.5" aria-hidden />}{t(`status.${s}`)}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
