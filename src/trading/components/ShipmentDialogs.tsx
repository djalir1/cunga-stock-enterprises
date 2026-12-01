import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction, type ProductRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { LocationSelect, ProductPicker, SupplierSelect } from '@/shared/forms/Pickers';
import { MoneyField, NumberField, SelectField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';
import { formatMoney, today } from '@/shared/lib/format';
import { COST_TYPES } from '../lib/shipments';

interface Line { key: string; product: ProductRow; grade: string; batch: string; qty: string; price: string }
const GRADES = ['1', '2', '3'].map(g => ({ value: g, label: g }));

function LineEditor({ line, onChange, onRemove }: { line: Line; onChange: (l: Line) => void; onRemove: () => void }) {
  const t = useT();
  return (
    <div className="rounded-lg border border-border p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-sm">{line.product.name}</p>
        <Button type="button" size="icon" variant="ghost" aria-label={t('common.removeLine')} onClick={onRemove}><Trash2 className="w-4 h-4" /></Button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {line.product.track_grades && <SelectField label={t('common.grade')} value={line.grade} onChange={g => onChange({ ...line, grade: g })} options={GRADES} />}
        <TextField label={t('common.batch')} value={line.batch} onChange={b => onChange({ ...line, batch: b })} />
        <NumberField label={t('trading.shipments.qtyKg')} value={line.qty} onChange={q => onChange({ ...line, qty: q })} suffix={line.product.base_unit} />
        <NumberField label={t('trading.shipments.unitPrice')} value={line.price} onChange={p => onChange({ ...line, price: p })} step="0.0001" />
      </div>
    </div>
  );
}

/** New import shipment with its goods (quantity in kg and price per kg in the supplier's currency) */
export function NewShipmentDialog({ open, onOpenChange, divisionId }: { open: boolean; onOpenChange: (o: boolean) => void; divisionId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const empty = { supplier_id: '', origin_country: '', port: '', container_no: '', order_date: today(), expected_arrival: '', warehouse_id: '', currency: 'USD', fx_rate: '', notes: '' };
  const [f, setF] = useState(empty);
  const [lines, setLines] = useState<Line[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (!open) { setF(empty); setLines([]); setErrors({}); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof empty) => (v: string) => setF(x => ({ ...x, [k]: v }));
  const goods = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);

  const save = useAction(async () => {
    const s = must(await supabase.from('shipments').insert({
      division_id: divisionId, supplier_id: f.supplier_id || null, origin_country: f.origin_country.trim(), port: f.port || null,
      container_no: f.container_no || null, order_date: f.order_date, expected_arrival: f.expected_arrival || null,
      warehouse_id: f.warehouse_id || null, currency: f.currency.trim().toUpperCase() || 'USD', fx_rate: Number(f.fx_rate) || 1, notes: f.notes || null,
    }).select('id').single()) as { id: string };
    if (lines.length) {
      must(await supabase.from('shipment_lines').insert(lines.map(l => ({
        shipment_id: s.id, product_id: l.product.id, grade: l.grade || null, batch_no: l.batch || null, qty: Number(l.qty), unit_price: Number(l.price),
      }))));
    }
    return s.id;
  }, { success: t('trading.shipments.created'), invalidate: [['shipments']], onSuccess: id => { onOpenChange(false); navigate(`/trading/shipments/${id}`); } });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!f.origin_country.trim()) e.origin = t('validation.required');
    if (!f.warehouse_id) e.warehouse = t('validation.required');
    if (!(Number(f.fx_rate) > 0)) e.fx = t('validation.positive');
    if (f.expected_arrival && f.expected_arrival < f.order_date) e.arrival = t('validation.dateOrder');
    if (lines.some(l => !(Number(l.qty) > 0) || !(Number(l.price) >= 0) || l.price === '' || (l.product.track_grades && !l.grade))) e.lines = t('trading.shipments.checkLines');
    setErrors(e);
    if (!Object.keys(e).length) save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('trading.shipments.newTitle')} description={t('trading.shipments.newHint')} className="sm:max-w-2xl"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.create')}</Button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <SupplierSelect label={t('common.supplier')} value={f.supplier_id} onChange={set('supplier_id')} />
        <TextField label={t('trading.shipments.origin')} value={f.origin_country} onChange={set('origin_country')} placeholder="Pakistan" error={errors.origin} required />
        <TextField label={t('trading.shipments.port')} value={f.port} onChange={set('port')} placeholder="Dar es Salaam" />
        <TextField label={t('trading.shipments.container')} value={f.container_no} onChange={set('container_no')} />
        <TextField label={t('trading.shipments.orderDate')} type="date" value={f.order_date} onChange={set('order_date')} />
        <TextField label={t('trading.shipments.expectedArrival')} type="date" value={f.expected_arrival} onChange={set('expected_arrival')} error={errors.arrival} />
        <LocationSelect label={t('trading.shipments.warehouse')} divisionId={divisionId} types={['warehouse', 'plant']} value={f.warehouse_id} onChange={set('warehouse_id')} error={errors.warehouse} />
        <div className="grid grid-cols-2 gap-2">
          <TextField label={t('trading.shipments.currency')} value={f.currency} onChange={set('currency')} />
          <NumberField label={t('trading.shipments.fxRate')} value={f.fx_rate} onChange={set('fx_rate')} error={errors.fx} hint={t('trading.shipments.fxHint')} required />
        </div>
      </div>
      <div className="space-y-2">
        <Label>{t('trading.shipments.goods')}</Label>
        {lines.map(l => <LineEditor key={l.key} line={l} onChange={nl => setLines(ls => ls.map(x => (x.key === l.key ? nl : x)))} onRemove={() => setLines(ls => ls.filter(x => x.key !== l.key))} />)}
        <ProductPicker divisionId={divisionId} value={null} placeholder={t('trading.shipments.addGoods')}
          onChange={p => setLines(ls => [...ls, { key: crypto.randomUUID(), product: p, grade: p.track_grades ? '1' : '', batch: '', qty: '', price: '' }])} />
        {errors.lines && <p role="alert" className="text-xs font-medium text-destructive">{errors.lines}</p>}
        {lines.length > 0 && (
          <p className="text-sm text-right tabular-nums">{t('trading.shipments.goodsValue')}: <b>{formatMoney(goods, 2, f.currency || 'USD')}</b>
            {Number(f.fx_rate) > 0 && <span className="text-muted-foreground"> ≈ {formatMoney(goods * Number(f.fx_rate))}</span>}</p>
        )}
      </div>
      <TextAreaField label={t('common.notes')} value={f.notes} onChange={set('notes')} rows={2} />
    </FormDialog>
  );
}

