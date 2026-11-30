import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { Field } from '@/shared/components/Section';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { FormDialog } from '@/shared/forms/FormDialog';
import { formatDateTime, formatMoney, formatPct } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import { DecideButtons } from '../components/DecideButtons';

interface Approval {
  id: string; division_id: string | null; type: string; title: string; amount: number | null; details: Record<string, unknown>;
  ref_type: string | null; ref_id: string | null; status: string; requested_by: string | null; decided_by: string | null;
  decided_at: string | null; comment: string | null; created_at: string;
  requester?: { full_name: string } | null; decider?: { full_name: string } | null;
}
type Tab = 'pending' | 'approved' | 'rejected' | 'all';

function Details({ a }: { a: Approval }) {
  const { t } = useI18n();
  const d = a.details as Record<string, unknown>;
  const reasons = (d.reasons as { reason: string; discount_pct?: number; limit_pct?: number; credit?: number; credit_limit?: number }[] | undefined) ?? [];
  const prices = (o: unknown) => Object.entries((o as Record<string, number>) ?? {}).map(([k, v]) => `${k}: ${formatMoney(v)}`).join(' · ');
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <Field label={t('common.type')}>{t(`status.approval_${a.type}` as MessageKey)}</Field>
      <Field label={t('common.amount')}>{a.amount !== null ? formatMoney(a.amount) : '—'}</Field>
      <Field label={t('common.when')}>{formatDateTime(a.created_at)}</Field>
      <Field label={t('common.who')}>{a.requester?.full_name ?? '—'}</Field>
      {reasons.length > 0 && (
        <div className="col-span-2">
          <dt className="text-xs text-muted-foreground">{t('approvals.detail.reasons')}</dt>
          {reasons.map(r => (
            <dd key={r.reason} className="font-medium">
              {r.reason === 'discount'
                ? t('approvals.detail.discount', { pct: formatPct(r.discount_pct ?? 0), limit: formatPct(r.limit_pct ?? 0) })
                : t('approvals.detail.creditLimit', { credit: formatMoney(r.credit ?? 0), limit: formatMoney(r.credit_limit ?? 0) })}
            </dd>
          ))}
        </div>
      )}
      {a.type === 'price_change' && (
        <>
          <Field label={t('approvals.detail.oldPrices')} className="col-span-2">{prices(d.old)}</Field>
          <Field label={t('approvals.detail.newPrices')} className="col-span-2">{prices(d.new)}</Field>
        </>
      )}
      {typeof d.reason === 'string' && d.reason && <Field label={t('approvals.detail.reason')} className="col-span-2">{d.reason}</Field>}
      {typeof d.supplier === 'string' && <Field label={t('approvals.detail.supplier')}>{d.supplier}</Field>}
      {a.comment && <Field label={t('approvals.reason')} className="col-span-2">{a.comment}</Field>}
    </dl>
  );
}

/** The approval queue: filters, approve / reject with a comment, and the full history */
export default function Approvals() {
  const { t, timeAgo } = useI18n();
  const { can, divisionById, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('pending');
  const openId = params.get('id');

  const q = useQuery({
    queryKey: ['approvals', tab],
    queryFn: async () => {
      let query = supabase.from('approval_requests')
        .select('*, requester:profiles!approval_requests_requested_by_fkey(full_name), decider:profiles!approval_requests_decided_by_fkey(full_name)')
        .order('created_at', { ascending: tab === 'pending' }).limit(200);
      if (tab !== 'all') query = query.eq('status', tab);
      return must(await query) as Approval[];
    },
  });
  const { data: one } = useQuery({
    queryKey: ['approvals', 'one', openId],
    enabled: !!openId,
    queryFn: async () => must(await supabase.from('approval_requests')
      .select('*, requester:profiles!approval_requests_requested_by_fkey(full_name), decider:profiles!approval_requests_decided_by_fkey(full_name)')
      .eq('id', openId!).maybeSingle()) as Approval | null,
  });
  const close = () => { const n = new URLSearchParams(params); n.delete('id'); setParams(n, { replace: true }); };
  const withdraw = useAction((id: string) => rpc('cancel_approval', { p_id: id }),
    { success: t('approvals.cancelled'), invalidate: [['approvals'], ['badge', 'approvals']], onSuccess: close });

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={t('approvals.title')} description={t('approvals.subtitle')} />
      <Tabs value={tab} onValueChange={v => setTab(v as Tab)}>
        <TabsList className="grid grid-cols-4 w-full sm:w-auto sm:inline-grid">
          {(['pending', 'approved', 'rejected', 'all'] as Tab[]).map(k => <TabsTrigger key={k} value={k}>{t(`approvals.tabs.${k}`)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <DataView
        rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}
        rowKey={a => a.id}
        onRowClick={a => setParams({ id: a.id })}
        empty={{ icon: CheckSquare, title: tab === 'pending' ? t('approvals.emptyPending') : t('approvals.empty') }}
        card={{
          primary: a => a.title,
          secondary: a => [t(`status.approval_${a.type}` as MessageKey), divisionById(a.division_id)?.short_name, timeAgo(a.created_at)].filter(Boolean).join(' · '),
          aside: a => <span className="font-semibold tabular-nums">{a.amount !== null ? formatMoney(a.amount) : ''}</span>,
        }}
        columns={[
          { key: 'title', header: t('common.description'), cell: a => <span className="font-medium">{a.title}</span>, hideOnCard: true },
          { key: 'type', header: t('common.type'), cell: a => <Pill tone="info" icon={null}>{t(`status.approval_${a.type}` as MessageKey)}</Pill>, hideOnCard: true },
          { key: 'division', header: t('common.division'), cell: a => divisionById(a.division_id)?.short_name ?? '—', hideOnCard: true },
          { key: 'who', header: t('common.who'), cell: a => a.requester?.full_name ?? '—' },
          { key: 'when', header: t('common.when'), cell: a => timeAgo(a.created_at), hideOnCard: true },
          { key: 'amount', header: t('common.amount'), align: 'right', cell: a => (a.amount !== null ? formatMoney(a.amount) : '—'), hideOnCard: true },
          { key: 'status', header: t('common.status'), cell: a => <StatusPill status={a.status} /> },
          ...(tab === 'pending' && can('approvals.decide') ? [{
            key: 'act', header: t('common.actions'), cell: (a: Approval) => <div onClick={e => e.stopPropagation()}><DecideButtons id={a.id} title={a.title} /></div>,
          }] : []),
        ]}
      />
      <FormDialog open={!!openId && !!one} onOpenChange={o => { if (!o) close(); }} title={one?.title ?? ''}
        description={one ? <StatusPill status={one.status} /> : undefined}
        footer={one?.status === 'pending' ? (
          <>
            {one.requested_by === user?.id && !can('approvals.decide') &&
              <Button variant="outline" onClick={() => withdraw.mutate(one.id)} disabled={withdraw.isPending}>{t('approvals.cancel')}</Button>}
            {can('approvals.decide') && <DecideButtons id={one.id} title={one.title} size="default" onDone={close} />}
          </>
        ) : <Button variant="outline" onClick={close}>{t('common.close')}</Button>}>
        {one && <Details a={one} />}
        {one?.decided_at && <p className="text-xs text-muted-foreground">{t('approvals.decidedBy', { name: one.decider?.full_name ?? '—' })} · {formatDateTime(one.decided_at)}</p>}
      </FormDialog>
    </div>
  );
}
