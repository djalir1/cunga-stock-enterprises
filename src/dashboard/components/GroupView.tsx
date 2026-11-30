import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { Section } from '@/shared/components/Section';
import { Skeleton } from '@/shared/ui/skeleton';
import { formatCompact, formatDate, formatMoney, formatMoneyShort, formatPct } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';
import type { GroupView as G } from '../hooks/useDashboard';

// Division series colours: existing theme tokens only
const COLORS: Record<DivisionCode, string> = {
  construction: 'hsl(var(--primary))', hardware: 'hsl(var(--accent))', trading: 'hsl(var(--warning))', industrial: 'hsl(var(--success))',
};

function TopList({ rows, empty }: { rows: { key: string; name: string; sub?: string; value: string; to?: string }[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground py-2">{empty}</p>;
  return (
    <ol className="space-y-2">
      {rows.map((r, i) => (
        <li key={r.key} className="flex items-center gap-3 text-sm">
          <span className="w-6 h-6 rounded-full bg-muted text-xs font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
          <div className="min-w-0 flex-1">
            {r.to ? <Link to={r.to} className="truncate block hover:underline">{r.name}</Link> : <span className="truncate block">{r.name}</span>}
            {r.sub && <span className="text-xs text-muted-foreground">{r.sub}</span>}
          </div>
          <span className="font-semibold tabular-nums shrink-0">{r.value}</span>
        </li>
      ))}
    </ol>
  );
}

/** Below the fold: sales by division over time, margin per division, cash position, top customers / products / debtors */
export function GroupView({ data, loading }: { data?: G; loading?: boolean }) {
  const t = useT();
  const { divisionByCode } = useAuth();
  if (loading && !data) return <div className="grid lg:grid-cols-2 gap-4"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>;
  if (!data) return null;
  const codes = Array.from(new Set(data.sales_by_division.map(r => r.code)));
  const buckets = Array.from(new Set(data.sales_by_division.map(r => r.b))).sort();
  const chart = buckets.map(b => ({ b, ...Object.fromEntries(codes.map(c => [c, data.sales_by_division.find(r => r.b === b && r.code === c)?.total ?? 0])) }));
  const name = (c: DivisionCode) => divisionByCode(c)?.short_name ?? c;
  const cashTotal = data.cash_position.reduce((s, r) => s + r.cash + r.momo + r.bank, 0);

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <Section title={t('dashboard.group.salesByDivision')} className="lg:col-span-2">
        {chart.length === 0 ? <p className="text-sm text-muted-foreground py-8 text-center">{t('dashboard.group.noSales')}</p> : (
          <div className="h-64 -ml-2" role="img" aria-label={t('dashboard.group.salesByDivision')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="b" tickFormatter={v => formatDate(v).slice(0, 6)} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} width={44} />
                <Tooltip formatter={(v: number, n: string) => [formatMoney(v), name(n as DivisionCode)]} labelFormatter={v => formatDate(v as string)}
                  contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                <Legend formatter={v => name(v as DivisionCode)} wrapperStyle={{ fontSize: 12 }} />
                {codes.map(c => <Bar key={c} dataKey={c} stackId="s" fill={COLORS[c]} radius={0} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>

      <Section title={t('dashboard.group.margin')}>
        <ul className="space-y-3">
          {data.margin_by_division.map(m => (
            <li key={m.code}>
              <div className="flex justify-between text-sm"><span>{name(m.code)}</span><span className="font-semibold tabular-nums">{formatPct(m.margin_pct)}</span></div>
              <div className="h-2 rounded-full bg-muted mt-1 overflow-hidden" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, m.margin_pct ?? 0))}%`, background: COLORS[m.code] }} />
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{t('dashboard.group.salesOf', { amount: formatMoneyShort(m.sales) })}</p>
            </li>
          ))}
          {data.margin_by_division.length === 0 && <li className="text-sm text-muted-foreground">{t('dashboard.group.noSales')}</li>}
        </ul>
      </Section>

      <Section title={t('dashboard.group.cash')} description={t('dashboard.group.cashTotal', { amount: formatMoney(cashTotal) })} className="lg:col-span-3">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground text-left">
                <th className="font-medium py-1.5 px-1">{t('common.division')}</th>
                <th className="font-medium py-1.5 px-1 text-right">{t('dashboard.group.cashOnHand')}</th>
                <th className="font-medium py-1.5 px-1 text-right">{t('dashboard.group.momo')}</th>
                <th className="font-medium py-1.5 px-1 text-right">{t('dashboard.group.bank')}</th>
                <th className="font-medium py-1.5 px-1 text-right">{t('common.total')}</th>
              </tr>
            </thead>
            <tbody>
              {data.cash_position.map(r => (
                <tr key={r.code} className="border-t border-border">
                  <td className="py-2 px-1">{r.name}</td>
                  <td className="py-2 px-1 text-right tabular-nums">{formatMoneyShort(r.cash)}</td>
                  <td className="py-2 px-1 text-right tabular-nums">{formatMoneyShort(r.momo)}</td>
                  <td className="py-2 px-1 text-right tabular-nums">{formatMoneyShort(r.bank)}</td>
                  <td className="py-2 px-1 text-right tabular-nums font-semibold">{formatMoneyShort(r.cash + r.momo + r.bank)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={t('dashboard.group.topCustomers')}>
        <TopList empty={t('dashboard.group.none')} rows={data.top_customers.map(c => ({ key: c.id, name: c.name, value: formatMoneyShort(c.total), to: `/customers/${c.id}` }))} />
      </Section>
      <Section title={t('dashboard.group.topProducts')}>
        <TopList empty={t('dashboard.group.none')} rows={data.top_products.map(p => ({ key: p.id, name: p.name, sub: p.division, value: formatMoneyShort(p.total) }))} />
      </Section>
      <Section title={t('dashboard.group.topDebtors')} link="/finance/receivables" linkLabel={t('common.seeAll')}>
        <TopList empty={t('dashboard.group.none')} rows={data.top_debtors.map(d => ({
          key: d.id, name: d.name, sub: d.overdue > 0 ? t('dashboard.group.overdueAmount', { amount: formatMoneyShort(d.overdue) }) : undefined,
          value: formatMoneyShort(d.balance), to: `/customers/${d.id}`,
        }))} />
      </Section>
    </div>
  );
}
