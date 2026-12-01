import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Banknote, FileText, Printer, Receipt, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { usePageCrumb } from '@/shared/layout/breadcrumbs';
import { PageHeader } from '@/shared/components/PageHeader';
import { Field, Section } from '@/shared/components/Section';
import { StatusPill } from '@/shared/components/StatusPill';
import { ErrorState } from '@/shared/components/DataView';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { FormDialog } from '@/shared/forms/FormDialog';
import { NumberField, TextField } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { formatDate, formatDateTime, formatMoney, formatQty } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';

export interface SaleFull {
  id: string; number: string; division_id: string; location_id: string; customer_id: string | null; kind: string; status: string; sale_date: string; due_date: string | null;
  price_level: string; subtotal: number; discount_amount: number; vat_amount: number; total: number; paid_amount: number; balance: number; cost_total: number;
  ebm_receipt_no: string | null; is_export: boolean; destination: string | null; delivery_status: string; notes: string | null;
  customers: { name: string; phone: string | null; tin: string | null; address: string | null } | null; locations: { name: string; address: string | null } | null;
  sale_lines: { id: string; qty: number; unit_code: string; factor: number; unit_price: number; vat_rate: number; line_total: number; unit_cost: number; grade: string | null; products: { name: string; sku: string; base_unit: string } | null }[];
  payment_allocations: { amount: number; payments: { number: string; method: string; paid_at: string; reference: string | null } | null }[];
  creator: { full_name: string } | null;
}

export const SALE_SELECT = '*, customers(name, phone, tin, address), locations(name, address), sale_lines(id, qty, unit_code, factor, unit_price, vat_rate, line_total, unit_cost, grade, products(name, sku, base_unit)), payment_allocations(amount, payments(number, method, paid_at, reference)), creator:profiles!sales_created_by_fkey(full_name)';

export function useSale(id: string | undefined) {
  return useQuery({
    queryKey: ['sales', 'one', id],
    enabled: !!id,
    queryFn: async () => must(await supabase.from('sales').select(SALE_SELECT).eq('id', id!).maybeSingle()) as SaleFull | null,
  });
}

