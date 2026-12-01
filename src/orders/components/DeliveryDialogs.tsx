import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { SelectField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { PhotoInput } from '@/shared/forms/PhotoInput';
import { Label } from '@/shared/ui/label';
import { Button } from '@/shared/ui/button';
import { uploadFile } from '@/shared/lib/image';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import type { OrderRow } from '../lib/orders';
import { ORDER_SELECT } from '../lib/orders';

/** Plan a delivery for an order: vehicle, driver, route, day */
export function CreateDeliveryDialog({ open, onOpenChange, divisionId, order }: {
  open: boolean; onOpenChange: (o: boolean) => void; divisionId: string;
  /** Pre-selected order (from the orders list); otherwise pick one waiting for delivery */
  order?: OrderRow | null;
}) {
  const t = useT();
  const [saleId, setSaleId] = useState('');
  const [f, setF] = useState({ vehicle: '', driver: '', driver_phone: '', route: '', destination: '', scheduled_date: today(), notes: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: openOrders = [] } = useQuery({
    queryKey: ['orders', 'to-deliver', divisionId],
    enabled: open && !order,
    queryFn: async () => must(await supabase.from('sales').select(ORDER_SELECT).eq('division_id', divisionId).eq('kind', 'order')
      .eq('status', 'completed').eq('delivery_status', 'pending').order('sale_date', { ascending: false }).limit(100)) as unknown as OrderRow[],
  });
  const chosen = order ?? openOrders.find(o => o.id === saleId) ?? null;

  useEffect(() => {
    if (!open) return;
    setSaleId(order?.id ?? '');
    setErrors({});
    setF({ vehicle: '', driver: '', driver_phone: '', route: '', destination: '', scheduled_date: today(), notes: '' });
  }, [open, order]);
  useEffect(() => {
    if (chosen) setF(x => ({ ...x, destination: x.destination || [chosen.customers?.name, chosen.destination ?? chosen.customers?.address].filter(Boolean).join(', ') }));
  }, [chosen]);

  const save = useAction(async () => {
    must(await supabase.from('deliveries').insert({
      division_id: divisionId, sale_id: chosen!.id, customer_id: chosen!.customer_id, vehicle: f.vehicle || null, driver: f.driver || null,
      driver_phone: f.driver_phone || null, route: f.route || null, destination: f.destination || null, scheduled_date: f.scheduled_date,
      notes: f.notes || null, status: 'pending',
    }));
  }, { success: t('orders.delivery.created'), invalidate: [['deliveries'], ['orders']], onSuccess: () => onOpenChange(false) });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!chosen) e.order = t('validation.required');
    if (!f.driver.trim()) e.driver = t('validation.required');
    if (!f.scheduled_date) e.date = t('validation.required');
    setErrors(e);
    if (!Object.keys(e).length) save.mutate(undefined);
  };
  const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }));

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('orders.delivery.newTitle')} description={chosen ? `${chosen.number} · ${chosen.customers?.name ?? ''}` : t('orders.delivery.newHint')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('orders.delivery.create')}</Button>
      </>}>
      {!order && (
        <SelectField label={t('orders.delivery.order')} value={saleId} onChange={setSaleId} error={errors.order} required
          placeholder={openOrders.length ? t('common.choose') : t('orders.delivery.noOpenOrders')}
          options={openOrders.map(o => ({ value: o.id, label: `${o.number} · ${o.customers?.name ?? ''} · ${formatMoney(o.total)} · ${formatDate(o.sale_date)}` }))} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('orders.delivery.vehicle')} value={f.vehicle} onChange={set('vehicle')} placeholder="RAD 123 A" />
        <TextField label={t('orders.delivery.date')} type="date" value={f.scheduled_date} onChange={set('scheduled_date')} error={errors.date} required />
        <TextField label={t('orders.delivery.driver')} value={f.driver} onChange={set('driver')} error={errors.driver} required />
        <TextField label={t('orders.delivery.driverPhone')} type="tel" inputMode="tel" value={f.driver_phone} onChange={set('driver_phone')} placeholder="+250 7xx xxx xxx" />
      </div>
      <TextField label={t('orders.delivery.route')} value={f.route} onChange={set('route')} placeholder={t('orders.delivery.routeHint')} />
      <TextField label={t('orders.delivery.destination')} value={f.destination} onChange={set('destination')} />
      <TextAreaField label={t('common.notes')} value={f.notes} onChange={set('notes')} rows={2} />
    </FormDialog>
  );
}

/** Proof of delivery: who signed and (optionally) a photo of the signed note */
export function MarkDeliveredDialog({ open, onOpenChange, deliveryId, title }: {
  open: boolean; onOpenChange: (o: boolean) => void; deliveryId: string | null; title: string;
}) {
  const t = useT();
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [outcome, setOutcome] = useState<'delivered' | 'failed'>('delivered');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setName(''); setFile(null); setOutcome('delivered'); setNote(''); setError(null); } }, [open]);

  const save = useAction(async () => {
    const proof = file ? await uploadFile(file, 'proofs') : null;
    must(await supabase.from('deliveries').update(outcome === 'delivered'
      ? { status: 'delivered', received_by_name: name.trim(), proof_path: proof, delivered_at: new Date().toISOString(), ...(note ? { notes: note } : {}) }
      : { status: 'failed', notes: note || null }).eq('id', deliveryId!));
  }, {
    success: outcome === 'delivered' ? t('orders.delivery.deliveredToast') : t('orders.delivery.failedToast'),
    invalidate: [['deliveries'], ['orders']], onSuccess: () => onOpenChange(false),
  });

  const submit = () => {
    if (outcome === 'delivered' && !name.trim()) { setError(t('orders.delivery.receivedByRequired')); return; }
    if (outcome === 'failed' && !note.trim()) { setError(t('orders.delivery.reasonRequired')); return; }
    setError(null);
    save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('orders.delivery.confirmTitle')} description={title}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending} variant={outcome === 'failed' ? 'destructive' : 'default'}>
          {save.isPending ? t('common.saving') : outcome === 'delivered' ? t('orders.delivery.markDelivered') : t('orders.delivery.markFailed')}
        </Button>
      </>}>
      <div role="radiogroup" aria-label={t('orders.delivery.outcome')} className="grid grid-cols-2 gap-2">
        {(['delivered', 'failed'] as const).map(o => (
          <Button key={o} type="button" role="radio" aria-checked={outcome === o} variant={outcome === o ? 'default' : 'outline'} className="h-11"
            onClick={() => setOutcome(o)}>{t(`status.${o}`)}</Button>
        ))}
      </div>
      {outcome === 'delivered' ? (
        <>
          <TextField label={t('orders.delivery.receivedBy')} value={name} onChange={setName} error={error} required autoFocus />
          <div className="space-y-1.5">
            <Label>{t('orders.delivery.proofPhoto')}</Label>
            <PhotoInput file={file} onFile={setFile} onRemove={() => setFile(null)} />
          </div>
          <TextAreaField label={t('common.notes')} value={note} onChange={setNote} rows={2} />
        </>
      ) : (
        <TextAreaField label={t('orders.delivery.reason')} value={note} onChange={setNote} error={error} required />
      )}
    </FormDialog>
  );
}
