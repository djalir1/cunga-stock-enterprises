import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useT } from '@/shared/i18n/I18nProvider';
import { rpc, useAction, useStockAt, priceOf, type CustomerRow, type ProductRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { CustomerPicker, LocationSelect, MethodSelect, ProductPicker } from '@/shared/forms/Pickers';
import { MoneyField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Switch } from '@/shared/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { formatMoney, formatQty } from '@/shared/lib/format';
import { unitOptions } from '../lib/orders';

interface Line { key: string; product: ProductRow; unitKey: string; qty: string; price: string }

/**
 * New wholesale / distributor order: customer, warehouse, lines in any selling unit (carton, bag 50 kg…),
 * prices at the customer's level (editable), optional export destination and a payment taken now.
 */
export function NewOrderDialog({ open, onOpenChange, divisionId, allowExport }: {
  open: boolean; onOpenChange: (o: boolean) => void; divisionId: string; allowExport?: boolean;
}) {
  const t = useT();
  const [customer, setCustomer] = useState<CustomerRow | null>(null);
  const [locationId, setLocationId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [isExport, setIsExport] = useState(false);
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');
  const [payMethod, setPayMethod] = useState('bank');
  const [payAmount, setPayAmount] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const stock = useStockAt(divisionId, locationId || null);
  const level = customer?.price_level ?? 'retail';

  useEffect(() => {
    if (!open) {
      setCustomer(null); setLocationId(''); setLines([]); setIsExport(false); setDestination(''); setNotes(''); setPayAmount(''); setErrors({});
    }
  }, [open]);

  // Prices follow the customer's price level when it changes
  useEffect(() => {
    setLines(ls => ls.map(l => {
      const u = unitOptions(l.product).find(o => o.key === l.unitKey);
      const p = priceOf(l.product, level);
      return { ...l, price: p !== null && u ? String(Math.round(p * u.factor)) : l.price };
    }));
  }, [level]);

  const addProduct = (p: ProductRow) => {
    const opts = unitOptions(p);
    const unit = opts[opts.length > 1 ? 1 : 0];
    const price = priceOf(p, level);
    setLines(ls => [...ls, { key: crypto.randomUUID(), product: p, unitKey: unit.key, qty: '1', price: price !== null ? String(Math.round(price * unit.factor)) : '' }]);
  };
  const update = (key: string, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const total = useMemo(() => lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0), [lines]);

  const save = useAction((p: Record<string, unknown>) => rpc<{ id: string; number: string; status: string }>('create_sale', { p }), {
    invalidate: [['orders'], ['deliveries']],
    onSuccess: r => {
      if (r.status === 'pending_approval') toast.info(t('orders.sentForApproval', { number: r.number }));
      else toast.success(t('orders.saved', { number: r.number }));
      onOpenChange(false);
    },
  });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!customer) e.customer = t('validation.required');
    if (!locationId) e.location = t('validation.required');
    if (!lines.length) e.lines = t('orders.addAtLeastOne');
    if (lines.some(l => !(Number(l.qty) > 0))) e.lines = t('validation.positive');
    if (lines.some(l => l.price === '' || Number(l.price) < 0)) e.lines = t('orders.priceMissing');
    if (isExport && !destination.trim()) e.destination = t('validation.required');
    if (payAmount && Number(payAmount) > total) e.pay = t('validation.max', { max: formatMoney(total) });
    setErrors(e);
    if (Object.keys(e).length) return;
    save.mutate({
      division_id: divisionId, location_id: locationId, customer_id: customer!.id, kind: 'order', notes: notes || null,
      is_export: isExport, destination: isExport ? destination.trim() : null,
      lines: lines.map(l => {
        const u = unitOptions(l.product).find(o => o.key === l.unitKey)!;
        return { product_id: l.product.id, unit_code: u.unit_code, factor: u.factor, qty: Number(l.qty), unit_price: Number(l.price) };
      }),
      payments: Number(payAmount) > 0 ? [{ method: payMethod, amount: Number(payAmount) }] : [],
    });
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('orders.newTitle')} description={t('orders.newHint')} className="sm:max-w-2xl"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('orders.save', { total: formatMoney(total) })}</Button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <CustomerPicker label={t('common.customer')} value={customer} onChange={setCustomer} error={errors.customer} />
        <LocationSelect label={t('orders.fromLocation')} divisionId={divisionId} types={['warehouse', 'plant', 'shop']} value={locationId}
          onChange={setLocationId} error={errors.location} />
      </div>
      {customer && <p className="text-xs text-muted-foreground -mt-2">{t('orders.priceLevelHint', { level })}</p>}

      <div className="space-y-2">
        <Label>{t('orders.lines')}</Label>
        {lines.map(l => {
          const opts = unitOptions(l.product);
          const u = opts.find(o => o.key === l.unitKey);
          const onHand = stock.data?.byProduct.get(l.product.id);
          return (
            <div key={l.key} className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">{l.product.name}</p>
                  {locationId && <p className="text-xs text-muted-foreground">{t('orders.inStock', { qty: formatQty(onHand ?? 0, l.product.base_unit) })}</p>}
                </div>
                <Button type="button" size="icon" variant="ghost" aria-label={t('common.removeLine')} onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-xs" htmlFor={`u-${l.key}`}>{t('common.unit')}</Label>
                  <Select value={l.unitKey} onValueChange={v => {
                    const nu = opts.find(o => o.key === v)!;
                    const p = priceOf(l.product, level);
                    update(l.key, { unitKey: v, price: p !== null ? String(Math.round(p * nu.factor)) : l.price });
                  }}>
                    <SelectTrigger id={`u-${l.key}`} className="h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>{opts.map(o => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs" htmlFor={`q-${l.key}`}>{t('common.qty')}</Label>
                  <Input id={`q-${l.key}`} type="number" inputMode="decimal" min={0} value={l.qty} onChange={e => update(l.key, { qty: e.target.value })} className="h-10 tabular-nums" />
                </div>
                <div>
                  <Label className="text-xs" htmlFor={`p-${l.key}`}>{t('orders.unitPrice')}</Label>
                  <Input id={`p-${l.key}`} type="number" inputMode="decimal" min={0} value={l.price} onChange={e => update(l.key, { price: e.target.value })} className="h-10 tabular-nums" />
                </div>
              </div>
              <p className="text-xs text-right text-muted-foreground tabular-nums">
                {u && u.factor !== 1 && `${formatQty((Number(l.qty) || 0) * u.factor, l.product.base_unit)} · `}
                <span className="font-semibold text-foreground">{formatMoney((Number(l.qty) || 0) * (Number(l.price) || 0))}</span>
              </p>
            </div>
          );
        })}
        <ProductPicker divisionId={divisionId} value={null} onChange={addProduct} priceLevel={level} stock={stock.data?.byProduct}
          placeholder={t('orders.addProduct')} />
        {errors.lines && <p role="alert" className="text-xs font-medium text-destructive">{errors.lines}</p>}
      </div>

      {allowExport && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="is-export">{t('orders.export')}</Label>
            <Switch id="is-export" checked={isExport} onCheckedChange={setIsExport} />
          </div>
          {isExport && <TextField label={t('orders.destination')} value={destination} onChange={setDestination} placeholder={t('orders.destinationHint')} error={errors.destination} required />}
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <MoneyField label={t('orders.paidNow')} value={payAmount} onChange={setPayAmount} error={errors.pay} hint={t('orders.paidNowHint')} />
        <MethodSelect label={t('common.method')} value={payMethod} onChange={setPayMethod} />
      </div>
      <TextAreaField label={t('common.notes')} value={notes} onChange={setNotes} rows={2} />
      <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <span>{t('common.total')}</span><span className="font-bold tabular-nums">{formatMoney(total)}</span>
      </div>
    </FormDialog>
  );
}