/** One more line of goods on a shipment not yet received */
export function AddShipmentLineDialog({ open, onOpenChange, shipmentId, divisionId }: { open: boolean; onOpenChange: (o: boolean) => void; shipmentId: string; divisionId: string }) {
  const t = useT();
  const [line, setLine] = useState<Line | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!open) { setLine(null); setError(null); } }, [open]);
  const save = useAction(async (l: Line) => {
    must(await supabase.from('shipment_lines').insert({ shipment_id: shipmentId, product_id: l.product.id, grade: l.grade || null, batch_no: l.batch || null, qty: Number(l.qty), unit_price: Number(l.price) }));
  }, { success: t('common.saved'), invalidate: [['shipments']], onSuccess: () => onOpenChange(false) });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('trading.shipments.addGoods')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button disabled={!line || save.isPending} onClick={() => {
          if (!line || !(Number(line.qty) > 0) || line.price === '' || (line.product.track_grades && !line.grade)) { setError(t('trading.shipments.checkLines')); return; }
          save.mutate(line);
        }}>{t('common.add')}</Button>
      </>}>
      <ProductPicker label={t('common.product')} divisionId={divisionId} value={line?.product ?? null}
        onChange={p => setLine({ key: 'x', product: p, grade: p.track_grades ? '1' : '', batch: '', qty: '', price: '' })} />
      {line && <LineEditor line={line} onChange={setLine} onRemove={() => setLine(null)} />}
      {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </FormDialog>
  );
}

/** Freight, customs, clearing… paid for a shipment (in RWF), part of its landed cost */
export function AddCostDialog({ open, onOpenChange, shipmentId }: { open: boolean; onOpenChange: (o: boolean) => void; shipmentId: string }) {
  const t = useT();
  const [f, setF] = useState({ cost_type: 'freight', amount: '', incurred_on: today(), note: '' });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!open) { setF({ cost_type: 'freight', amount: '', incurred_on: today(), note: '' }); setError(null); } }, [open]);
  const save = useAction(async () => {
    must(await supabase.from('shipment_costs').insert({ shipment_id: shipmentId, cost_type: f.cost_type, amount: Number(f.amount), incurred_on: f.incurred_on, note: f.note || null }));
  }, { success: t('common.saved'), invalidate: [['shipments']], onSuccess: () => onOpenChange(false) });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('trading.shipments.addCost')} description={t('trading.shipments.addCostHint')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button disabled={save.isPending} onClick={() => { if (!(Number(f.amount) > 0)) { setError(t('validation.positive')); return; } save.mutate(undefined); }}>{t('common.add')}</Button>
      </>}>
      <SelectField label={t('common.type')} value={f.cost_type} onChange={v => setF(x => ({ ...x, cost_type: v }))}
        options={COST_TYPES.map(c => ({ value: c, label: t(`status.cost_${c}`) }))} />
      <MoneyField label={t('common.amount')} value={f.amount} onChange={v => setF(x => ({ ...x, amount: v }))} error={error} required />
      <TextField label={t('common.date')} type="date" value={f.incurred_on} onChange={v => setF(x => ({ ...x, incurred_on: v }))} />
      <TextField label={t('common.note')} value={f.note} onChange={v => setF(x => ({ ...x, note: v }))} />
    </FormDialog>
  );
}