/** One sale: lines, payments, balance; EBM number, record a payment, print receipt / invoice / delivery note */
export default function SaleDetail() {
  const t = useT();
  const { id } = useParams();
  const { can } = useAuth();
  const q = useSale(id);
  const s = q.data;
  usePageCrumb(s?.number);
  const [ebm, setEbm] = useState('');
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (s) { setEbm(s.ebm_receipt_no ?? ''); setAmount(String(s.balance)); } }, [s]);

  const inv = [['sales'], ['approvals']];
  const saveEbm = useAction(() => rpc('set_sale_ebm', { p_sale: id, p_ebm: ebm }), { success: t('common.saved'), invalidate: inv });
  const pay = useAction((p: Record<string, unknown>) => rpc('record_payment', { p }), { success: t('sales.paymentSaved'), invalidate: inv, onSuccess: () => setPaying(false) });

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !s) return <ErrorState error={q.error ?? new Error('not found')} onRetry={() => q.refetch()} />;
  const showCost = can('finance.view');
  const effStatus = s.status === 'completed' && Number(s.balance) > 0 ? (Number(s.paid_amount) > 0 ? 'partly_paid' : 'unpaid') : s.status === 'completed' ? 'paid' : s.status;

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link to={-1 as unknown as string} onClick={e => { e.preventDefault(); history.back(); }}><ArrowLeft className="w-4 h-4 mr-1" />{t('common.back')}</Link></Button>
      <PageHeader title={<span className="flex items-center gap-3 flex-wrap">{s.number}<StatusPill status={effStatus} /></span>}
        description={`${s.customers?.name ?? t('common.walkIn')} · ${formatDateTime(s.sale_date)} · ${s.locations?.name ?? ''}`}
        actions={s.status === 'completed' && <>
          <Button variant="outline" size="sm" asChild><Link to={`/print/receipt/${s.id}`}><Receipt className="w-4 h-4 mr-1" />{t('sales.printReceipt')}</Link></Button>
          <Button variant="outline" size="sm" asChild><Link to={`/print/invoice/${s.id}`}><FileText className="w-4 h-4 mr-1" />{t('sales.printInvoice')}</Link></Button>
          <Button variant="outline" size="sm" asChild><Link to={`/print/delivery/${s.id}`}><Truck className="w-4 h-4 mr-1" />{t('sales.printDelivery')}</Link></Button>
        </>} />

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label={t('common.total')}><span className="text-lg">{formatMoney(s.total)}</span></Field>
        <Field label={t('common.paid')}><span className="text-lg">{formatMoney(s.paid_amount)}</span></Field>
        <Field label={t('common.balance')}><span className={Number(s.balance) > 0 ? 'text-lg text-destructive' : 'text-lg'}>{formatMoney(s.balance)}</span></Field>
        <Field label={t('common.dueDate')}>{formatDate(s.due_date)}</Field>
        {showCost && <Field label={t('common.margin')}>{formatMoney(Number(s.total) - Number(s.cost_total))}</Field>}
        {s.is_export && <Field label={t('sales.destination')}>{s.destination}</Field>}
        <Field label={t('sales.soldBy')}>{s.creator?.full_name ?? '—'}</Field>
      </dl>

      <Section title={t('sales.lines')}>
        <ul className="divide-y divide-border">
          {s.sale_lines.map(l => (
            <li key={l.id} className="py-2 flex items-start gap-3 text-sm">
              <div className="flex-1 min-w-0">
                <p className="font-medium">{l.products?.name}{l.grade ? ` · ${t('common.grade')} ${l.grade}` : ''}</p>
                <p className="text-xs text-muted-foreground">{formatQty(l.qty)} {l.unit_code}{Number(l.factor) !== 1 ? ` (${formatQty(Number(l.qty) * Number(l.factor), l.products?.base_unit)})` : ''} × {formatMoney(l.unit_price)}</p>
              </div>
              <span className="font-semibold tabular-nums">{formatMoney(l.line_total)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 text-sm border-t border-border pt-3">
          <div className="flex justify-between"><dt>{t('common.subtotal')}</dt><dd className="tabular-nums">{formatMoney(s.subtotal)}</dd></div>
          {Number(s.discount_amount) > 0 && <div className="flex justify-between"><dt>{t('sales.discount')}</dt><dd className="tabular-nums">−{formatMoney(s.discount_amount)}</dd></div>}
          <div className="flex justify-between text-muted-foreground"><dt>{t('sales.vatIncluded')}</dt><dd className="tabular-nums">{formatMoney(s.vat_amount)}</dd></div>
          <div className="flex justify-between font-bold text-base"><dt>{t('common.total')}</dt><dd className="tabular-nums">{formatMoney(s.total)}</dd></div>
        </dl>
      </Section>

      <Section title={t('sales.payments')} action={s.status === 'completed' && Number(s.balance) > 0 && can('payments.record') &&
        <Button size="sm" onClick={() => setPaying(true)}><Banknote className="w-4 h-4 mr-1" />{t('sales.recordPayment')}</Button>}>
        {s.payment_allocations.length === 0 ? <p className="text-sm text-muted-foreground">{t('sales.noPayments')}</p> : (
          <ul className="divide-y divide-border">
            {s.payment_allocations.map((a, i) => (
              <li key={i} className="py-2 flex justify-between text-sm">
                <span>{a.payments?.number} · {t(`status.method_${a.payments?.method}` as MessageKey)} · {formatDateTime(a.payments?.paid_at)}{a.payments?.reference ? ` · ${a.payments.reference}` : ''}</span>
                <span className="font-semibold tabular-nums">{formatMoney(a.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {s.status === 'completed' && can('sales.create') && (
        <Section title={t('sales.ebm')} description={t('sales.ebmHint')}>
          <div className="flex gap-2">
            <Input value={ebm} onChange={e => setEbm(e.target.value)} className="h-11 max-w-xs" aria-label={t('sales.ebm')} />
            <Button variant="outline" onClick={() => saveEbm.mutate(undefined)} disabled={saveEbm.isPending}><Printer className="w-4 h-4 mr-1 hidden" />{t('common.save')}</Button>
          </div>
        </Section>
      )}

      <FormDialog open={paying} onOpenChange={setPaying} title={t('sales.recordPayment')} description={t('sales.owes', { amount: formatMoney(s.balance) })}
        footer={<>
          <Button variant="outline" onClick={() => setPaying(false)}>{t('common.cancel')}</Button>
          <Button disabled={pay.isPending} onClick={() => {
            const a = Number(amount);
            if (!(a > 0)) { setErr(t('validation.positive')); return; }
            if (a > Number(s.balance)) { setErr(t('validation.max', { max: formatMoney(s.balance) })); return; }
            setErr(null);
            pay.mutate({ division_id: s.division_id, sale_id: s.id, location_id: s.location_id, amount: a, method, reference: ref || null });
          }}>{t('common.save')}</Button>
        </>}>
        <NumberField label={t('common.amount')} value={amount} onChange={setAmount} error={err} suffix="RWF" />
        <MethodSelect value={method} onChange={setMethod} label={t('common.method')} />
        <TextField label={t('common.reference')} value={ref} onChange={setRef} hint={t('sales.referenceHint')} />
      </FormDialog>
    </div>
  );
}
