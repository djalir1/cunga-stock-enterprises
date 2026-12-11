import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileDown, FileSpreadsheet, MessageCircle, Pencil, Phone, Wallet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction, type CustomerRow } from '@/shared/hooks/useData';
import { usePageCrumb } from '@/shared/layout/breadcrumbs';
import { PageHeader } from '@/shared/components/PageHeader';
import { Field, Section } from '@/shared/components/Section';
import { KpiCard } from '@/shared/components/KpiCard';
import { ErrorState } from '@/shared/components/DataView';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { PeriodSwitch, usePeriod } from '@/shared/components/PeriodSwitch';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, SelectField, TextField } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { exportExcel, exportPdf } from '@/shared/lib/export';
import { formatDate, formatMoney, formatPhone } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import { CustomerForm } from '../components/CustomerForm';
import { byCustomer, useBalances, useCustomerDivisions } from '../hooks';

interface Statement { opening: number; closing: number; lines: { d: string; kind: string; ref: string; division: string; debit: number; credit: number }[] }

/** A customer: what they owe per division, ageing, statement with running balance, and payment on account */
export default function CustomerDetail() {
  const t = useT();
  const { id } = useParams();
  const { can, divisions, settings, divisionById } = useAuth();
  const links = useCustomerDivisions();
  const [period, setPeriod] = usePeriod('month');
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState({ division_id: divisions[0]?.id ?? '', amount: '', method: 'cash', reference: '' });
  const c = useQuery({
    queryKey: ['customers', 'one', id],
    queryFn: async () => must(await supabase.from('customers').select('*').eq('id', id!).maybeSingle()) as CustomerRow | null,
  });
  usePageCrumb(c.data?.name);
  const balances = useBalances();
  const mine = (balances.data ?? []).filter(b => b.customer_id === id);
  const total = byCustomer(mine).get(id!);
  const st = useQuery({
    queryKey: ['customers', 'statement', id, period.from, period.to],
    queryFn: async () => rpc<Statement>('customer_statement', { p_customer: id, p_from: period.from, p_to: period.to }),
  });
  const record = useAction(() => rpc('record_payment', { p: { division_id: pay.division_id, customer_id: id, amount: Number(pay.amount), method: pay.method, reference: pay.reference || null } }),
    { success: t('customers.paymentSaved'), invalidate: [['customers']], onSuccess: () => setPaying(false) });

  if (c.error) return <ErrorState error={c.error} onRetry={() => c.refetch()} />;
  if (c.isLoading || !c.data) return <PageSkeleton />;
  const cu = c.data;
  let running = Number(st.data?.opening ?? 0);
  const lines = (st.data?.lines ?? []).map(l => { running += Number(l.debit) - Number(l.credit); return { ...l, running }; });
  const cols = [
    { header: t('common.date'), value: (l: typeof lines[number]) => formatDate(l.d) },
    { header: t('common.reference'), value: (l: typeof lines[number]) => `${t(`customers.kinds.${l.kind}` as MessageKey)} ${l.ref}` },
    { header: t('common.division'), value: (l: typeof lines[number]) => l.division },
    { header: t('customers.charged'), value: (l: typeof lines[number]) => (Number(l.debit) ? formatMoney(l.debit) : ''), numeric: true },
    { header: t('customers.paidCol'), value: (l: typeof lines[number]) => (Number(l.credit) ? formatMoney(l.credit) : ''), numeric: true },
    { header: t('common.balance'), value: (l: typeof lines[number]) => formatMoney(l.running), numeric: true },
  ];
  const exp = (k: 'pdf' | 'xlsx') => (k === 'pdf' ? exportPdf : exportExcel)({
    title: t('customers.statementOf', { name: cu.name }), subtitle: `${formatDate(period.from)} – ${formatDate(period.to)}`, columns: cols, rows: lines,
    fileName: `statement-${cu.name.replace(/\W+/g, '-')}`, company: settings?.company_name,
    summary: [[t('customers.opening'), formatMoney(st.data?.opening)], [t('customers.closing'), formatMoney(st.data?.closing)]],
  });
  const phone = cu.phone?.replace(/\D/g, '');

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={cu.name} description={[t(`status.customer_${cu.kind}` as MessageKey), formatPhone(cu.phone),
        (links.data?.get(cu.id) ?? []).length ? t('customers.buysFromList', { list: (links.data?.get(cu.id) ?? []).map(d => divisionById(d)?.short_name).filter(Boolean).join(', ') }) : null].filter(Boolean).join(' · ')}
        actions={<>
          {phone && <Button variant="outline" asChild><a href={`tel:+${phone}`}><Phone className="w-4 h-4 mr-2" aria-hidden />{t('customers.call')}</a></Button>}
          {phone && <Button variant="outline" asChild><a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4 mr-2" aria-hidden />WhatsApp</a></Button>}
          {can('customers.manage') && <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="w-4 h-4 mr-2" aria-hidden />{t('common.edit')}</Button>}
          {can('payments.record') && <Button onClick={() => setPaying(true)}><Wallet className="w-4 h-4 mr-2" aria-hidden />{t('customers.receivePayment')}</Button>}
        </>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title={t('customers.owes')} value={formatMoney(total?.balance ?? 0)} loading={balances.isLoading} />
        <KpiCard title={t('common.overdue')} value={formatMoney(total?.overdue ?? 0)} loading={balances.isLoading}
          hint={total?.oldest_overdue_date ? t('customers.since', { date: formatDate(total.oldest_overdue_date) }) : undefined} />
        <KpiCard title={t('customers.creditLimit')} value={formatMoney(cu.credit_limit)} />
        <KpiCard title={t('customers.terms')} value={`${cu.payment_terms_days} ${t('customers.days')}`} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Section title={t('customers.byDivision')}>
          {mine.length === 0 ? <p className="text-sm text-muted-foreground">{t('customers.nothingOwed')}</p> : (
            <dl className="space-y-2">{mine.map(b => (
              <div key={b.division_id} className="flex justify-between text-sm"><dt>{divisions.find(d => d.id === b.division_id)?.short_name}</dt>
                <dd className="tabular-nums">{formatMoney(b.balance)}{Number(b.overdue) > 0 && <span className="text-destructive ml-2">({t('common.overdue')} {formatMoney(b.overdue)})</span>}</dd></div>
            ))}</dl>
          )}
        </Section>
        <Section title={t('customers.ageing')}>
          <dl className="grid grid-cols-4 gap-2 text-sm">
            {([['0–30', total?.age_0_30], ['31–60', total?.age_31_60], ['61–90', total?.age_61_90], ['90+', total?.age_90_plus]] as const).map(([k, v]) => (
              <Field key={k} label={t('customers.daysRange', { range: k })}><span className={k !== '0–30' && Number(v) > 0 ? 'text-destructive' : ''}>{formatMoney(v ?? 0)}</span></Field>
            ))}
          </dl>
        </Section>
      </div>
      <Section title={t('customers.statement')}
        action={<div className="flex flex-wrap gap-2 items-center"><PeriodSwitch value={period} onChange={setPeriod} />
          {can('reports.export') && <><Button size="sm" variant="outline" onClick={() => exp('pdf')}><FileDown className="w-4 h-4" aria-label={t('common.exportPdf')} /></Button>
            <Button size="sm" variant="outline" onClick={() => exp('xlsx')}><FileSpreadsheet className="w-4 h-4" aria-label={t('common.exportExcel')} /></Button></>}</div>}>
        {st.error ? <ErrorState error={st.error} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-muted-foreground text-left">{cols.map(c2 => <th key={c2.header} className={`py-2 px-1 font-medium ${c2.numeric ? 'text-right' : ''}`}>{c2.header}</th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-border"><td className="py-2 px-1" colSpan={5}>{t('customers.opening')}</td><td className="py-2 px-1 text-right tabular-nums">{formatMoney(st.data?.opening)}</td></tr>
                {lines.map((l, i) => <tr key={i} className="border-t border-border">{cols.map(c2 => <td key={c2.header} className={`py-2 px-1 ${c2.numeric ? 'text-right tabular-nums' : ''}`}>{c2.value(l)}</td>)}</tr>)}
                <tr className="border-t-2 border-border font-semibold"><td className="py-2 px-1" colSpan={5}>{t('customers.closing')}</td><td className="py-2 px-1 text-right tabular-nums">{formatMoney(st.data?.closing)}</td></tr>
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <CustomerForm open={editing} onOpenChange={setEditing} customer={cu} />
      <FormDialog open={paying} onOpenChange={setPaying} title={t('customers.receivePayment')} description={t('customers.payHint')}
        footer={<><Button variant="outline" onClick={() => setPaying(false)}>{t('common.cancel')}</Button>
          <Button disabled={record.isPending || !(Number(pay.amount) > 0) || !pay.division_id} onClick={() => record.mutate(undefined)}>{t('common.save')}</Button></>}>
        <SelectField label={t('common.division')} value={pay.division_id} onChange={v => setPay({ ...pay, division_id: v })} options={divisions.map(d => ({ value: d.id, label: d.name }))} />
        <MoneyField label={t('common.amount')} value={pay.amount} onChange={v => setPay({ ...pay, amount: v })} required />
        <MethodSelect label={t('common.method')} value={pay.method} onChange={v => setPay({ ...pay, method: v })} />
        <TextField label={t('common.reference')} value={pay.reference} onChange={v => setPay({ ...pay, reference: v })} placeholder={t('common.optional')} />
      </FormDialog>
    </div>
  );
}
