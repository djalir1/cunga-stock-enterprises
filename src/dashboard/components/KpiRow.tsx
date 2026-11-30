import { Banknote, Boxes, HandCoins, TrendingUp } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { KpiCard } from '@/shared/components/KpiCard';
import { formatMoneyShort, formatMoney, pctChange } from '@/shared/lib/format';
import type { Kpis } from '../hooks/useDashboard';

/** Total sales · Cash collected · Money owed to us · Stock value — each with change vs the previous period */
export function KpiRow({ data, loading, hideStock, links }: {
  data?: Kpis; loading?: boolean; hideStock?: boolean;
  links?: { sales?: string; cash?: string; receivables?: string; stock?: string };
}) {
  const t = useT();
  const s = data?.series ?? [];
  const vs = t('common.vsPrevious');
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <KpiCard title={t('dashboard.kpi.sales')} icon={TrendingUp} loading={loading} href={links?.sales}
        value={<span title={formatMoney(data?.sales)}>{formatMoneyShort(data?.sales)}</span>}
        change={data ? pctChange(data.sales, data.prev_sales) : undefined} changeLabel={vs} series={s.map(x => x.sales)} />
      <KpiCard title={t('dashboard.kpi.cash')} icon={Banknote} loading={loading} href={links?.cash}
        value={<span title={formatMoney(data?.cash)}>{formatMoneyShort(data?.cash)}</span>}
        change={data ? pctChange(data.cash, data.prev_cash) : undefined} changeLabel={vs} series={s.map(x => x.cash)} />
      <KpiCard title={t('dashboard.kpi.receivables')} icon={HandCoins} loading={loading} href={links?.receivables} upIsGood={false}
        value={<span title={formatMoney(data?.receivables)}>{formatMoneyShort(data?.receivables)}</span>}
        change={data ? pctChange(data.receivables, data.prev_receivables) : undefined} changeLabel={vs} series={s.map(x => x.receivables)} />
      {!hideStock && (
        <KpiCard title={t('dashboard.kpi.stock')} icon={Boxes} loading={loading} href={links?.stock} upIsGood={null}
          value={<span title={formatMoney(data?.stock_value)}>{formatMoneyShort(data?.stock_value)}</span>}
          change={data ? pctChange(data.stock_value, data.prev_stock_value) : undefined} changeLabel={vs} series={s.map(x => x.stock)} />
      )}
    </div>
  );
}
