import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, FileDown, FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { KpiCard } from '@/shared/components/KpiCard';
import { Section } from '@/shared/components/Section';
import { HealthPill, Pill, StatusPill } from '@/shared/components/StatusPill';
import { PeriodSwitch, usePeriod } from '@/shared/components/PeriodSwitch';
import { SelectField } from '@/shared/forms/Fields';
import { useDivisionOptions } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { exportExcel, exportPdf, type ExportColumn } from '@/shared/lib/export';
import { formatCompact, formatDate, formatMoney, formatPct, formatQty } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';

type Tab = 'sales' | 'pnl' | 'stock' | 'receivables' | 'payables' | 'projects';
const TABS: Tab[] = ['sales', 'pnl', 'stock', 'receivables', 'payables', 'projects'];

interface Row { [k: string]: string | number | null }
interface Report { columns: (ExportColumn<Row> & { key: string })[]; rows: Row[]; summary?: [string, string][]; chart?: { d: string; total: number }[]; kpis?: { label: string; value: string }[] }

/** Group and division reports with PDF / Excel export. RLS limits each person to their divisions. */
export default function Reports() {
  const t = useT();
  const { can, settings, divisionById } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'sales') as Tab;
  const [period, setPeriod] = usePeriod('month');
  const divOpts = useDivisionOptions();
  const division = params.get('division') ?? 'all';
  const divId = division === 'all' ? null : division;
  const setParam = (k: string, v: string) => { const n = new URLSearchParams(params); n.set(k, v); setParams(n, { replace: true }); };
  const m = (n: unknown) => formatMoney(Number(n ?? 0));

  const q = useQuery({
    queryKey: ['reports', tab, period.from, period.to, division],
    queryFn: async (): Promise<Report> => {
      if (tab === 'sales') {
        const r = await rpc<{ by_day: { d: string; total: number; count: number }[]; by_product: Row[]; by_method: { method: string; amount: number }[] }>('report_sales_summary', { p_from: period.from, p_to: period.to, p_division: divId });
        const total = r.by_day.reduce((s, x) => s + Number(x.total), 0);
        return {
          chart: r.by_day, rows: r.by_product,
          kpis: [{ label: t('reports.salesTotal'), value: m(total) }, { label: t('reports.salesCount'), value: String(r.by_day.reduce((s, x) => s + Number(x.count), 0)) },
            ...r.by_method.map(x => ({ label: t(`status.method_${x.method}` as MessageKey), value: m(x.amount) }))],
          columns: [
            { key: 'product', header: t('common.product'), value: x => x.product as string },
            { key: 'qty', header: t('common.quantity'), value: x => formatQty(Number(x.qty), x.unit as string), numeric: true },
            { key: 'revenue', header: t('reports.revenue'), value: x => m(x.revenue), numeric: true },
            { key: 'cost', header: t('common.cost'), value: x => m(x.cost), numeric: true },
            { key: 'margin', header: t('common.margin'), value: x => m(x.margin), numeric: true },
            { key: 'pct', header: '%', value: x => formatPct(Number(x.revenue) ? (Number(x.margin) / Number(x.revenue)) * 100 : null), numeric: true },
          ],
          summary: [[t('reports.salesTotal'), m(total)]],
        };
      }
      if (tab === 'pnl') {
        const r = await rpc<Record<string, number> & { expenses: { category: string; amount: number }[] }>('report_pnl', { p_from: period.from, p_to: period.to, p_division: divId });
        const rows: Row[] = [
          { item: t('reports.pnl.revenue'), amount: r.revenue }, { item: t('reports.pnl.cogs'), amount: -r.cogs }, { item: t('reports.pnl.gross'), amount: r.gross_profit },
          ...r.expenses.map(e => ({ item: `${t('reports.pnl.expense')} · ${e.category}`, amount: -e.amount })),
          { item: t('reports.pnl.labour'), amount: -r.labour }, { item: t('reports.pnl.materials'), amount: -r.project_materials }, { item: t('reports.pnl.net'), amount: r.net_profit },
        ];
        return {
          rows, kpis: [{ label: t('reports.pnl.revenue'), value: m(r.revenue) }, { label: t('reports.pnl.gross'), value: m(r.gross_profit) },
            { label: t('reports.pnl.margin'), value: formatPct(r.gross_margin_pct) }, { label: t('reports.pnl.net'), value: m(r.net_profit) }],
          columns: [{ key: 'item', header: t('reports.pnl.item'), value: x => x.item as string }, { key: 'amount', header: t('common.amount'), value: x => m(x.amount), numeric: true }],
          summary: [[t('reports.pnl.vat'), m(r.vat)], [t('reports.pnl.net'), m(r.net_profit)]],
        };
      }
      if (tab === 'stock') {
        let s = supabase.from('product_stock').select('*').order('value', { ascending: false }).limit(1000);
        if (divId) s = s.eq('division_id', divId);
        const rows = must(await s) as Row[];
        const value = rows.reduce((a, x) => a + Number(x.value), 0);
        return {
          rows, kpis: [{ label: t('reports.stockValue'), value: m(value) }, { label: t('reports.lowItems'), value: String(rows.filter(x => x.is_low).length) },
            { label: t('reports.outItems'), value: String(rows.filter(x => x.is_out && Number(x.reorder_level) > 0).length) }],
          columns: [
            { key: 'name', header: t('common.product'), value: x => x.name as string }, { key: 'div', header: t('common.division'), value: x => divisionById(x.division_id as string)?.short_name ?? '' },
            { key: 'on', header: t('reports.onHand'), value: x => formatQty(Number(x.on_hand), x.base_unit as string), numeric: true },
            { key: 'cost', header: t('reports.unitCost'), value: x => m(x.cost_price), numeric: true }, { key: 'value', header: t('common.value'), value: x => m(x.value), numeric: true },
            { key: 'st', header: t('common.status'), value: x => (x.is_out ? t('reports.out') : x.is_low ? t('reports.low') : t('reports.ok')) },
          ],
          summary: [[t('reports.stockValue'), m(value)]],
        };
      }
      if (tab === 'receivables' || tab === 'payables') {
        let s = supabase.from(tab === 'receivables' ? 'customer_balances' : 'supplier_balances').select('*').order('balance', { ascending: false });
        if (divId) s = s.eq('division_id', divId);
        const rows = must(await s) as Row[];
        const total = rows.reduce((a, x) => a + Number(x.balance), 0); const over = rows.reduce((a, x) => a + Number(x.overdue), 0);
        return {
          rows, kpis: [{ label: t(tab === 'receivables' ? 'reports.owedToUs' : 'reports.weOwe'), value: m(total) }, { label: t('common.overdue'), value: m(over) }],
          columns: [
            { key: 'name', header: t(tab === 'receivables' ? 'common.customer' : 'common.supplier'), value: x => (x.customer_name ?? x.supplier_name) as string },
            { key: 'div', header: t('common.division'), value: x => divisionById(x.division_id as string)?.short_name ?? '' },
            { key: 'a1', header: '0–30', value: x => m(x.age_0_30), numeric: true }, { key: 'a2', header: '31–60', value: x => m(x.age_31_60), numeric: true },
            { key: 'a3', header: '61–90', value: x => m(x.age_61_90), numeric: true }, { key: 'a4', header: '90+', value: x => m(x.age_90_plus), numeric: true },
            { key: 'o', header: t('common.overdue'), value: x => m(x.overdue), numeric: true }, { key: 'b', header: t('common.total'), value: x => m(x.balance), numeric: true },
          ],
          summary: [[t('common.total'), m(total)], [t('common.overdue'), m(over)]],
        };
      }
      const rows = must(await supabase.from('project_costs').select('*').order('name')) as Row[];
      return {
        rows, kpis: [{ label: t('reports.projects.budget'), value: m(rows.reduce((a, x) => a + Number(x.budget), 0)) }, { label: t('reports.projects.actual'), value: m(rows.reduce((a, x) => a + Number(x.actual_cost), 0)) }],
        columns: [
          { key: 'name', header: t('reports.projects.project'), value: x => x.name as string }, { key: 'budget', header: t('reports.projects.budget'), value: x => m(x.budget), numeric: true },
          { key: 'mat', header: t('reports.projects.materials'), value: x => m(x.materials), numeric: true }, { key: 'lab', header: t('reports.projects.labour'), value: x => m(x.labour), numeric: true },
          { key: 'exp', header: t('reports.projects.expenses'), value: x => m(x.expenses), numeric: true }, { key: 'act', header: t('reports.projects.actual'), value: x => m(x.actual_cost), numeric: true },
          { key: 'sp', header: t('reports.projects.spent'), value: x => formatPct(Number(x.spent_pct)), numeric: true }, { key: 'pr', header: t('reports.projects.done'), value: x => formatPct(Number(x.progress_pct)), numeric: true },
          { key: 'h', header: t('common.status'), value: x => t(`status.${x.health}` as MessageKey) },
        ],
      };
    },
  });

  const title = t(`reports.tabs.${tab}` as MessageKey);
  const subtitle = `${divId ? divisionById(divId)?.name : t('common.allDivisions')} · ${tab === 'stock' || tab === 'receivables' || tab === 'payables' || tab === 'projects' ? formatDate(period.to) : `${formatDate(period.from)} – ${formatDate(period.to)}`}`;
  const exp = (k: 'pdf' | 'xlsx') => q.data && (k === 'pdf' ? exportPdf : exportExcel)({
    title, subtitle, columns: q.data.columns, rows: q.data.rows, summary: q.data.summary, company: settings?.company_name, fileName: `${tab}-${period.to}`,
  });
  const cell = (c: Report['columns'][number], x: Row) => {
    if (c.key === 'h') return x.health === 'closed' ? <Pill tone="neutral">{c.value(x)}</Pill> : <HealthPill status={x.health === 'over_budget' ? 'problem' : x.health === 'at_risk' ? 'watch' : 'good'} />;
    if (c.key === 'st') return <StatusPill status={x.is_out ? 'failed' : x.is_low ? 'pending' : 'completed'} />;
    return c.value(x);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <PageHeader title={t('nav.pages.reports')} description={t('reports.subtitle')}
        actions={can('reports.export') && q.data && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => exp('pdf')}><FileDown className="w-4 h-4 mr-2" aria-hidden />{t('common.exportPdf')}</Button>
            <Button variant="outline" onClick={() => exp('xlsx')}><FileSpreadsheet className="w-4 h-4 mr-2" aria-hidden />{t('common.exportExcel')}</Button>
          </div>
        )} />
      <Tabs value={tab} onValueChange={v => setParam('tab', v)}>
        <TabsList className="flex w-full overflow-x-auto justify-start h-auto">
          {TABS.map(k => <TabsTrigger key={k} value={k} className="shrink-0">{t(`reports.tabs.${k}` as MessageKey)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <div className="flex flex-wrap gap-3 items-start">
        <PeriodSwitch value={period} onChange={setPeriod} />
        {divOpts.length > 1 && <SelectField label={<span className="sr-only">{t('common.division')}</span>} className="w-56" value={division} onChange={v => setParam('division', v)}
          options={[{ value: 'all', label: t('common.allDivisions') }, ...divOpts]} />}
      </div>
      {q.data?.kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{q.data.kpis.map(k => <KpiCard key={k.label} title={k.label} value={k.value} />)}</div>
      )}
      {q.data?.chart && q.data.chart.length > 0 && (
        <Section title={t('reports.salesByDay')}>
          <div className="h-56 -ml-2" role="img" aria-label={t('reports.salesByDay')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={q.data.chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="d" tickFormatter={v => formatDate(v).slice(0, 6)} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} width={44} />
                <Tooltip formatter={(v: number) => formatMoney(v)} labelFormatter={v => formatDate(v as string)} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="total" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}
      <DataView rows={q.data?.rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={x => String(x.product_id ?? x.project_id ?? x.customer_id ?? x.supplier_id ?? '') + String(x.division_id ?? '') + String(x.item ?? x.product ?? x.sku ?? '')}
        empty={{ icon: BarChart3, title: t('reports.empty') }}
        card={q.data ? { primary: x => cell(q.data!.columns[0], x), aside: x => <span className="font-semibold tabular-nums">{cell(q.data!.columns[q.data!.columns.length - 1], x)}</span> } : undefined}
        columns={(q.data?.columns ?? []).map((c, i) => ({ key: c.key, header: c.header, align: c.numeric ? 'right' as const : undefined, hideOnCard: i === 0, cell: (x: Row) => cell(c, x) }))} />
    </div>
  );
}
