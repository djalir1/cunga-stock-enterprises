import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { NumberField, SelectField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { LocationSelect, MethodSelect, SupplierSelect } from '@/shared/forms/Pickers';
import { StatusPill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { formatDate, formatMoney, formatQty } from '@/shared/lib/format';
import { LinesEditor, newLine, validLines, type Line } from '@/stock/components/LinesEditor';

const INV = [['purchasing'], ['stock'], ['stock-levels'], ['approvals'], ['products']];

/** New purchase order (needs the owner's approval above the threshold in Settings) */
export function NewPoDialog({ open, onOpenChange, divisionId }: { open: boolean; onOpenChange: (o: boolean) => void; divisionId: string | undefined }) {
  const t = useT();
  const { settings } = useAuth();
  const [supplier, setSupplier] = useState('');
  const [loc, setLoc] = useState('');
  const [currency, setCurrency] = useState('RWF');
  const [fx, setFx] = useState('1');
  const [expected, setExpected] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setSupplier(''); setLoc(''); setCurrency('RWF'); setFx('1'); setExpected(''); setNotes(''); setLines([newLine()]); setErrors({}); } }, [open]);

  const total = validLines(lines).reduce((s, l) => s + Number(l.qty) * Number(l.cost || 0), 0);
  const totalRwf = total * (Number(fx) || 1);
  const threshold = settings?.purchase_approval_threshold ?? 0;
  const save = useAction((p: Record<string, unknown>) => rpc<{ number: string; status: string }>('save_purchase_order', { p }), {
    success: r => (r.status === 'pending_approval' ? t('purchasing.po.sent', { number: r.number }) : t('purchasing.po.created', { number: r.number })),
    invalidate: INV, onSuccess: () => onOpenChange(false),
  });
  const submit = () => {
    const e: Record<string, string> = {};
    if (!supplier) e.supplier = t('validation.required');
    if (!loc) e.loc = t('validation.required');
    if (!(Number(fx) > 0)) e.fx = t('validation.positive');
    const ok = validLines(lines);
    if (!ok.length) e.lines = t('stock.lines.atLeastOne');
    else if (ok.some(l => !(Number(l.cost) >= 0) || l.cost === '')) e.lines = t('purchasing.po.costRequired');
    setErrors(e);
    if (Object.keys(e).length) return;
    save.mutate({ division_id: divisionId, supplier_id: supplier, location_id: loc, currency, fx_rate: Number(fx), expected_date: expected || null, notes: notes || null,
      lines: ok.map(l => ({ product_id: l.product!.id, qty: Number(l.qty), unit_cost: Number(l.cost), grade: l.grade || null })) });
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('purchasing.po.new')} className="sm:max-w-2xl"
      description={t('purchasing.po.approvalRule', { amount: formatMoney(threshold) })}
      footer={<>
        <span className="text-sm sm:mr-auto self-center font-semibold tabular-nums">{t('purchasing.po.totalRwf', { amount: formatMoney(totalRwf) })}</span>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{totalRwf > threshold ? t('purchasing.po.sendForApproval') : t('purchasing.po.create')}</Button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <SupplierSelect value={supplier} onChange={setSupplier} label={t('common.supplier')} error={errors.supplier} />
        <LocationSelect divisionId={divisionId} types={['warehouse', 'shop', 'plant']} value={loc} onChange={setLoc} label={t('purchasing.deliverTo')} error={errors.loc} />
        <SelectField label={t('purchasing.currency')} value={currency} onChange={v => { setCurrency(v); if (v === 'RWF') setFx('1'); }}
          options={[{ value: 'RWF', label: 'RWF' }, { value: 'USD', label: 'USD' }, { value: 'KES', label: 'KES' }]} />
        {currency !== 'RWF' && <NumberField label={t('purchasing.fxRate', { currency })} value={fx} onChange={setFx} error={errors.fx} />}
        <TextField type="date" label={t('purchasing.expected')} value={expected} onChange={setExpected} />
      </div>
      {totalRwf > threshold && <p className="text-sm rounded-lg bg-warning/10 border border-warning/40 px-3 py-2 text-amber-800 dark:text-amber-300">{t('purchasing.po.needsApproval')}</p>}
      <LinesEditor divisionId={divisionId} lines={lines} onChange={setLines} withCost currency={currency} error={errors.lines} />
      <TextAreaField label={t('common.notes')} value={notes} onChange={setNotes} rows={2} />
    </FormDialog>
  );
}

