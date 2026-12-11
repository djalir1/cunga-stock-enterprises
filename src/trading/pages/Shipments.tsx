import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Plus, Ship } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import { ShipmentStepper } from '../components/ShipmentStepper';
import { NewShipmentDialog } from '../components/ShipmentDialogs';
import { SHIPMENT_SELECT, daysLate, useLanded, type Shipment } from '../lib/shipments';

type Tab = 'open' | 'received' | 'all';

/** Imports and big purchases on their way: where each one is, when it lands, and what it really costs per kg */
export default function Shipments() {
  const { t, tc } = useI18n();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { divisionId } = useDivision('trading');
  const [tab, setTab] = useState<Tab>('open');
  const [creating, setCreating] = useState(false);

  const q = useQuery({
    queryKey: ['shipments', 'list', tab],
    enabled: !!divisionId,
    queryFn: async () => {
      let query = supabase.from('shipments').select(SHIPMENT_SELECT).eq('division_id', divisionId!).order('order_date', { ascending: false }).limit(200);
      if (tab === 'open') query = query.not('status', 'in', '(in_warehouse,cancelled)');
      if (tab === 'received') query = query.eq('status', 'in_warehouse');
      return must(await query) as unknown as Shipment[];
    },
  });
  const landed = useLanded((q.data ?? []).map(s => s.id));
  if (!divisionId) return <NotAllowed />;
  const d = today();
  const canManage = can('shipments.manage');

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.shipments')} description={t('trading.shipments.subtitle')} viewOnly={!canManage}
        actions={<>
          <Button asChild variant="outline" className="gap-2"><Link to="/trading/landed-cost"><Calculator className="w-4 h-4" aria-hidden />{t('nav.pages.landedCost')}</Link></Button>
          {canManage && <Button className="gap-2" onClick={() => setCreating(true)}><Plus className="w-4 h-4" aria-hidden />{t('trading.shipments.new')}</Button>}
        </>} />
      <Tabs value={tab} onValueChange={v => setTab(v as Tab)}>
        <TabsList className="grid grid-cols-3 w-full sm:w-auto sm:inline-grid">
          {(['open', 'received', 'all'] as Tab[]).map(k => <TabsTrigger key={k} value={k}>{t(`trading.shipments.tabs.${k}`)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <DataView
        rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={s => s.id}
        onRowClick={s => navigate(`/trading/shipments/${s.id}`)}
        empty={{ icon: Ship, title: t('trading.shipments.empty'), text: t('trading.shipments.emptyText') }}
        card={{
          primary: s => `${s.number} · ${s.origin_country}`,
          secondary: s => [s.suppliers?.name, s.expected_arrival && t('trading.shipments.eta', { date: formatDate(s.expected_arrival) })].filter(Boolean).join(' · '),
          aside: s => daysLate(s, d) > 0 ? <Pill tone="problem">{tc('trading.shipments.daysLate', daysLate(s, d))}</Pill> : <StatusPill status={s.status} />,
        }}
        columns={[
          { key: 'no', header: t('common.number'), hideOnCard: true, cell: s => <span className="font-medium">{s.number}</span> },
          { key: 'from', header: t('trading.shipments.origin'), hideOnCard: true, cell: s => (
            <div className="min-w-0"><p>{s.origin_country}</p><p className="text-xs text-muted-foreground truncate">{s.suppliers?.name ?? ''}</p></div>) },
          { key: 'step', header: t('common.status'), className: 'min-w-56', cell: s => <ShipmentStepper status={s.status} /> },
          { key: 'eta', header: t('trading.shipments.expectedArrival'), hideOnCard: true, cell: s => (
            <div className="flex flex-col gap-1 items-start">{formatDate(s.expected_arrival)}
              {daysLate(s, d) > 0 && <Pill tone="problem">{tc('trading.shipments.daysLate', daysLate(s, d))}</Pill>}</div>) },
          { key: 'qty', header: t('trading.shipments.quantity'), align: 'right', cell: s => {
            const l = landed.data?.get(s.id);
            return l ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(Number(l.total_qty) / 1000)} t` : '—';
          } },
          { key: 'perkg', header: t('trading.shipments.landedPerKg'), align: 'right', cell: s => {
            const l = landed.data?.get(s.id);
            return l?.landed_per_unit ? formatMoney(l.landed_per_unit) : '—';
          } },
        ]}
      />
      <NewShipmentDialog open={creating} onOpenChange={setCreating} divisionId={divisionId} />
    </div>
  );
}
