import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { CustomerPicker, MethodSelect, SupplierSelect, usePaymentMethods, useDivisionOptions } from '@/shared/forms/Pickers';
import { addDays, formatDateTime, formatMoney, today } from '@/shared/lib/format';
import type { CustomerRow } from '@/shared/hooks/useData';
import type { MessageKey } from '@/shared/i18n/messages';
import { DateFilter, DivisionFilter, FilterBar, FilterSelect, Totals } from '../components/FilterBar';
import { PAGE_SIZE, dayEnd, dayStart, num, type PaymentRow } from '../lib';

type Party = 'customer' | 'supplier' | 'other';

function RecordPayment({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const { divisions } = useAuth();
  const divisionOptions = useDivisionOptions();
  const [f, setF] = useState({ direction: 'in', division_id: divisions[0]?.id ?? '', party: 'customer' as Party, supplier_id: '', amount: '', method: 'cash', reference: '', note: '' });
  const [customer, setCustomer] = useState<CustomerRow | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const set = (k: keyof typeof f, v: string) => setF(s => ({ ...s, [k]: v }));
  const save = useAction((p: Record<string, unknown>) => rpc<{ number: string; unallocated: number }>('record_payment', { p }), {
    success: r => (r.unallocated > 0 ? t('finance.payments.savedAdvance', { number: r.number, amount: formatMoney(r.unallocated) }) : t('finance.payments.saved', { number: r.number })),
    invalidate: [['payments'], ['receivables'], ['payables']],
    onSuccess: () => { onOpenChange(false); setF(s => ({ ...s, amount: '', reference: '', note: '' })); setCustomer(null); },
  });
  const submit = () => {
    const e: Record<string, string | undefined> = {
      division_id: f.division_id ? undefined : t('validation.required'),
      amount: Number(f.amount) > 0 ? undefined : t('validation.positive'),
      customer: f.party === 'customer' && !customer ? t('validation.pickOne') : undefined,
      supplier_id: f.party === 'supplier' && !f.supplier_id ? t('validation.pickOne') : undefined,
    };
    setErrors(e);
    if (hasErrors(e)) return;
    save.mutate({
      division_id: f.division_id, direction: f.direction, method: f.method, amount: Number(f.amount), reference: f.reference, note: f.note,
      customer_id: f.party === 'customer' ? customer?.id : null, supplier_id: f.party === 'supplier' ? f.supplier_id : null,
    });
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('finance.payments.record')} description={t('finance.payments.recordHint')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.save')}</Button>
      </>}>
      <SelectField label={t('finance.payments.direction')} value={f.direction} onChange={v => { set('direction', v); set('party', v === 'in' ? 'customer' : 'supplier'); }}
        options={[{ value: 'in', label: t('status.direction_in') }, { value: 'out', label: t('status.direction_out') }]} />
      <SelectField label={t('common.division')} value={f.division_id} onChange={v => set('division_id', v)} options={divisionOptions} error={errors.division_id} required />
      <SelectField label={t('finance.payments.party')} value={f.party} onChange={v => set('party', v)}
        options={[{ value: 'customer', label: t('common.customer') }, { value: 'supplier', label: t('common.supplier') }, { value: 'other', label: t('finance.payments.other') }]} />
      {f.party === 'customer' && <CustomerPicker label={t('common.customer')} value={customer} onChange={setCustomer} error={errors.customer} />}
      {f.party === 'supplier' && <SupplierSelect label={t('common.supplier')} value={f.supplier_id} onChange={v => set('supplier_id', v)} error={errors.supplier_id} />}
      {f.party === 'customer' && f.direction === 'in' && <p className="text-xs text-muted-foreground">{t('finance.payments.fifoHint')}</p>}
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label={t('common.amount')} value={f.amount} onChange={v => set('amount', v)} error={errors.amount} required />
        <MethodSelect label={t('common.method')} value={f.method} onChange={v => set('method', v)} />
      </div>
      <TextField label={t('common.reference')} value={f.reference} onChange={v => set('reference', v)} placeholder={t('finance.payments.referenceHint')} />
      <TextField label={t('common.note')} value={f.note} onChange={v => set('note', v)} />
    </FormDialog>
  );
}

