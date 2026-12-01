import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CalendarClock, PackageCheck, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { usePageCrumb } from '@/shared/layout/breadcrumbs';
import { PageHeader } from '@/shared/components/PageHeader';
import { Field, Section } from '@/shared/components/Section';
import { ErrorState } from '@/shared/components/DataView';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { FormDialog } from '@/shared/forms/FormDialog';
import { TextField } from '@/shared/forms/Fields';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { formatDate, formatMoney, formatQty, today } from '@/shared/lib/format';
import { ShipmentStepper } from '../components/ShipmentStepper';
import { AddCostDialog, AddShipmentLineDialog } from '../components/ShipmentDialogs';
import { COST_TYPES, SHIPMENT_SELECT, daysLate, nextStatus, useLanded, type Shipment, type ShipmentCost, type ShipmentLine } from '../lib/shipments';

const DATE_FOR: Record<string, string | null> = { shipped: 'shipped_date', at_port: null, clearing: null };

export default function ShipmentDetail() {
  const { t, tc } = useI18n();
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const [addLine, setAddLine] = useState(false);
  const [addCost, setAddCost] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [eta, setEta] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['shipments', 'one', id],
    queryFn: async () => {
      const [s, lines, costs] = await Promise.all([
        supabase.from('shipments').select(SHIPMENT_SELECT).eq('id', id!).maybeSingle(),
        supabase.from('shipment_lines').select('*, products(name, base_unit, track_grades)').eq('shipment_id', id!).order('created_at'),
        supabase.from('shipment_costs').select('*').eq('shipment_id', id!).order('incurred_on'),
      ]);
      return { s: must(s) as unknown as Shipment | null, lines: must(lines) as unknown as ShipmentLine[], costs: must(costs) as ShipmentCost[] };
    },
  });
  const landed = useLanded(id ? [id] : []);
  const l = id ? landed.data?.get(id) : undefined;
  usePageCrumb(q.data?.s?.number);
  const inv = [['shipments']];

  const advance = useAction(async (to: string) => {
    const field = DATE_FOR[to];
    must(await supabase.from('shipments').update({ status: to, ...(field ? { [field]: today() } : {}) }).eq('id', id!));
  }, { success: t('common.updated'), invalidate: inv });
  const saveEta = useAction(async (d: string) => { must(await supabase.from('shipments').update({ expected_arrival: d }).eq('id', id!)); },
    { success: t('common.updated'), invalidate: inv, onSuccess: () => setEta(null) });
  const removeLine = useAction(async (lineId: string) => { must(await supabase.from('shipment_lines').delete().eq('id', lineId)); }, { invalidate: inv });
  const removeCost = useAction(async (costId: string) => { must(await supabase.from('shipment_costs').delete().eq('id', costId)); }, { invalidate: inv });
  const receive = useAction(() => rpc<{ landed_total: number }>('receive_shipment', { p_id: id }),
    { success: r => t('trading.shipments.receivedToast', { amount: formatMoney(r.landed_total) }), invalidate: [...inv, ['stock-levels'], ['products']], onSuccess: () => setReceiving(false) });

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading || !q.data) return <PageSkeleton />;
  const s = q.data.s;
  if (!s) return <ErrorState error={new Error('not found')} />;
  const canManage = can('shipments.manage');
  const open = s.status !== 'in_warehouse' && s.status !== 'cancelled';
  const next = nextStatus(s.status);
  const late = daysLate(s, today());
  const goodsRwf = Number(l?.goods_rwf ?? 0);
  const extra = Number(l?.extra_costs ?? 0);

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link to="/trading/shipments"><ArrowLeft className="w-4 h-4 mr-1" aria-hidden />{t('nav.pages.shipments')}</Link></Button>
      <PageHeader
        title={<span className="flex items-center gap-2 flex-wrap">{s.number}<StatusPill status={s.status} />{late > 0 && <Pill tone="problem">{tc('trading.shipments.daysLate', late)}</Pill>}</span>}
        description={[s.origin_country, s.suppliers?.name, s.container_no].filter(Boolean).join(' · ')}
        actions={canManage && open && <>
          <Button variant="outline" className="gap-2" onClick={() => setEta(s.expected_arrival ?? today())}><CalendarClock className="w-4 h-4" aria-hidden />{t('trading.shipments.changeEta')}</Button>
          {next && <Button variant="outline" className="gap-2" disabled={advance.isPending} onClick={() => advance.mutate(next)}>
            {t('trading.shipments.markAs', { status: t(`status.${next}`) })}<ArrowRight className="w-4 h-4" aria-hidden /></Button>}
          {s.status !== 'ordered' && <Button className="gap-2" onClick={() => setReceiving(true)}><PackageCheck className="w-4 h-4" aria-hidden />{t('trading.shipments.receive')}</Button>}
        </>} />

      <Section title={t('trading.shipments.progress')}>
        <ShipmentStepper status={s.status} />
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-sm">
          <Field label={t('trading.shipments.orderDate')}>{formatDate(s.order_date)}</Field>
          <Field label={t('trading.shipments.shippedDate')}>{formatDate(s.shipped_date)}</Field>
          <Field label={t('trading.shipments.expectedArrival')}>{formatDate(s.expected_arrival)}</Field>
          <Field label={t('trading.shipments.arrivedDate')}>{formatDate(s.arrived_date)}</Field>
          <Field label={t('trading.shipments.port')}>{s.port ?? '—'}</Field>
          <Field label={t('trading.shipments.warehouse')}>{s.warehouse?.name ?? '—'}</Field>
          <Field label={t('trading.shipments.currency')}>{s.currency}</Field>
          <Field label={t('trading.shipments.fxRate')}>{formatMoney(s.fx_rate, 2)}</Field>
        </dl>
        {s.notes && <p className="text-sm text-muted-foreground mt-3">{s.notes}</p>}
      </Section>

      <div className="grid lg:grid-cols-2 gap-4">
        <Section title={t('trading.shipments.goods')}
          action={canManage && open ? <Button size="sm" variant="outline" className="gap-1" onClick={() => setAddLine(true)}><Plus className="w-4 h-4" aria-hidden />{t('common.add')}</Button> : undefined}>
          {q.data.lines.length === 0 ? <p className="text-sm text-muted-foreground">{t('trading.shipments.noGoods')}</p> : (
            <ul className="divide-y divide-border">
              {q.data.lines.map(x => {
                const perKg = goodsRwf > 0 ? Number(x.unit_price) * Number(s.fx_rate) * (1 + extra / goodsRwf) : null;
                return (
                  <li key={x.id} className="py-2.5 flex items-start gap-3 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{x.products?.name}{x.grade && ` · ${t('common.grade')} ${x.grade}`}</p>
                      <p className="text-xs text-muted-foreground">{formatQty(x.qty, x.products?.base_unit)} × {formatMoney(x.unit_price, 4, s.currency)}{x.batch_no && ` · ${x.batch_no}`}</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums">{formatMoney(Number(x.qty) * Number(x.unit_price), 2, s.currency)}</p>
                      {perKg !== null && <p className="text-xs text-muted-foreground tabular-nums">{t('trading.shipments.landedEach', { amount: formatMoney(perKg) })}</p>}
                    </div>
                    {canManage && open && (
                      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t('common.removeLine')} onClick={() => removeLine.mutate(x.id)}><Trash2 className="w-4 h-4" /></Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title={t('trading.shipments.costs')} description={t('trading.shipments.costsHint')}
          action={canManage ? <Button size="sm" variant="outline" className="gap-1" onClick={() => setAddCost(true)}><Plus className="w-4 h-4" aria-hidden />{t('common.add')}</Button> : undefined}>
          {q.data.costs.length === 0 ? <p className="text-sm text-muted-foreground">{t('trading.shipments.noCosts')}</p> : (
            <ul className="divide-y divide-border">
              {q.data.costs.map(c => (
                <li key={c.id} className="py-2.5 flex items-center gap-3 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{t(`status.cost_${c.cost_type}`)}</p>
                    <p className="text-xs text-muted-foreground truncate">{formatDate(c.incurred_on)}{c.note && ` · ${c.note}`}</p>
                  </div>
                  <span className="tabular-nums">{formatMoney(c.amount)}</span>
                  {canManage && open && (
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t('common.remove')} onClick={() => removeCost.mutate(c.id)}><Trash2 className="w-4 h-4" /></Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={t('trading.shipments.landedTitle')} description={t('trading.shipments.landedHint')}>
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between"><dt>{t('trading.shipments.goodsValueRwf', { amount: formatMoney(l?.goods_value ?? 0, 2, s.currency) })}</dt><dd className="tabular-nums">{formatMoney(goodsRwf)}</dd></div>
          {COST_TYPES.filter(c => (l?.by_type ?? {})[c]).map(c => (
            <div key={c} className="flex justify-between text-muted-foreground"><dt>+ {t(`status.cost_${c}`)}</dt><dd className="tabular-nums">{formatMoney((l?.by_type ?? {})[c])}</dd></div>
          ))}
          <div className="flex justify-between border-t border-border pt-2 font-semibold"><dt>{t('trading.shipments.landedTotal')}</dt><dd className="tabular-nums">{formatMoney(l?.landed_total ?? 0)}</dd></div>
          <div className="flex justify-between text-muted-foreground"><dt>{t('trading.shipments.quantity')}</dt><dd className="tabular-nums">{formatQty(l?.total_qty ?? 0, 'kg')}</dd></div>
          <div className="flex justify-between text-lg font-bold text-primary"><dt>{t('trading.shipments.landedPerKg')}</dt><dd className="tabular-nums">{l?.landed_per_unit ? formatMoney(l.landed_per_unit) : '—'}</dd></div>
        </dl>
      </Section>

      <AddShipmentLineDialog open={addLine} onOpenChange={setAddLine} shipmentId={s.id} divisionId={s.division_id} />
      <AddCostDialog open={addCost} onOpenChange={setAddCost} shipmentId={s.id} />
      <FormDialog open={eta !== null} onOpenChange={o => { if (!o) setEta(null); }} title={t('trading.shipments.changeEta')}
        footer={<>
          <Button variant="outline" onClick={() => setEta(null)}>{t('common.cancel')}</Button>
          <Button disabled={!eta || saveEta.isPending} onClick={() => eta && saveEta.mutate(eta)}>{t('common.save')}</Button>
        </>}>
        <TextField label={t('trading.shipments.expectedArrival')} type="date" value={eta ?? ''} onChange={setEta} />
      </FormDialog>
      <AlertDialog open={receiving} onOpenChange={setReceiving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('trading.shipments.receiveTitle', { number: s.number })}</AlertDialogTitle>
            <AlertDialogDescription>{t('trading.shipments.receiveText', { warehouse: s.warehouse?.name ?? '—', perKg: l?.landed_per_unit ? formatMoney(l.landed_per_unit) : '—' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction disabled={receive.isPending} onClick={e => { e.preventDefault(); receive.mutate(undefined); }}>{t('trading.shipments.receive')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