interface PoLine { id: string; product_id: string; qty: number; unit_cost: number; received_qty: number; grade: string | null; products: { name: string; base_unit: string } | null }
export interface Po { id: string; number: string; supplier_id: string; location_id: string; status: string; order_date: string; expected_date: string | null; currency: string; fx_rate: number; total: number; total_rwf: number; notes: string | null; suppliers: { name: string } | null }

/** Lines of a purchase order, with "Receive goods" (partial deliveries allowed) */
export function PoDetailDialog({ po, onClose }: { po: Po; onClose: () => void }) {
  const t = useT();
  const { can } = useAuth();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [inv, setInv] = useState('');
  const lines = useQuery({
    queryKey: ['purchasing', 'po-lines', po.id],
    queryFn: async () => must(await supabase.from('purchase_order_lines').select('*, products(name, base_unit)').eq('po_id', po.id)) as PoLine[],
  });
  const receivable = ['approved', 'partially_received'].includes(po.status) && can('stock.receive');
  const receive = useAction((p: Record<string, unknown>) => rpc<{ number: string; total: number }>('receive_goods', { p }), {
    success: r => t('purchasing.receive.done', { number: r.number, amount: formatMoney(r.total) }), invalidate: INV, onSuccess: onClose,
  });
  const fillAll = () => setQty(Object.fromEntries((lines.data ?? []).map(l => [l.id, String(Number(l.qty) - Number(l.received_qty))])));
  const submit = () => {
    const ls = (lines.data ?? []).filter(l => Number(qty[l.id]) > 0).map(l => ({ po_line_id: l.id, qty: Number(qty[l.id]) }));
    if (!ls.length) return;
    receive.mutate({ po_id: po.id, supplier_invoice_no: inv || null, lines: ls });
  };
  return (
    <FormDialog open onOpenChange={o => { if (!o) onClose(); }} title={`${po.number} · ${po.suppliers?.name ?? ''}`} className="sm:max-w-2xl"
      description={<span className="flex flex-wrap items-center gap-2"><StatusPill status={po.status} />{formatDate(po.order_date)} · {formatMoney(po.total, 2, po.currency)}
        {po.currency !== 'RWF' && ` = ${formatMoney(po.total_rwf)}`}</span>}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('common.close')}</Button>
        {receivable && <Button variant="outline" onClick={fillAll}>{t('purchasing.receive.all')}</Button>}
        {receivable && <Button onClick={submit} disabled={receive.isPending}>{t('purchasing.receive.submit')}</Button>}
      </>}>
      <ul className="divide-y divide-border">
        {(lines.data ?? []).map(l => {
          const left = Number(l.qty) - Number(l.received_qty);
          return (
            <li key={l.id} className="py-2 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{l.products?.name}{l.grade ? ` · ${t('common.grade')} ${l.grade}` : ''}</p>
                <p className="text-xs text-muted-foreground">
                  {t('purchasing.receive.line', { ordered: formatQty(l.qty, l.products?.base_unit), received: formatQty(l.received_qty), cost: formatMoney(l.unit_cost, 2, po.currency) })}
                </p>
              </div>
              {receivable && left > 0 && (
                <Input type="number" min={0} max={left} step="any" inputMode="decimal" className="w-28 h-11 tabular-nums" placeholder={formatQty(left)}
                  aria-label={t('purchasing.receive.qtyFor', { name: l.products?.name ?? '' })} value={qty[l.id] ?? ''} onChange={e => setQty({ ...qty, [l.id]: e.target.value })} />
              )}
            </li>
          );
        })}
      </ul>
      {receivable && <TextField label={t('purchasing.supplierInvoice')} value={inv} onChange={setInv} />}
    </FormDialog>
  );
}

