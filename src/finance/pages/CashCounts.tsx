import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Section } from '@/shared/components/Section';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { MoneyField, TextField, hasErrors } from '@/shared/forms/Fields';
import { LocationSelect } from '@/shared/forms/Pickers';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import { DivisionFilter, FilterBar } from '../components/FilterBar';
import { num, type CashCountRow } from '../lib';

/** End-of-day cash count: what the system expects (cash in − cash out − cash expenses) vs what is counted */
export default function CashCounts() {
  const t = useT();
  const { can, settings, divisionById } = useAuth();
  const tolerance = settings?.low_cash_difference_tolerance ?? 1000;
  const [loc, setLoc] = useState('');
  const [day, setDay] = useState(today());
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [division, setDivision] = useState('all');

  const expected = useQuery({
    queryKey: ['cash', 'expected', loc, day],
    enabled: !!loc && !!day,
    queryFn: () => rpc<number>('expected_cash', { p_location: loc, p_day: day }),
  });
  const history = useQuery({
    queryKey: ['cash', 'history', division],
    queryFn: async () => {
      let q = supabase.from('cash_counts').select('*, location:locations(name), counter:profiles!cash_counts_created_by_fkey(full_name)')
        .order('count_date', { ascending: false }).order('created_at', { ascending: false }).limit(100);
      if (division !== 'all') q = q.eq('division_id', division);
      return must(await q) as CashCountRow[];
    },
  });
  const save = useAction((p: Record<string, unknown>) => rpc<{ difference: number }>('record_cash_count', { p }), {
    success: r => (Math.abs(num(r.difference)) > tolerance ? t('finance.cash.savedDifference', { amount: formatMoney(r.difference) }) : t('finance.cash.saved')),
    invalidate: [['cash']],
    onSuccess: () => { setCounted(''); setNote(''); },
  });
  const submit = () => {
    const e = { loc: loc ? undefined : t('validation.pickOne'), counted: counted !== '' && Number(counted) >= 0 ? undefined : t('validation.required') };
    setErrors(e);
    if (!hasErrors(e)) save.mutate({ location_id: loc, count_date: day, counted: Number(counted), note });
  };
  const diff = counted !== '' && expected.data !== undefined ? Number(counted) - num(expected.data) : null;

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={t('nav.pages.cash')} description={t('finance.cash.subtitle')} />
      {can('cash.count') && (
        <Section title={t('finance.cash.countTitle')} description={t('finance.cash.countHint')}>
          <div className="grid sm:grid-cols-2 gap-3">
            <LocationSelect label={t('common.location')} types={['shop', 'warehouse', 'plant', 'office', 'site']} value={loc} onChange={setLoc} error={errors.loc} />
            <TextField label={t('common.date')} type="date" value={day} onChange={setDay} />
          </div>
          <div className="grid sm:grid-cols-3 gap-3 mt-3 items-end">
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">{t('finance.cash.expected')}</p>
              <p className="text-lg font-bold tabular-nums">{loc ? (expected.isLoading ? t('common.loading') : formatMoney(expected.data)) : '—'}</p>
            </div>
            <MoneyField label={t('finance.cash.counted')} value={counted} onChange={setCounted} error={errors.counted} required />
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">{t('finance.cash.difference')}</p>
              <p className={`text-lg font-bold tabular-nums ${diff !== null && Math.abs(diff) > tolerance ? 'text-destructive' : ''}`}>{diff === null ? '—' : formatMoney(diff)}</p>
            </div>
          </div>
          <TextField className="mt-3" label={t('common.note')} value={note} onChange={setNote} placeholder={t('finance.cash.noteHint')} />
          <div className="mt-4 flex justify-end">
            <Button onClick={submit} disabled={save.isPending} className="w-full sm:w-auto h-11">{save.isPending ? t('common.saving') : t('finance.cash.save')}</Button>
          </div>
        </Section>
      )}
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-base font-semibold">{t('finance.cash.history')}</h2>
      </div>
      <FilterBar><DivisionFilter value={division} onChange={setDivision} /></FilterBar>
      <DataView rows={history.data} loading={history.isLoading} error={history.error} onRetry={() => history.refetch()} rowKey={c => c.id}
        empty={{ icon: Banknote, title: t('finance.cash.empty'), text: t('finance.cash.emptyText') }}
        card={{
          primary: c => c.location?.name ?? '—',
          secondary: c => formatDate(c.count_date),
          aside: c => <DiffPill d={num(c.difference)} tolerance={tolerance} />,
        }}
        columns={[
          { key: 'date', header: t('common.date'), cell: c => formatDate(c.count_date), hideOnCard: true },
          { key: 'loc', header: t('common.location'), cell: c => c.location?.name ?? '—', hideOnCard: true },
          { key: 'div', header: t('common.division'), cell: c => divisionById(c.division_id)?.short_name ?? '—' },
          { key: 'exp', header: t('finance.cash.expected'), align: 'right', cell: c => formatMoney(c.expected) },
          { key: 'cnt', header: t('finance.cash.counted'), align: 'right', cell: c => formatMoney(c.counted) },
          { key: 'diff', header: t('finance.cash.difference'), align: 'right', hideOnCard: true, cell: c => <DiffPill d={num(c.difference)} tolerance={tolerance} /> },
          { key: 'who', header: t('common.who'), cell: c => c.counter?.full_name ?? '—' },
          { key: 'note', header: t('common.note'), cell: c => c.note ?? '—' },
        ]} />
    </div>
  );
}

function DiffPill({ d, tolerance }: { d: number; tolerance: number }) {
  const t = useT();
  if (Math.abs(d) <= tolerance) return <Pill tone="good">{d === 0 ? t('finance.cash.matches') : formatMoney(d)}</Pill>;
  return <Pill tone="problem">{formatMoney(d)}</Pill>;
}
