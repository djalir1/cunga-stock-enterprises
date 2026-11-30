import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { DIVISION_ICON } from '@/shared/nav/sections';
import { HealthPill } from '@/shared/components/StatusPill';
import { Card, CardContent } from '@/shared/ui/card';
import { formatMoneyShort, formatPct } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import type { MessageKey } from '@/shared/i18n/messages';
import type { DivisionCard } from '../hooks/useDashboard';

/** The 3 numbers that matter most for each kind of business */
function keyNumbers(d: DivisionCard, t: (k: MessageKey, v?: Record<string, string | number>) => string): { label: string; value: string; bad?: boolean }[] {
  const sales = { label: t('dashboard.card.sales'), value: formatMoneyShort(d.sales) };
  const margin = { label: t('dashboard.card.margin'), value: formatPct(d.gross_margin_pct) };
  switch (d.code) {
    case 'construction': return [
      { label: t('dashboard.card.collected'), value: formatMoneyShort(d.extra.collected ?? 0) },
      { label: t('dashboard.card.projectsActive'), value: String(d.extra.projects_active ?? 0) },
      { label: t('dashboard.card.budgetUsed'), value: d.extra.budget ? formatPct((d.extra.actual_cost / d.extra.budget) * 100, 0) : '—', bad: d.projects_over_budget > 0 },
    ];
    case 'hardware': return [sales, margin, { label: t('dashboard.card.lowStock'), value: String(d.low_stock + d.out_of_stock), bad: d.out_of_stock > 0 }];
    case 'trading': return [sales, { label: t('dashboard.card.stockTonnes'), value: `${d.extra.stock_tonnes ?? 0} t` },
      { label: t('dashboard.card.shipmentsLate'), value: String(d.shipments_delayed), bad: d.shipments_delayed > 0 }];
    case 'industrial': return [sales, margin, { label: t('dashboard.card.deliveriesPending'), value: String(d.extra.deliveries_pending ?? 0) }];
    default: return [sales, margin, { label: t('dashboard.card.overdue'), value: formatMoneyShort(d.overdue) }];
  }
}

/** One division at a glance: Good / Watch / Problem, why, and its 3 key numbers. Tap → the division dashboard. */
export function DivisionHealthCard({ d }: { d: DivisionCard }) {
  const t = useT();
  const Icon = DIVISION_ICON[d.code];
  const nums = keyNumbers(d, t);
  const reason = d.reasons[0];
  return (
    <Link to={`/${d.code}`} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring group">
      <Card className={cn('h-full transition-all hover:shadow-lg hover:-translate-y-0.5 border-l-4',
        d.status === 'good' ? 'border-l-success' : d.status === 'watch' ? 'border-l-warning' : 'border-l-destructive')}>
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><Icon className="w-5 h-5" aria-hidden /></span>
              <div className="min-w-0">
                <p className="font-semibold leading-tight truncate">{d.short_name}</p>
                {d.change_pct !== null && (
                  <p className={cn('text-xs font-medium inline-flex items-center gap-0.5', d.change_pct >= 0 ? 'text-success' : 'text-destructive')}>
                    {d.change_pct >= 0 ? <ArrowUpRight className="w-3 h-3" aria-hidden /> : <ArrowDownRight className="w-3 h-3" aria-hidden />}
                    {t('dashboard.card.salesChange', { pct: formatPct(Math.abs(d.change_pct), 0) })}
                  </p>
                )}
              </div>
            </div>
            <HealthPill status={d.status} />
          </div>
          <dl className="grid grid-cols-3 gap-2 mt-4">
            {nums.map(n => (
              <div key={n.label} className="min-w-0">
                <dt className="text-[11px] text-muted-foreground leading-tight truncate">{n.label}</dt>
                <dd className={cn('text-sm font-bold tabular-nums truncate', n.bad && 'text-destructive')}>{n.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{reason ? t(`dashboard.reason.${reason.k}` as MessageKey, { v: reason.k === 'overdue' ? formatMoneyShort(reason.v) : Math.abs(reason.v) }) : t('dashboard.reason.none')}</span>
            <ChevronRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
