import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Image as ImageIcon, Plus, Printer, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, useAction, useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { signedUrl } from '@/shared/lib/image';
import { formatDate, formatDateTime, today } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';
import { CreateDeliveryDialog, MarkDeliveredDialog } from '../components/DeliveryDialogs';

interface DeliveryRow {
  id: string; number: string; sale_id: string | null; customer_id: string | null; vehicle: string | null; driver: string | null;
  driver_phone: string | null; route: string | null; destination: string | null; status: 'pending' | 'out' | 'delivered' | 'failed';
  scheduled_date: string; dispatched_at: string | null; delivered_at: string | null; received_by_name: string | null; proof_path: string | null;
  notes: string | null; customers: { name: string } | null; sales: { number: string; total: number } | null;
}
type Tab = 'open' | 'delivered' | 'failed' | 'all';
const PAGE = 25;

/** Vehicles on the road: plan, dispatch, and confirm with the name of who signed and a photo */
export default function DeliveriesPage({ division }: { division: DivisionCode }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { division: div, divisionId } = useDivision(division);
  const [tab, setTab] = useState<Tab>('open');
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<DeliveryRow | null>(null);

  const q = useQuery({
    queryKey: ['deliveries', division, tab, page],
    enabled: !!divisionId,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('deliveries').select('*, customers(name), sales(number, total)', { count: 'exact' })
        .eq('division_id', divisionId!).order('scheduled_date', { ascending: tab === 'open' }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (tab === 'open') query = query.in('status', ['pending', 'out']);
      if (tab === 'delivered') query = query.eq('status', 'delivered');
      if (tab === 'failed') query = query.eq('status', 'failed');
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: (data ?? []) as unknown as DeliveryRow[], count: count ?? 0 };
    },
  });

  const dispatch = useAction(async (id: string) => { must(await supabase.from('deliveries').update({ status: 'out' }).eq('id', id)); },
    { success: t('orders.delivery.outToast'), invalidate: [['deliveries']] });

  if (!div || !divisionId) return <NotAllowed />;
  const canManage = can('deliveries.manage');
  const late = (d: DeliveryRow) => (d.status === 'pending' || d.status === 'out') && d.scheduled_date < today();
  const openProof = async (path: string) => {
    const url = await signedUrl('proofs', path);
    if (url) window.open(url, '_blank', 'noopener'); else toast.error(t('errors.loadFailed'));
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.deliveries')} description={t('orders.delivery.subtitle')} viewOnly={!canManage}
        actions={canManage && <Button className="gap-2" onClick={() => setCreating(true)}><Plus className="w-4 h-4" aria-hidden />{t('orders.delivery.newTitle')}</Button>} />
      <Tabs value={tab} onValueChange={v => { setTab(v as Tab); setPage(0); }}>
        <TabsList className="grid grid-cols-4 w-full sm:w-auto sm:inline-grid">
          {(['open', 'delivered', 'failed', 'all'] as Tab[]).map(k => <TabsTrigger key={k} value={k}>{t(`orders.delivery.tabs.${k}`)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <DataView
        rows={q.data?.rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={d => d.id}
        empty={{ icon: Truck, title: t('orders.delivery.empty'), text: t('orders.delivery.emptyText') }}
        card={{
          primary: d => d.customers?.name ?? d.destination ?? d.number,
          secondary: d => [d.number, d.sales?.number, formatDate(d.scheduled_date)].filter(Boolean).join(' · '),
          aside: d => <div className="flex flex-col items-end gap-1"><StatusPill status={d.status} />{late(d) && <Pill tone="problem">{t('orders.delivery.late')}</Pill>}</div>,
        }}
        columns={[
          { key: 'no', header: t('common.number'), hideOnCard: true, cell: d => <span className="font-medium">{d.number}</span> },
          { key: 'cust', header: t('common.customer'), hideOnCard: true, cell: d => (
            <div className="min-w-0"><p className="truncate">{d.customers?.name ?? '—'}</p>
              {d.sale_id && <Link to={`/sales/${d.sale_id}`} className="text-xs text-primary hover:underline">{d.sales?.number}</Link>}</div>) },
          { key: 'date', header: t('orders.delivery.date'), hideOnCard: true, cell: d => formatDate(d.scheduled_date) },
          { key: 'veh', header: t('orders.delivery.vehicleDriver'), cell: d => [d.vehicle, d.driver].filter(Boolean).join(' · ') || '—' },
          { key: 'dest', header: t('orders.delivery.destination'), cell: d => d.destination ?? d.route ?? '—' },
          { key: 'status', header: t('common.status'), hideOnCard: true, cell: d => (
            <div className="flex flex-wrap gap-1"><StatusPill status={d.status} />{late(d) && <Pill tone="problem">{t('orders.delivery.late')}</Pill>}</div>) },
          { key: 'proof', header: t('orders.delivery.proof'), cell: d => d.status === 'delivered'
            ? <span className="text-sm">{d.received_by_name ?? '—'}{d.delivered_at && <span className="block text-xs text-muted-foreground">{formatDateTime(d.delivered_at)}</span>}</span>
            : d.status === 'failed' ? <span className="text-sm text-muted-foreground">{d.notes ?? '—'}</span> : '—' },
          { key: 'act', header: t('common.actions'), cell: d => (
            <div className="flex flex-wrap gap-1.5" onClick={e => e.stopPropagation()}>
              {canManage && d.status === 'pending' && (
                <Button size="sm" variant="outline" className="gap-1" disabled={dispatch.isPending} onClick={() => dispatch.mutate(d.id)}>
                  <Truck className="w-3.5 h-3.5" aria-hidden />{t('orders.delivery.markOut')}</Button>
              )}
              {canManage && (d.status === 'pending' || d.status === 'out') && (
                <Button size="sm" className="gap-1" onClick={() => setConfirming(d)}><CheckCircle2 className="w-3.5 h-3.5" aria-hidden />{t('orders.delivery.confirm')}</Button>
              )}
              {d.proof_path && (
                <Button size="sm" variant="ghost" className="gap-1" onClick={() => openProof(d.proof_path!)}><ImageIcon className="w-3.5 h-3.5" aria-hidden />{t('orders.delivery.viewProof')}</Button>
              )}
              <Button size="sm" variant="ghost" className="gap-1" asChild>
                <Link to={`/print/delivery/${d.id}`}><Printer className="w-3.5 h-3.5" aria-hidden />{t('orders.delivery.note')}</Link>
              </Button>
            </div>) },
        ]}
        footer={<Pager page={page} pageSize={PAGE} total={q.data?.count ?? 0} onPage={setPage} />}
      />
      <CreateDeliveryDialog open={creating} onOpenChange={setCreating} divisionId={divisionId} />
      <MarkDeliveredDialog open={!!confirming} onOpenChange={o => { if (!o) setConfirming(null); }} deliveryId={confirming?.id ?? null}
        title={confirming ? `${confirming.number} · ${confirming.customers?.name ?? ''}` : ''} />
    </div>
  );
}
