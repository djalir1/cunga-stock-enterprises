import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { cn } from '@/shared/lib/utils';
import { formatPct } from '@/shared/lib/format';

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
 * Headline number with its change vs the previous period (▲ / ▼ with colour + icon + text, never colour alone)
 * and a sparkline. `upIsGood` = false for numbers where going up is bad (money owed to us).
 */
export function KpiCard({ title, value, change, changeLabel, upIsGood = true, series, icon: Icon, loading, href, hint, className }: {
  title: string;
  value: ReactNode;
  /** % change vs previous period (null = nothing to compare) */
  change?: number | null;
  /** Read out with the change, e.g. "vs previous period" */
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
  const dir = change === null || change === undefined || Math.abs(change) < 0.05 ? 'flat' : change > 0 ? 'up' : 'down';
  const good = dir === 'flat' || upIsGood === null ? null : (dir === 'up') === upIsGood;
  const DeltaIcon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : Minus;
  const card = (
    <Card className={cn('h-full transition-all duration-200', href && 'hover:shadow-lg hover:-translate-y-0.5 cursor-pointer', className)}>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs sm:text-sm font-medium text-muted-foreground leading-tight">{title}</p>
          {Icon && <Icon className="w-4 h-4 text-muted-foreground/70 shrink-0" aria-hidden />}
        </div>
        {loading
          ? <Skeleton className="h-8 w-28 mt-2" />
          : <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight tabular-nums truncate">{value}</p>}
        <div className="mt-1 flex items-center gap-2 min-h-5">
          {!loading && change !== undefined && (
            <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold',
              good === null ? 'text-muted-foreground' : good ? 'text-success' : 'text-destructive')}>
              <DeltaIcon className="w-3.5 h-3.5" aria-hidden />
              {change === null ? '—' : formatPct(Math.abs(change), 0)}
              {changeLabel && <span className="sr-only"> {changeLabel}</span>}
            </span>
          )}
          {hint && !loading && <span className="text-xs text-muted-foreground truncate">{hint}</span>}
        </div>
        {series && !loading && (
          <Sparkline values={series} className="mt-2" tone={good === null ? 'primary' : good ? 'success' : 'destructive'} />
        )}
      </CardContent>
    </Card>
  );
  return href ? <Link to={href} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">{card}</Link> : card;
}
