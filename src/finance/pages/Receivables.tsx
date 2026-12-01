import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileDown, FileSpreadsheet, HandCoins } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { exportExcel, exportPdf, type ExportColumn } from '@/shared/lib/export';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import { DivisionFilter, FilterBar, Totals } from '../components/FilterBar';
import { num, type BalanceRow } from '../lib';

export interface CustomerOwes {
  customer_id: string; name: string; phone: string | null; credit_limit: number; divisions: string[];
  balance: number; overdue: number; oldest: string | null; a0: number; a31: number; a61: number; a90: number;
}

/** customer_balances (one row per customer and division) → one row per customer */
export function combineBalances(rows: BalanceRow[], divisionName: (id: string) => string): CustomerOwes[] {
  const m = new Map<string, CustomerOwes>();
  rows.forEach(r => {
    const c = m.get(r.customer_id) ?? { customer_id: r.customer_id, name: r.customer_name, phone: r.phone, credit_limit: num(r.credit_limit), divisions: [],
      balance: 0, overdue: 0, oldest: null, a0: 0, a31: 0, a61: 0, a90: 0 };
    c.divisions.push(`${divisionName(r.division_id)} ${formatMoney(r.balance)}`);
    c.balance += num(r.balance); c.overdue += num(r.overdue);
    c.a0 += num(r.age_0_30); c.a31 += num(r.age_31_60); c.a61 += num(r.age_61_90); c.a90 += num(r.age_90_plus);
    if (r.oldest_overdue_date && (!c.oldest || r.oldest_overdue_date < c.oldest)) c.oldest = r.oldest_overdue_date;
    m.set(r.customer_id, c);
  });
  return [...m.values()].sort((a, b) => b.balance - a.balance);
}

/** "Money owed to us": one combined balance per customer, split by division, with ageing */
export default function Receivables() {
  const t = useT();
  const navigate = useNavigate();
  const { can, settings, divisionById } = useAuth();
  const [division, setDivision] = useState('all');
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['receivables', division],
    queryFn: async () => {
      let qq = supabase.from('customer_balances').select('*');
      if (division !== 'all') qq = qq.eq('division_id', division);
      return must(await qq) as BalanceRow[];
    },
  });
  const rows = useMemo(() => combineBalances(q.data ?? [], id => divisionById(id)?.short_name ?? ''), [q.data, divisionById]);
  const shown = rows.filter(r => !search.trim() || r.name.toLowerCase().includes(search.trim().toLowerCase()));
  const sum = (k: keyof CustomerOwes) => shown.reduce((s, r) => s + num(r[k]), 0);

  const exportCols: ExportColumn<CustomerOwes>[] = [
    { header: t('common.customer'), value: r => r.name }, { header: t('common.phone'), value: r => r.phone },
    { header: t('finance.age.a0'), value: r => r.a0, numeric: true }, { header: t('finance.age.a31'), value: r => r.a31, numeric: true },
    { header: t('finance.age.a61'), value: r => r.a61, numeric: true }, { header: t('finance.age.a90'), value: r => r.a90, numeric: true },
    { header: t('common.overdue'), value: r => r.overdue, numeric: true }, { header: t('common.balance'), value: r => r.balance, numeric: true },
  ];
  const doExport = (kind: 'pdf' | 'xlsx') => {
    const o = { title: t('nav.pages.receivables'), subtitle: `${division === 'all' ? t('common.allDivisions') : divisionById(division)?.name} · ${formatDate(today())}`,
      columns: exportCols, rows: shown, fileName: `money-owed-${today()}`, company: settings?.company_name,
      summary: [[t('common.balance'), formatMoney(sum('balance'))], [t('common.overdue'), formatMoney(sum('overdue'))]] as [string, string][] };
    return kind === 'pdf' ? exportPdf(o) : exportExcel(o);
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.receivables')} description={t('finance.receivables.subtitle')}
        actions={can('reports.export') && rows.length > 0 && <>
          <Button variant="outline" className="gap-2" onClick={() => doExport('pdf')}><FileDown className="w-4 h-4" aria-hidden />{t('common.exportPdf')}</Button>
          <Button variant="outline" className="gap-2" onClick={() => doExport('xlsx')}><FileSpreadsheet className="w-4 h-4" aria-hidden />{t('common.exportExcel')}</Button>
        </>} />
      <FilterBar>
        <DivisionFilter value={division} onChange={setDivision} />
        <div className="col-span-2 md:col-span-1 space-y-1">
          <label htmlFor="f-search" className="text-xs font-medium">{t('common.search')}</label>
          <Input id="f-search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('common.searchPlaceholder')} className="h-10" />
        </div>
      </FilterBar>
      <Totals items={[
        { label: t('finance.receivables.total'), value: formatMoney(sum('balance')) },
        { label: t('common.overdue'), value: formatMoney(sum('overdue')), tone: 'bad' },
        { label: t('finance.age.a90'), value: formatMoney(sum('a90')), tone: sum('a90') > 0 ? 'bad' : undefined },
        { label: t('finance.receivables.customers'), value: shown.length },
      ]} />
      <DataView rows={q.isLoading ? undefined : shown} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={r => r.customer_id}
        onRowClick={r => navigate(`/customers/${r.customer_id}`)}
        empty={{ icon: HandCoins, title: t('finance.receivables.empty'), text: t('finance.receivables.emptyText') }}
        card={{
          primary: r => r.name,
          secondary: r => r.divisions.join(' · '),
          aside: r => <div><p className="font-bold tabular-nums">{formatMoney(r.balance)}</p>{r.overdue > 0 && <Pill tone="problem" icon={null}>{formatMoney(r.overdue)}</Pill>}</div>,
        }}
        columns={[
          { key: 'name', header: t('common.customer'), hideOnCard: true, cell: r => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.divisions.join(' · ')}</p></div> },
          { key: 'a0', header: t('finance.age.a0'), align: 'right', cell: r => formatMoney(r.a0) },
          { key: 'a31', header: t('finance.age.a31'), align: 'right', cell: r => formatMoney(r.a31) },
          { key: 'a61', header: t('finance.age.a61'), align: 'right', cell: r => formatMoney(r.a61) },
          { key: 'a90', header: t('finance.age.a90'), align: 'right', cell: r => <span className={r.a90 > 0 ? 'text-destructive font-semibold' : ''}>{formatMoney(r.a90)}</span> },
          { key: 'od', header: t('common.overdue'), align: 'right', hideOnCard: true, cell: r => (r.overdue > 0 ? <span className="text-destructive font-semibold">{formatMoney(r.overdue)}</span> : '—') },
          { key: 'oldest', header: t('finance.receivables.oldest'), cell: r => (r.oldest ? formatDate(r.oldest) : '—') },
          { key: 'bal', header: t('common.balance'), align: 'right', hideOnCard: true, cell: r => <span className="font-bold">{formatMoney(r.balance)}</span> },
        ]} />
    </div>
  );
}
