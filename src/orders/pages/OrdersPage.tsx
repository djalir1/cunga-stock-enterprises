import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FileText, Globe2, Plus, Search, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { formatDate, formatMoney } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';
import { NewOrderDialog } from '../components/NewOrderDialog';
import { CreateDeliveryDialog } from '../components/DeliveryDialogs';
import { ORDER_SELECT, paymentState, type OrderRow } from '../lib/orders';

const PAGE = 25;
type StatusF = 'all' | 'completed' | 'pending_approval' | 'cancelled';
type DeliveryF = 'all' | 'pending' | 'delivered';
type PayF = 'all' | 'unpaid' | 'paid';

/** Wholesale / distributor orders of one division (Commodity Trading, Industrial Products) */
export default function OrdersPage({ division }: { division: DivisionCode }) {
  const t = useT();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { division: div, divisionId } = useDivision(division);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<StatusF>('all');
  const [delivery, setDelivery] = useState<DeliveryF>('all');
  const [pay, setPay] = useState<PayF>('all');
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const [deliverFor, setDeliverFor] = useState<OrderRow | null>(null);

  useEffect(() => { const h = setTimeout(() => { setTerm(search.trim()); setPage(0); }, 300); return () => clearTimeout(h); }, [search]);

  const q = useQuery({
    queryKey: ['orders', division, term, status, delivery, pay, page],
    enabled: !!divisionId,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('sales').select(ORDER_SELECT, { count: 'exact' })
        .eq('division_id', divisionId!).eq('kind', 'order').order('sale_date', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (term) query = query.or(`number.ilike.%${term}%,destination.ilike.%${term}%,ebm_receipt_no.ilike.%${term}%`);
      if (status !== 'all') query = query.eq('status', status);
      if (delivery !== 'all') query = query.eq('delivery_status', delivery);
      if (pay === 'unpaid') query = query.gt('balance', 0);
      if (pay === 'paid') query = query.lte('balance', 0);
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: (data ?? []) as unknown as OrderRow[], count: count ?? 0 };
    },
  });

  if (!div || !divisionId) return <NotAllowed />;
  const canSell = can('sales.create');
  const canDeliver = can('deliveries.manage');

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t(division === 'trading' ? 'nav.pages.tradingSales' : 'nav.pages.orders')}
        description={t(division === 'trading' ? 'orders.subtitleTrading' : 'orders.subtitleIndustrial')} viewOnly={!canSell}
        actions={<>
          {canDeliver && <Button variant="outline" className="gap-2" onClick={() => setDeliverFor({} as OrderRow)}><Truck className="w-4 h-4" aria-hidden />{t('orders.delivery.newTitle')}</Button>}
          {canSell && <Button className="gap-2" onClick={() => setCreating(true)}><Plus className="w-4 h-4" aria-hidden />{t('orders.new')}</Button>}
        </>} />

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('orders.searchPlaceholder')} className="pl-9 h-11" aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex">
          <Select value={status} onValueChange={v => { setStatus(v as StatusF); setPage(0); }}>
            <SelectTrigger className="h-11 sm:w-44" aria-label={t('common.status')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('orders.filters.allStatuses')}</SelectItem>
              <SelectItem value="completed">{t('status.completed')}</SelectItem>
              <SelectItem value="pending_approval">{t('status.pending_approval')}</SelectItem>
              <SelectItem value="cancelled">{t('status.cancelled')}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={delivery} onValueChange={v => { setDelivery(v as DeliveryF); setPage(0); }}>
            <SelectTrigger className="h-11 sm:w-40" aria-label={t('orders.delivery.title')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('orders.filters.allDeliveries')}</SelectItem>
              <SelectItem value="pending">{t('orders.filters.toDeliver')}</SelectItem>
              <SelectItem value="delivered">{t('status.delivered')}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={pay} onValueChange={v => { setPay(v as PayF); setPage(0); }}>
            <SelectTrigger className="h-11 sm:w-36" aria-label={t('common.paid')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('orders.filters.allPayments')}</SelectItem>
              <SelectItem value="unpaid">{t('orders.filters.unpaid')}</SelectItem>
              <SelectItem value="paid">{t('status.paid')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataView
        rows={q.data?.rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={o => o.id}
        onRowClick={o => navigate(`/sales/${o.id}`)}
        empty={{ icon: FileText, title: t('orders.empty'), text: t('orders.emptyText'),
          action: canSell ? <Button onClick={() => setCreating(true)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('orders.new')}</Button> : undefined }}
        card={{
          primary: o => o.customers?.name ?? t('common.walkIn'),
          secondary: o => `${o.number} · ${formatDate(o.sale_date)}${o.is_export ? ` · ${o.destination ?? ''}` : ''}`,
          aside: o => <span className="font-semibold tabular-nums">{formatMoney(o.total)}</span>,
        }}
        columns={[
          { key: 'no', header: t('common.number'), cell: o => <span className="font-medium">{o.number}</span>, hideOnCard: true },
          { key: 'date', header: t('common.date'), cell: o => formatDate(o.sale_date), hideOnCard: true },
          { key: 'cust', header: t('common.customer'), hideOnCard: true, cell: o => (
            <span className="flex items-center gap-1.5">{o.customers?.name ?? t('common.walkIn')}
              {o.is_export && <Pill tone="info" icon={Globe2}>{o.destination ?? t('orders.export')}</Pill>}</span>) },
          { key: 'total', header: t('common.total'), align: 'right', cell: o => formatMoney(o.total), hideOnCard: true },
          { key: 'bal', header: t('common.balance'), align: 'right', cell: o => <span className={Number(o.balance) > 0 ? 'font-semibold' : 'text-muted-foreground'}>{formatMoney(o.balance)}</span> },
          { key: 'pay', header: t('common.paid'), cell: o => <StatusPill status={paymentState(o)} /> },
          { key: 'status', header: t('common.status'), cell: o => o.status === 'completed'
            ? <StatusPill status={o.delivery_status === 'delivered' ? 'delivered' : 'pending'} />
            : <StatusPill status={o.status} /> },
          ...(canDeliver ? [{
            key: 'act', header: t('common.actions'), hideOnCard: true, // the phone card is itself a button; plan deliveries from the order page
            cell: (o: OrderRow) => (o.status === 'completed' && o.delivery_status === 'pending'
              ? <Button size="sm" variant="outline" className="gap-1" onClick={e => { e.stopPropagation(); setDeliverFor(o); }}>
                  <Truck className="w-3.5 h-3.5" aria-hidden />{t('orders.delivery.create')}</Button>
              : null),
          }] : []),
        ]}
        footer={<Pager page={page} pageSize={PAGE} total={q.data?.count ?? 0} onPage={setPage} />}
      />

      <NewOrderDialog open={creating} onOpenChange={setCreating} divisionId={divisionId} allowExport={division === 'trading'} />
      <CreateDeliveryDialog open={!!deliverFor} onOpenChange={o => { if (!o) setDeliverFor(null); }} divisionId={divisionId}
        order={deliverFor && deliverFor.id ? deliverFor : null} />
    </div>
  );
}
