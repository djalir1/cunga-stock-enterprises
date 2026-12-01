import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Calculator, FileDown, FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Section } from '@/shared/components/Section';
import { StatusPill, Pill } from '@/shared/components/StatusPill';
import { PeriodSwitch, usePeriod } from '@/shared/components/PeriodSwitch';
import { Button } from '@/shared/ui/button';
import { exportExcel, exportPdf } from '@/shared/lib/export';
import { formatDate, formatMoney, formatPct, formatQty } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';

interface Landed { shipment_id: string; number: string; status: string; currency: string; fx_rate: number; total_qty: number; goods_rwf: number; extra_costs: number; landed_total: number; landed_per_unit: number | null; by_type: Record<string, number> | null }
interface ProductMargin { product: string; sku: string; qty: number; unit: string; revenue: number; cost: number; margin: number }

/** For each shipment: what a kilo really cost to land. For each product: what it sold for per kilo, and the margin. */
export default function LandedCost() {
  const t = useT();
  const { can, settings } = useAuth();
  const { divisionId } = useDivision('trading');
  const [period, setPeriod] = usePeriod('month');
  const landed = useQuery({
    queryKey: ['landed', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('shipment_landed_costs').select('*').eq('division_id', divisionId!).order('number', { ascending: false })) as Landed[],
  });
  const margins = useQuery({
    queryKey: ['landed', 'margins', divisionId, period.from, period.to],
    enabled: !!divisionId,
    queryFn: async () => (await rpc<{ by_product: ProductMargin[] }>('report_sales_summary', { p_from: period.from, p_to: period.to, p_division: divisionId })).by_product,
  });
  const cols = [
    { header: t('common.product'), value: (r: ProductMargin) => r.product },
    { header: t('trading.landed.sold'), value: (r: ProductMargin) => formatQty(r.qty, r.unit), numeric: true },
    { header: t('trading.landed.pricePerKg'), value: (r: ProductMargin) => formatMoney(r.qty ? r.revenue / r.qty : 0), numeric: true },
    { header: t('trading.landed.costPerKg'), value: (r: ProductMargin) => formatMoney(r.qty ? r.cost / r.qty : 0), numeric: true },
    { header: t('common.margin'), value: (r: ProductMargin) => formatMoney(r.margin), numeric: true },
    { header: '%', value: (r: ProductMargin) => formatPct(r.revenue ? (r.margin / r.revenue) * 100 : null), numeric: true },
  ];
  const exp = (kind: 'pdf' | 'xlsx') => (kind === 'pdf' ? exportPdf : exportExcel)({
    title: t('nav.pages.landedCost'), subtitle: `${formatDate(period.from)} – ${formatDate(period.to)}`, columns: cols, rows: margins.data ?? [],
    fileName: `landed-cost-${period.from}`, company: settings?.company_name,
  });

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.landedCost')} description={t('trading.landed.subtitle')}
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />
      <Section title={t('trading.landed.byShipment')} description={t('trading.landed.byShipmentText')}>
        <DataView rows={landed.data} loading={landed.isLoading} error={landed.error} onRetry={() => landed.refetch()} rowKey={r => r.shipment_id}
          empty={{ icon: Calculator, title: t('trading.shipments.empty') }}
          card={{ primary: r => r.number, secondary: r => formatQty(r.total_qty, 'kg'), aside: r => <span className="font-semibold">{formatMoney(r.landed_per_unit)}/kg</span> }}
          columns={[
            { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <Link className="font-medium hover:underline" to={`/trading/shipments/${r.shipment_id}`}>{r.number}</Link> },
            { key: 's', header: t('common.status'), cell: r => <StatusPill status={r.status} /> },
            { key: 'q', header: t('common.quantity'), align: 'right', hideOnCard: true, cell: r => formatQty(r.total_qty, 'kg') },
            { key: 'g', header: t('trading.shipments.goodsValue'), align: 'right', cell: r => formatMoney(r.goods_rwf) },
            { key: 'c', header: t('trading.shipments.costs'), align: 'right', cell: r => formatMoney(r.extra_costs) },
            { key: 'b', header: t('trading.landed.breakdown'), hideOnCard: true, cell: r => (
              <div className="flex flex-wrap gap-1">{Object.entries(r.by_type ?? {}).map(([k, v]) => <Pill key={k} tone="neutral" icon={null}>{t(`status.cost_${k}` as MessageKey)} {formatMoney(v)}</Pill>)}</div>) },
            { key: 'l', header: t('trading.shipments.landedPerKg'), align: 'right', hideOnCard: true, cell: r => <b>{formatMoney(r.landed_per_unit)}</b> },
          ]} />
      </Section>
      <Section title={t('trading.landed.byProduct')} description={t('trading.landed.byProductText')}
        action={can('reports.export') && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => exp('pdf')}><FileDown className="w-4 h-4 mr-1" aria-hidden />{t('common.exportPdf')}</Button>
            <Button size="sm" variant="outline" onClick={() => exp('xlsx')}><FileSpreadsheet className="w-4 h-4 mr-1" aria-hidden />{t('common.exportExcel')}</Button>
          </div>
        )}>
        <DataView rows={margins.data} loading={margins.isLoading} error={margins.error} onRetry={() => margins.refetch()} rowKey={r => r.sku}
          empty={{ icon: Calculator, title: t('trading.landed.noSales') }}
          card={{ primary: r => r.product, secondary: r => formatQty(r.qty, r.unit), aside: r => <span className="font-semibold">{formatPct(r.revenue ? (r.margin / r.revenue) * 100 : null)}</span> }}
          columns={cols.map((c, i) => ({ key: String(i), header: c.header, align: c.numeric ? 'right' as const : undefined, hideOnCard: i === 0, cell: (r: ProductMargin) => c.value(r) }))} />
      </Section>
    </div>
  );
}
