import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { Pill, type Tone } from '@/shared/components/StatusPill';
import { SelectField, TextField } from '@/shared/forms/Fields';
import { FormDialog } from '@/shared/forms/FormDialog';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { addDays, formatDateTime, today } from '@/shared/lib/format';
import { dayEnd, dayStart } from '@/finance/lib';
import type { MessageKey } from '@/shared/i18n/messages';

interface Entry {
  id: number; user_id: string | null; action: string; table_name: string; record_id: string | null; division_id: string | null; summary: string | null;
  before: Record<string, unknown> | null; after: Record<string, unknown> | null; created_at: string; who: { full_name: string } | null;
}
const PAGE = 50;
const TABLES = ['sales', 'payments', 'expenses', 'products', 'product_prices', 'customers', 'suppliers', 'purchase_orders', 'goods_receipts', 'stock_transfers', 'stock_counts',
  'shipments', 'milling_runs', 'projects', 'material_requests', 'contracts', 'properties', 'attendance', 'deliveries', 'approval_requests', 'profiles', 'company_settings', 'locations', 'stock_movements'];
const TONE: Record<string, Tone> = { insert: 'good', update: 'info', delete: 'problem', approve: 'good', reject: 'problem', create_user: 'info' };
const SKIP = new Set(['updated_at', 'created_at', 'id']);

/** Who did what, when — searchable, with what changed */
export default function Activity() {
  const { t } = useI18n();
  const { divisionById } = useAuth();
  const [flt, setFlt] = useState({ table: 'all', action: 'all', from: addDays(today(), -6), to: today(), q: '' });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Entry | null>(null);
  const set = (k: keyof typeof flt, v: string) => { setFlt(s => ({ ...s, [k]: v })); setPage(0); };
  const list = useQuery({
    queryKey: ['activity', flt, page],
    queryFn: async () => {
      let q = supabase.from('activity_log').select('*, who:profiles!activity_log_user_id_fkey(full_name)', { count: 'exact' })
        .gte('created_at', dayStart(flt.from)).lt('created_at', dayEnd(flt.to))
        .order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (flt.table !== 'all') q = q.eq('table_name', flt.table);
      if (flt.action !== 'all') q = q.eq('action', flt.action);
      if (flt.q.trim()) q = q.or(`summary.ilike.%${flt.q.trim()}%,record_id.ilike.%${flt.q.trim()}%`);
      const res = await q;
      return { rows: must(res) as unknown as Entry[], count: res.count ?? 0 };
    },
  });
  const tableName = (n: string) => { const k = `activity.tables.${n}` as MessageKey; const v = t(k); return v === k ? n : v; };
  const what = (e: Entry) => {
    if (e.summary) return e.summary;
    const ref = (e.after?.number ?? e.after?.name ?? e.before?.number ?? e.before?.name ?? e.after?.title ?? '') as string;
    return `${t(`activity.actions.${e.action}` as MessageKey)} ${tableName(e.table_name).toLowerCase()}${ref ? ` ${ref}` : ''}`;
  };
  const changes = (e: Entry) => {
    const keys = new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})]);
    return [...keys].filter(k => !SKIP.has(k) && JSON.stringify(e.before?.[k]) !== JSON.stringify(e.after?.[k]))
      .map(k => ({ k, before: e.before?.[k], after: e.after?.[k] }));
  };
  const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.activity')} description={t('activity.subtitle')} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
        <div className="relative lg:col-span-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={flt.q} onChange={e => set('q', e.target.value)} placeholder={t('activity.search')} aria-label={t('activity.search')} className="h-11 pl-9" />
        </div>
        <SelectField label={<span className="sr-only">{t('activity.what')}</span>} value={flt.table} onChange={v => set('table', v)}
          options={[{ value: 'all', label: t('activity.allRecords') }, ...TABLES.map(x => ({ value: x, label: tableName(x) }))]} />
        <SelectField label={<span className="sr-only">{t('activity.action')}</span>} value={flt.action} onChange={v => set('action', v)}
          options={[{ value: 'all', label: t('activity.allActions') }, ...Object.keys(TONE).map(a => ({ value: a, label: t(`activity.actions.${a}` as MessageKey) }))]} />
        <TextField label={<span className="sr-only">{t('common.from')}</span>} type="date" value={flt.from} onChange={v => set('from', v)} />
        <TextField label={<span className="sr-only">{t('common.to')}</span>} type="date" value={flt.to} onChange={v => set('to', v)} />
      </div>
      <DataView rows={list.data?.rows} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={e => String(e.id)} onRowClick={setOpenSafe(setOpen)}
        empty={{ icon: History, title: t('activity.empty') }}
        card={{ primary: e => what(e), secondary: e => `${e.who?.full_name ?? t('activity.system')} · ${formatDateTime(e.created_at)}`,
          aside: e => <Pill tone={TONE[e.action] ?? 'neutral'} icon={null}>{t(`activity.actions.${e.action}` as MessageKey)}</Pill> }}
        columns={[
          { key: 'w', header: t('common.when'), hideOnCard: true, cell: e => <span className="whitespace-nowrap">{formatDateTime(e.created_at)}</span> },
          { key: 'u', header: t('common.who'), hideOnCard: true, cell: e => e.who?.full_name ?? t('activity.system') },
          { key: 'a', header: t('activity.action'), hideOnCard: true, cell: e => <Pill tone={TONE[e.action] ?? 'neutral'} icon={null}>{t(`activity.actions.${e.action}` as MessageKey)}</Pill> },
          { key: 'x', header: t('common.what'), hideOnCard: true, cell: e => what(e) },
          { key: 'd', header: t('common.division'), cell: e => divisionById(e.division_id)?.short_name ?? '—' },
        ]}
        footer={<Pager page={page} pageSize={PAGE} total={list.data?.count ?? 0} onPage={setPage} />} />
      <FormDialog open={!!open} onOpenChange={o => { if (!o) setOpen(null); }} title={open ? what(open) : ''} className="sm:max-w-2xl"
        description={open ? `${open.who?.full_name ?? t('activity.system')} · ${formatDateTime(open.created_at)}` : undefined}
        footer={<Button variant="outline" onClick={() => setOpen(null)}>{t('common.close')}</Button>}>
        {open && (changes(open).length === 0 ? <p className="text-sm text-muted-foreground">{t('activity.noChanges')}</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground text-left"><th className="py-1">{t('activity.field')}</th><th className="py-1">{t('activity.before')}</th><th className="py-1">{t('activity.after')}</th></tr></thead>
            <tbody>{changes(open).map(c => (
              <tr key={c.k} className="border-t border-border align-top">
                <td className="py-1.5 pr-2 font-medium">{c.k}</td>
                <td className="py-1.5 pr-2 text-muted-foreground break-all">{show(c.before)}</td>
                <td className="py-1.5 break-all">{show(c.after)}</td>
              </tr>
            ))}</tbody>
          </table>
        ))}
      </FormDialog>
    </div>
  );
}

const setOpenSafe = (set: (e: Entry) => void) => (e: Entry) => set(e);