/** Goods bought without an order (farmers, cooperatives, small local suppliers); can be paid on the spot */
export function DirectReceiptDialog({ open, onOpenChange, divisionId }: { open: boolean; onOpenChange: (o: boolean) => void; divisionId: string | undefined }) {
  const t = useT();
  const [supplier, setSupplier] = useState('');
  const [loc, setLoc] = useState('');
  const [payNow, setPayNow] = useState('');
  const [inv, setInv] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setSupplier(''); setLoc(''); setPayNow(''); setInv(''); setLines([newLine()]); setErrors({}); } }, [open]);
  const save = useAction((p: Record<string, unknown>) => rpc<{ number: string; total: number }>('receive_goods', { p }), {
    success: r => t('purchasing.receive.done', { number: r.number, amount: formatMoney(r.total) }), invalidate: INV, onSuccess: () => onOpenChange(false),
  });
  const submit = () => {
    const e: Record<string, string> = {};
    if (!supplier) e.supplier = t('validation.required');
    if (!loc) e.loc = t('validation.required');
    const ok = validLines(lines);
    if (!ok.length) e.lines = t('stock.lines.atLeastOne');
    setErrors(e);
    if (Object.keys(e).length) return;
    save.mutate({ division_id: divisionId, supplier_id: supplier, location_id: loc, supplier_invoice_no: inv || null, pay_now_method: payNow && payNow !== 'credit' ? payNow : null,
      lines: ok.map(l => ({ product_id: l.product!.id, qty: Number(l.qty), unit_cost: Number(l.cost || 0), grade: l.grade || null })) });
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('purchasing.direct.title')} description={t('purchasing.direct.subtitle')} className="sm:max-w-2xl"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{t('purchasing.receive.submit')}</Button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <SupplierSelect value={supplier} onChange={setSupplier} label={t('common.supplier')} error={errors.supplier} />
        <LocationSelect divisionId={divisionId} types={['warehouse', 'shop', 'plant']} value={loc} onChange={setLoc} label={t('purchasing.deliverTo')} error={errors.loc} />
        <TextField label={t('purchasing.supplierInvoice')} value={inv} onChange={setInv} />
        <SelectField label={t('purchasing.direct.payNow')} value={payNow} onChange={setPayNow} placeholder={t('purchasing.direct.onCredit')}
          options={[{ value: 'credit', label: t('purchasing.direct.onCredit') }, { value: 'cash', label: t('status.method_cash') }, { value: 'mtn_momo', label: t('status.method_mtn_momo') },
            { value: 'airtel_money', label: t('status.method_airtel_money') }, { value: 'bank', label: t('status.method_bank') }]} />
      </div>
      <LinesEditor divisionId={divisionId} lines={lines} onChange={setLines} withCost error={errors.lines} />
    </FormDialog>
  );
}

/** Pay a supplier bill (part or all) */
export function PayBillDialog({ bill, divisionId, onClose }: { bill: { id: string; number: string; balance: number; suppliers: { name: string } | null }; divisionId: string | undefined; onClose: () => void }) {
  const t = useT();
  const [amount, setAmount] = useState(String(bill.balance));
  const [method, setMethod] = useState('bank');
  const [ref, setRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pay = useAction((p: Record<string, unknown>) => rpc('record_payment', { p }), { success: t('purchasing.bills.paid'), invalidate: INV, onSuccess: onClose });
  return (
    <FormDialog open onOpenChange={o => { if (!o) onClose(); }} title={t('purchasing.bills.payTitle', { number: bill.number })} description={bill.suppliers?.name}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
        <Button disabled={pay.isPending} onClick={() => {
          const a = Number(amount);
          if (!(a > 0)) { setError(t('validation.positive')); return; }
          if (a > Number(bill.balance)) { setError(t('validation.max', { max: formatMoney(bill.balance) })); return; }
          pay.mutate({ division_id: divisionId, bill_id: bill.id, amount: a, method, reference: ref || null });
        }}>{t('purchasing.bills.pay')}</Button>
      </>}>
      <NumberField label={t('common.amount')} value={amount} onChange={setAmount} error={error} suffix="RWF" />
      <MethodSelect value={method} onChange={setMethod} label={t('common.method')} />
      <TextField label={t('common.reference')} value={ref} onChange={setRef} />
    </FormDialog>
  );
}