/** Money in and out across divisions, with totals per method for the filter */
export default function Payments() {
  const t = useT();
  const { can, divisionById } = useAuth();
  const methods = usePaymentMethods();
  const [page, setPage] = useState(0);
  const [flt, setFlt] = useState({ division: 'all', direction: 'all', method: 'all', from: addDays(today(), -29), to: today() });
  const [adding, setAdding] = useState(false);
  const setFilter = (k: keyof typeof flt, v: string) => { setFlt(s => ({ ...s, [k]: v })); setPage(0); };

  const apply = <Q extends { eq: (c: string, v: string) => Q; gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q }>(q: Q): Q => {
    let r = q.gte('paid_at', dayStart(flt.from)).lt('paid_at', dayEnd(flt.to));
    if (flt.division !== 'all') r = r.eq('division_id', flt.division);
    if (flt.direction !== 'all') r = r.eq('direction', flt.direction);
    if (flt.method !== 'all') r = r.eq('method', flt.method);
    return r;
  };

  const list = useQuery({
    queryKey: ['payments', 'list', flt, page],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the untyped builder is too deep for TS here
      const res = await apply((supabase.from('payments') as any)
        .select('id, number, division_id, location_id, direction, method, amount, currency, reference, note, paid_at, customer:customers(name), supplier:suppliers(name), worker:workers(name)', { count: 'exact' }))
        .order('paid_at', { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (res.error) throw res.error;
      return { rows: (res.data ?? []) as unknown as PaymentRow[], count: res.count ?? 0 };
    },
  });
  const totals = useQuery({
    queryKey: ['payments', 'totals', flt],
    queryFn: async () => {
      // summed in SQL (payment_totals), never in the browser
      const r = await rpc<{ in: number; out: number }>('payment_totals', {
        p_from: flt.from, p_to: flt.to, p_division: flt.division === 'all' ? null : flt.division, p_method: flt.method === 'all' ? null : flt.method });
      return { in: flt.direction === 'out' ? 0 : num(r.in), out: flt.direction === 'in' ? 0 : num(r.out) };
    },
  });

  const party = (p: PaymentRow) => p.customer?.name ?? p.supplier?.name ?? p.worker?.name ?? p.note ?? '—';

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.payments')} description={t('finance.payments.subtitle')}
        actions={can('payments.record') && <Button onClick={() => setAdding(true)} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('finance.payments.record')}</Button>} />
      <FilterBar>
        <DivisionFilter value={flt.division} onChange={v => setFilter('division', v)} />
        <FilterSelect id="f-dir" label={t('finance.payments.direction')} value={flt.direction} onChange={v => setFilter('direction', v)}
          options={[{ value: 'in', label: t('status.direction_in') }, { value: 'out', label: t('status.direction_out') }]} />
        <FilterSelect id="f-method" label={t('common.method')} value={flt.method} onChange={v => setFilter('method', v)} options={methods} />
        <DateFilter id="f-from" label={t('common.from')} value={flt.from} max={flt.to} onChange={v => v && setFilter('from', v)} />
        <DateFilter id="f-to" label={t('common.to')} value={flt.to} min={flt.from} onChange={v => v && setFilter('to', v)} />
      </FilterBar>
      <Totals items={[
        { label: t('status.direction_in'), value: formatMoney(totals.data?.in), tone: 'good' },
        { label: t('status.direction_out'), value: formatMoney(totals.data?.out), tone: 'bad' },
        { label: t('finance.payments.net'), value: formatMoney((totals.data?.in ?? 0) - (totals.data?.out ?? 0)) },
        { label: t('finance.payments.count'), value: list.data?.count ?? '—' },
      ]} />
      <DataView rows={list.data?.rows} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={p => p.id}
        empty={{ icon: Wallet, title: t('finance.payments.empty'), text: t('finance.payments.emptyText') }}
        card={{
          primary: p => party(p),
          secondary: p => `${p.number} · ${formatDateTime(p.paid_at)}`,
          aside: p => <span className={`font-semibold tabular-nums ${p.direction === 'in' ? 'text-success' : 'text-destructive'}`}>{p.direction === 'in' ? '+' : '−'}{formatMoney(p.amount)}</span>,
        }}
        columns={[
          { key: 'when', header: t('common.date'), cell: p => formatDateTime(p.paid_at), hideOnCard: true },
          { key: 'no', header: t('common.number'), cell: p => <span className="font-mono text-xs">{p.number}</span>, hideOnCard: true },
          { key: 'party', header: t('finance.payments.party'), cell: p => party(p), hideOnCard: true },
          { key: 'div', header: t('common.division'), cell: p => divisionById(p.division_id)?.short_name ?? '—' },
          { key: 'method', header: t('common.method'), cell: p => t(`status.method_${p.method}` as MessageKey) },
          { key: 'ref', header: t('common.reference'), cell: p => p.reference ?? '—' },
          { key: 'dir', header: t('finance.payments.direction'), hideOnCard: true, cell: p => (
            <Pill tone={p.direction === 'in' ? 'good' : 'problem'} icon={p.direction === 'in' ? ArrowDownLeft : ArrowUpRight}>{t(`status.direction_${p.direction}` as MessageKey)}</Pill>) },
          { key: 'amount', header: t('common.amount'), align: 'right', hideOnCard: true, cell: p => <span className="font-semibold">{formatMoney(p.amount)}</span> },
        ]}
        footer={<Pager page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onPage={setPage} />} />
      <RecordPayment open={adding} onOpenChange={setAdding} />
    </div>
  );
}
