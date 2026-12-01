import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Section } from '@/shared/components/Section';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, TextField, hasErrors } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import { DivisionFilter, FilterBar, Totals } from '../components/FilterBar';
import { num, type BillRow, type SupplierBalanceRow } from '../lib';

function PayBill({ bill, onClose }: { bill: BillRow | null; onClose: () => void }) {
  const t = useT();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank');
  const [reference, setReference] = useState('');
  const [error, setError] = useState<string | undefined>();
  const pay = useAction((p: Record<string, unknown>) => rpc('record_payment', { p }), {
    success: t('finance.payables.paid'), invalidate: [['payables'], ['payments']], onSuccess: () => { onClose(); setAmount(''); setReference(''); },
  });
  if (!bill) return null;
  const submit = () => {
    const e = Number(amount) > 0 && Number(amount) <= num(bill.balance) ? undefined : t('validation.max', { max: formatMoney(bill.balance) });
    setError(e);
    if (!hasErrors({ e })) pay.mutate({ division_id: bill.division_id, bill_id: bill.id, amount: Number(amount), method, reference });
  };
  return (
    <FormDialog open onOpenChange={o => { if (!o) onClose(); }} title={t('finance.payables.pay')}
      description={`${bill.supplier?.name ?? ''} · ${bill.number} · ${t('finance.payables.left', { amount: formatMoney(bill.balance) })}`}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={pay.isPending}>{pay.isPending ? t('common.saving') : t('finance.payables.pay')}</Button>
      </>}>
      <MoneyField label={t('common.amount')} value={amount} onChange={setAmount} error={error} required
        hint={<button type="button" className="underline" onClick={() => setAmount(String(Math.round(num(bill.balance))))}>{t('finance.payables.payAll')}</button>} />
      <MethodSelect label={t('common.method')} value={method} onChange={setMethod} />
      <TextField label={t('common.reference')} value={reference} onChange={setReference} />
    </FormDialog>
  );
}

/** What we owe suppliers: open bills (pay from here) and ageing per supplier */
export default function Payables() {
  const t = useT();
  const { can, divisionById } = useAuth();
  const [division, setDivision] = useState('all');
  const [paying, setPaying] = useState<BillRow | null>(null);
  const bills = useQuery({
    queryKey: ['payables', 'bills', division],
    queryFn: async () => {
      let q = supabase.from('supplier_bills').select('*, supplier:suppliers(name)').gt('balance', 0).order('due_date', { ascending: true, nullsFirst: false });
      if (division !== 'all') q = q.eq('division_id', division);
      return must(await q.limit(500)) as BillRow[];
    },
  });
  const ageing = useQuery({
    queryKey: ['payables', 'ageing', division],
    queryFn: async () => {
      let q = supabase.from('supplier_balances').select('*');
      if (division !== 'all') q = q.eq('division_id', division);
      return must(await q) as SupplierBalanceRow[];
    },
  });
  const total = (bills.data ?? []).reduce((s, b) => s + num(b.balance), 0);
  const overdue = (bills.data ?? []).filter(b => b.due_date && b.due_date < today()).reduce((s, b) => s + num(b.balance), 0);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.payables')} description={t('finance.payables.subtitle')} />
      <FilterBar><DivisionFilter value={division} onChange={setDivision} /></FilterBar>
      <Totals items={[
        { label: t('finance.payables.total'), value: formatMoney(total) },
        { label: t('common.overdue'), value: formatMoney(overdue), tone: overdue > 0 ? 'bad' : undefined },
        { label: t('finance.payables.bills'), value: bills.data?.length ?? '—' },
        { label: t('finance.payables.suppliers'), value: new Set((bills.data ?? []).map(b => b.supplier_id)).size },
      ]} />
      <DataView rows={bills.data} loading={bills.isLoading} error={bills.error} onRetry={() => bills.refetch()} rowKey={b => b.id}
        empty={{ icon: FileText, title: t('finance.payables.empty'), text: t('finance.payables.emptyText') }}
        card={{
          primary: b => b.supplier?.name ?? '—',
          secondary: b => `${b.number}${b.supplier_invoice_no ? ` · ${b.supplier_invoice_no}` : ''} · ${t('common.due')} ${formatDate(b.due_date)}`,
          aside: b => <span className="font-bold tabular-nums">{formatMoney(b.balance)}</span>,
        }}
        columns={[
          { key: 'sup', header: t('common.supplier'), cell: b => <span className="font-medium">{b.supplier?.name}</span>, hideOnCard: true },
          { key: 'no', header: t('common.number'), cell: b => <span className="font-mono text-xs">{b.number}</span>, hideOnCard: true },
          { key: 'div', header: t('common.division'), cell: b => divisionById(b.division_id)?.short_name ?? '—' },
          { key: 'date', header: t('common.date'), cell: b => formatDate(b.bill_date) },
          { key: 'due', header: t('common.dueDate'), hideOnCard: true, cell: b => (b.due_date && b.due_date < today()
            ? <Pill tone="problem">{formatDate(b.due_date)}</Pill> : formatDate(b.due_date)) },
          { key: 'amt', header: t('common.amount'), align: 'right', cell: b => formatMoney(b.amount) },
          { key: 'bal', header: t('common.balance'), align: 'right', hideOnCard: true, cell: b => <span className="font-bold">{formatMoney(b.balance)}</span> },
          ...(can('payments.record') ? [{ key: 'pay', header: t('common.actions'), cell: (b: BillRow) => (
            <Button size="sm" variant="outline" onClick={e => { e.stopPropagation(); setPaying(b); }}>{t('finance.payables.pay')}</Button>) }] : []),
        ]} />
      <Section title={t('finance.payables.ageing')}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground text-left">
              <th className="py-1.5 pr-2 font-medium">{t('common.supplier')}</th>
              <th className="py-1.5 px-2 font-medium text-right">{t('finance.age.a0')}</th>
              <th className="py-1.5 px-2 font-medium text-right">{t('finance.age.a31')}</th>
              <th className="py-1.5 px-2 font-medium text-right">{t('finance.age.a61')}</th>
              <th className="py-1.5 px-2 font-medium text-right">{t('finance.age.a90')}</th>
              <th className="py-1.5 pl-2 font-medium text-right">{t('common.balance')}</th>
            </tr></thead>
            <tbody>
              {(ageing.data ?? []).sort((a, b) => num(b.balance) - num(a.balance)).map(r => (
                <tr key={`${r.supplier_id}-${r.division_id}`} className="border-t border-border">
                  <td className="py-2 pr-2">{r.supplier_name}<span className="text-xs text-muted-foreground"> · {divisionById(r.division_id)?.short_name}</span></td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatMoney(r.age_0_30)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatMoney(r.age_31_60)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatMoney(r.age_61_90)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatMoney(r.age_90_plus)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums font-semibold">{formatMoney(r.balance)}</td>
                </tr>
              ))}
              {ageing.data?.length === 0 && <tr><td colSpan={6} className="py-3 text-muted-foreground">{t('finance.payables.empty')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>
      <PayBill bill={paying} onClose={() => setPaying(null)} />
    </div>
  );
}
