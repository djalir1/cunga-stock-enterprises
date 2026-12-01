import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Banknote, CalendarClock, FileText, FileUp, HandCoins, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { usePageCrumb } from '@/shared/layout/breadcrumbs';
import { uploadFile, signedUrl } from '@/shared/lib/image';
import { errorText } from '@/shared/lib/errors';
import { PageHeader } from '@/shared/components/PageHeader';
import { KpiCard } from '@/shared/components/KpiCard';
import { DataView, ErrorState } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, TextField, hasErrors } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { formatDate, formatMoney, formatMoneyShort, today } from '@/shared/lib/format';
import type { Contract, ScheduleRow } from '../types';

/** One contract: its schedule (deposit, instalments or rent), payments against each line, and the signed document */
export default function ContractDetail() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const { can } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [paying, setPaying] = useState<ScheduleRow | null>(null);
  const [pay, setPay] = useState({ amount: '', method: 'bank', reference: '' });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const q = useQuery({
    queryKey: ['construction', 'contract', id],
    queryFn: async () => {
      const [c, s] = await Promise.all([
        supabase.from('contracts').select('*, property:properties(name), customer:customers(name, phone)').eq('id', id!).maybeSingle(),
        supabase.from('contract_schedule').select('*').eq('contract_id', id!).order('due_date'),
      ]);
      return { contract: must(c) as Contract | null, schedule: (must(s) ?? []) as ScheduleRow[] };
    },
  });
  usePageCrumb(q.data?.contract?.number);
  const record = useAction(() => rpc('record_payment', {
    p: { division_id: paying!.division_id, schedule_id: paying!.id, amount: Number(pay.amount), method: pay.method, reference: pay.reference },
  }), { success: t('construction.contracts.paymentSaved'), invalidate: [['construction'], ['customers']], onSuccess: () => setPaying(null) });
  const upload = useAction(async (file: File) => {
    const path = await uploadFile(file, 'documents');
    must(await supabase.from('contracts').update({ document_path: path }).eq('id', id!));
  }, { success: t('construction.contracts.docSaved'), invalidate: [['construction']] });

  if (q.error) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  if (q.isLoading || !q.data) return <PageSkeleton />;
  const { contract: c, schedule } = q.data;
  if (!c) return <Card><ErrorState error={new Error('not found')} /></Card>;
  const d = today();
  const total = schedule.reduce((s, r) => s + Number(r.amount), 0);
  const paid = schedule.reduce((s, r) => s + Number(r.paid_amount), 0);
  const overdue = schedule.filter(r => r.due_date < d).reduce((s, r) => s + Number(r.balance), 0);
  const next = schedule.find(r => Number(r.balance) > 0);
  const openDoc = async () => {
    if (!c.document_path) return;
    const url = await signedUrl('documents', c.document_path);
    if (url) window.open(url, '_blank', 'noopener');
    else toast.error(t('errors.generic'));
  };
  const startPay = (r: ScheduleRow) => { setPay({ amount: String(Math.round(Number(r.balance))), method: 'bank', reference: '' }); setErrors({}); setPaying(r); };
  const submitPay = () => {
    const e: Record<string, string | undefined> = {};
    if (!Number(pay.amount)) e.amount = t('validation.positive');
    else if (paying && Number(pay.amount) > Number(paying.balance)) e.amount = t('validation.max', { max: formatMoney(paying.balance) });
    setErrors(e);
    if (!hasErrors(e)) record.mutate(undefined);
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={<span className="flex items-center gap-3 flex-wrap">{c.number}<StatusPill status={c.status} /></span>}
        description={`${c.customer?.name ?? ''} · ${c.property?.name ?? ''} · ${t(c.kind === 'sale' ? 'status.contract_sale' : 'status.contract_rental')} · ${formatDate(c.start_date)}${c.end_date ? ` – ${formatDate(c.end_date)}` : ''}`}
        actions={<>
          <Button variant="outline" asChild className="gap-2"><Link to={`/customers/${c.customer_id}`}><UserRound className="w-4 h-4" aria-hidden />{t('construction.contracts.statement')}</Link></Button>
          {c.document_path && <Button variant="outline" className="gap-2" onClick={openDoc}><FileText className="w-4 h-4" aria-hidden />{t('construction.contracts.document')}</Button>}
          {can('contracts.manage') && (
            <>
              <Button variant="outline" className="gap-2" disabled={upload.isPending} onClick={() => fileRef.current?.click()}>
                <FileUp className="w-4 h-4" aria-hidden />{c.document_path ? t('construction.contracts.replaceDoc') : t('construction.contracts.uploadDoc')}
              </Button>
              <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload.mutate(f, { onError: err => toast.error(errorText(err, t)) }); }} />
            </>
          )}
        </>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title={t('construction.contracts.total')} icon={Banknote} value={formatMoneyShort(total)} />
        <KpiCard title={t('common.paid')} icon={HandCoins} value={formatMoneyShort(paid)} hint={total ? `${Math.round((paid / total) * 100)}%` : undefined} />
        <KpiCard title={t('common.overdue')} icon={CalendarClock} value={<span className={overdue > 0 ? 'text-destructive' : undefined}>{formatMoneyShort(overdue)}</span>} />
        <KpiCard title={t('construction.contracts.nextDue')} icon={CalendarClock} value={next ? formatDate(next.due_date) : '—'} hint={next ? formatMoneyShort(next.balance) : undefined} />
      </div>
      <DataView rows={schedule} rowKey={r => r.id}
        empty={{ icon: CalendarClock, title: t('construction.contracts.noSchedule') }}
        card={{
          primary: r => r.label, secondary: r => `${formatDate(r.due_date)} · ${formatMoney(r.amount)}`,
          aside: r => Number(r.balance) <= 0 ? <StatusPill status="paid" /> : r.due_date < d ? <Pill tone="problem">{t('common.overdue')}</Pill> : <StatusPill status="pending" />,
        }}
        columns={[
          { key: 'due', header: t('common.dueDate'), cell: r => formatDate(r.due_date), hideOnCard: true },
          { key: 'label', header: t('common.description'), cell: r => r.label, hideOnCard: true },
          { key: 'amount', header: t('common.amount'), align: 'right', cell: r => formatMoney(r.amount), hideOnCard: true },
          { key: 'paid', header: t('common.paid'), align: 'right', cell: r => formatMoney(r.paid_amount) },
          { key: 'bal', header: t('common.balance'), align: 'right', cell: r => formatMoney(r.balance) },
          { key: 'status', header: t('common.status'), hideOnCard: true,
            cell: r => Number(r.balance) <= 0 ? <StatusPill status="paid" /> : r.due_date < d ? <Pill tone="problem">{t('common.overdue')}</Pill> : <StatusPill status={Number(r.paid_amount) > 0 ? 'partly_paid' : 'pending'} /> },
          ...(can('payments.record') ? [{ key: 'act', header: t('common.actions'),
            cell: (r: ScheduleRow) => Number(r.balance) > 0 ? <Button size="sm" variant="outline" onClick={() => startPay(r)}>{t('construction.contracts.recordPayment')}</Button> : null }] : []),
        ]} />
      <FormDialog open={!!paying} onOpenChange={o => { if (!o) setPaying(null); }} title={t('construction.contracts.recordPayment')}
        description={paying ? `${paying.label} · ${t('common.balance')} ${formatMoney(paying.balance)}` : undefined}
        footer={<>
          <Button variant="outline" onClick={() => setPaying(null)}>{t('common.cancel')}</Button>
          <Button onClick={submitPay} disabled={record.isPending}>{record.isPending ? t('common.saving') : t('common.save')}</Button>
        </>}>
        <MoneyField label={t('common.amount')} value={pay.amount} onChange={v => setPay({ ...pay, amount: v })} error={errors.amount} required />
        <MethodSelect label={t('common.method')} value={pay.method} onChange={v => setPay({ ...pay, method: v })} />
        <TextField label={t('common.reference')} value={pay.reference} onChange={v => setPay({ ...pay, reference: v })} />
      </FormDialog>
    </div>
  );
}
