import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { cn } from '@/shared/lib/utils';
import { formatPct } from '@/shared/lib/format';
import { useT } from '@/shared/i18n/I18nProvider';

/** Tiny line chart (no axes) for KPI cards */
export function Sparkline({ values, className, tone = 'primary' }: { values: number[]; className?: string; tone?: 'primary' | 'success' | 'destructive' | 'muted' }) {
  if (values.length < 2) return <div className={cn('h-8', className)} aria-hidden />;
  const w = 100; const h = 28;
  const min = Math.min(...values); const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`).join(' ');
  const stroke = { primary: 'hsl(var(--primary))', success: 'hsl(var(--success))', destructive: 'hsl(var(--destructive))', muted: 'hsl(var(--muted-foreground))' }[tone];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-8 w-full', className)} aria-hidden>
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={stroke} opacity={0.08} stroke="none" />
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth={1.8} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Headline number with its change vs the previous period, written out in words ("▲ 12% vs previous period"):
 * colour + arrow + text, never colour alone. `upIsGood` = false for numbers where going up is bad (money owed to us).
 */
export function KpiCard({ title, value, change, changeLabel, upIsGood = true, series, icon: Icon, loading, href, hint, className }: {
  title: string;
  value: ReactNode;
  /** % change vs previous period (null = nothing to compare) */
  change?: number | null;
  /** Shown after the change, e.g. "vs previous period" */
  changeLabel?: string;
  /** false: going up is bad (money owed); null: neither good nor bad */
  upIsGood?: boolean | null;
  series?: number[];
  icon?: LucideIcon;
  loading?: boolean;
  href?: string;
  hint?: ReactNode;
  className?: string;
}) {
  const t = useT();
  const dir = change === null || change === undefined || Math.abs(change) < 0.5 ? 'flat' : change > 0 ? 'up' : 'down';
  const good = dir === 'flat' || upIsGood === null ? null : (dir === 'up') === upIsGood;
  const DeltaIcon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : Minus;
  const card = (
    <Card className={cn('h-full transition-all duration-200', href && 'hover:shadow-md hover:border-primary/40 cursor-pointer', className)}>
      <CardContent className="p-4 sm:p-5 flex flex-col h-full">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" aria-hidden />
            </span>
          )}
          <p className="text-sm font-medium text-muted-foreground leading-tight min-w-0 break-words">{title}</p>
        </div>
        {loading
          ? <Skeleton className="h-8 w-28 mt-3" />
          : <p className="mt-3 text-2xl sm:text-[1.7rem] font-bold tracking-tight tabular-nums truncate leading-none">{value}</p>}
        {!loading && change !== undefined && (
          <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
            <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold tabular-nums',
              good === null ? 'bg-muted text-muted-foreground' : good ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive')}>
              <DeltaIcon className="w-3.5 h-3.5" aria-hidden />
              {change === null ? t('common.noComparison') : dir === 'flat' ? t('common.noChange') : formatPct(Math.abs(change), 0)}
            </span>
            {changeLabel && change !== null && <span className="text-muted-foreground">{changeLabel}</span>}
          </p>
        )}
        {hint && !loading && <p className="mt-1.5 text-xs text-muted-foreground truncate">{hint}</p>}
        {series && series.length > 1 && !loading && (
          <Sparkline values={series} className="mt-3" tone={good === null ? 'primary' : good ? 'success' : 'destructive'} />
        )}
      </CardContent>
    </Card>
  );
  return href ? <Link to={href} className="block h-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">{card}</Link> : card;
}
