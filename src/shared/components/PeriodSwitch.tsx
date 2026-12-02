import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useT } from '@/shared/i18n/I18nProvider';
import { addDays, startOfMonth, startOfWeek, today } from '@/shared/lib/format';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { cn } from '@/shared/lib/utils';

export type PeriodKey = 'today' | 'week' | 'month' | 'custom';
export interface Period { key: PeriodKey; from: string; to: string }

function resolve(key: PeriodKey, from?: string | null, to?: string | null): Period {
  const d = today();
  if (key === 'today') return { key, from: d, to: d };
  if (key === 'week') return { key, from: startOfWeek(d), to: d };
  if (key === 'custom' && from && to && from <= to) return { key, from, to };
  if (key === 'custom') return { key, from: addDays(d, -29), to: d };
  return { key: 'month', from: startOfMonth(d), to: d };
}

/** Period kept in the address (?p=week) so a shared link or a reload keeps it */
export function usePeriod(defaultKey: PeriodKey = 'today'): [Period, (p: Period) => void] {
  const [params, setParams] = useSearchParams();
  const key = (params.get('p') as PeriodKey) || defaultKey;
  const period = useMemo(() => resolve(key, params.get('from'), params.get('to')), [key, params]);
  const set = (p: Period) => {
    const next = new URLSearchParams(params);
    next.set('p', p.key);
    if (p.key === 'custom') { next.set('from', p.from); next.set('to', p.to); } else { next.delete('from'); next.delete('to'); }
    setParams(next, { replace: true });
  };
  return [period, set];
}

/** Today · This week · This month · Custom */
export function PeriodSwitch({ value, onChange, className }: { value: Period; onChange: (p: Period) => void; className?: string }) {
  const t = useT();
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const opts: { key: PeriodKey; label: string }[] = [
    { key: 'today', label: t('common.today') }, { key: 'week', label: t('common.week') },
    { key: 'month', label: t('common.month') }, { key: 'custom', label: t('common.custom') },
  ];
  return (
    <div className={cn('space-y-2', className)}>
      <div role="radiogroup" aria-label={t('common.period')} className="flex gap-1 rounded-xl border border-border bg-muted/50 p-1 w-full sm:w-auto sm:inline-flex">
        {opts.map(o => (
          <button key={o.key} type="button" role="radio" aria-checked={value.key === o.key}
            onClick={() => onChange(o.key === 'custom' ? resolve('custom', from, to) : resolve(o.key))}
            className={cn('flex-auto rounded-lg px-1.5 sm:px-3 h-9 text-[13px] sm:text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap',
              value.key === o.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {o.label}
          </button>
        ))}
      </div>
      {value.key === 'custom' && (
        <div className="flex items-end gap-2">
          <div className="flex-1 sm:flex-none">
            <Label htmlFor="period-from" className="text-xs">{t('common.from')}</Label>
            <Input id="period-from" type="date" value={from} max={to} onChange={e => { setFrom(e.target.value); if (e.target.value && e.target.value <= to) onChange(resolve('custom', e.target.value, to)); }} />
          </div>
          <div className="flex-1 sm:flex-none">
            <Label htmlFor="period-to" className="text-xs">{t('common.to')}</Label>
            <Input id="period-to" type="date" value={to} min={from} max={today()} onChange={e => { setTo(e.target.value); if (e.target.value && from <= e.target.value) onChange(resolve('custom', from, e.target.value)); }} />
          </div>
        </div>
      )}
    </div>
  );
}
