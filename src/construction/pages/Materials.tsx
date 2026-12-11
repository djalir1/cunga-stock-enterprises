import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, PackageCheck, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction, type ProductRow } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Field } from '@/shared/components/Section';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, SelectField, TextAreaField, TextField, NumberField, hasErrors } from '@/shared/forms/Fields';
import { LocationSelect, MethodSelect, ProductPicker } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatDate, formatMoney, formatQty, today } from '@/shared/lib/format';
import type { MaterialRequest } from '../types';
import { useHardwareDivisionId, useProjectCosts } from '../hooks';

const SELECT = '*, project:projects(name), requester:profiles!material_requests_created_by_fkey(full_name), material_request_lines(id, product_id, description, qty, unit, est_unit_cost, product:products(name))';
type Tab = 'open' | 'done' | 'all';
const estTotal = (r: MaterialRequest) => (r.material_request_lines ?? []).reduce((s, l) => s + Number(l.qty) * Number(l.est_unit_cost), 0);

interface Line { key: string; product: ProductRow | null; description: string; qty: string; unit: string }
const newLine = (): Line => ({ key: crypto.randomUUID(), product: null, description: '', qty: '', unit: 'pc' });

function NewRequest({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const { data: projects = [] } = useProjectCosts();
  const { data: hwId } = useHardwareDivisionId();
  const [f, setF] = useState({ project: '', source: 'hardware', needed: '', notes: '' });
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  useEffect(() => { if (open) { setF({ project: '', source: 'hardware', needed: '', notes: '' }); setLines([newLine()]); setError(null); setErrors({}); } }, [open]);

  const save = useAction(() => rpc<{ number: string }>('create_material_request', {
    p: {
      project_id: f.project, source: f.source, needed_by: f.needed || null, notes: f.notes,
      lines: lines.filter(l => Number(l.qty) > 0).map(l => ({
        product_id: f.source === 'hardware' ? l.product?.id : null,
        description: f.source === 'external' ? l.description.trim() : null,
        qty: Number(l.qty), unit: f.source === 'hardware' ? l.product?.base_unit : l.unit,
      })),
    },
  }), { success: r => t('construction.materials.sent', { number: r.number }), invalidate: [['construction']], onSuccess: () => onOpenChange(false) });

  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (!f.project) e.project = t('validation.pickOne');
    setErrors(e);
    const ok = lines.filter(l => Number(l.qty) > 0 && (f.source === 'hardware' ? l.product : l.description.trim()));
    if (ok.length === 0 || ok.length !== lines.filter(l => l.qty || l.product || l.description).length) { setError(t('construction.materials.linesError')); return; }
    setError(null);
    if (!hasErrors(e)) save.mutate(undefined);
  };
  const set = (k: string, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === k ? { ...l, ...patch } : l)));

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('construction.materials.new')} description={t('construction.materials.newText')} className="sm:max-w-2xl"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('construction.materials.send')}</Button>
      </>}>
      <SelectField label={t('construction.project')} value={f.project} onChange={v => setF({ ...f, project: v })} error={errors.project} required placeholder={t('common.choose')}
        options={projects.filter(p => p.health !== 'closed').map(p => ({ value: p.project_id, label: p.name }))} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('construction.materials.source')} value={f.source} onChange={v => { setF({ ...f, source: v }); setLines([newLine()]); }}
          options={[{ value: 'hardware', label: t('construction.materials.fromHardware') }, { value: 'external', label: t('construction.materials.external') }]} />
        <TextField type="date" label={t('construction.materials.neededBy')} value={f.needed} onChange={v => setF({ ...f, needed: v })} />
      </div>
      <div className="space-y-3">
        <p className="text-sm font-medium">{t('construction.materials.items')}</p>
        {lines.map(l => (
          <div key={l.key} className="rounded-lg border border-border p-3 space-y-2">
            {f.source === 'hardware'
              ? <ProductPicker divisionId={hwId ?? undefined} value={l.product} onChange={p => set(l.key, { product: p })} placeholder={t('construction.materials.pickProduct')} />
              : <TextField label={t('common.description')} value={l.description} onChange={v => set(l.key, { description: v })} />}
            <div className="flex items-end gap-2">
              <NumberField label={t('common.quantity')} value={l.qty} onChange={v => set(l.key, { qty: v })} className="flex-1"
                suffix={f.source === 'hardware' ? l.product?.base_unit : undefined} />
              {f.source === 'external' && <TextField label={t('common.unit')} value={l.unit} onChange={v => set(l.key, { unit: v })} className="w-24" />}
              {lines.length > 1 && (
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.removeLine')}
                  onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}><Trash2 className="w-4 h-4" /></Button>
              )}
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setLines(ls => [...ls, newLine()])}><Plus className="w-4 h-4" aria-hidden />{t('common.addLine')}</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <TextAreaField label={t('common.notes')} value={f.notes} onChange={v => setF({ ...f, notes: v })} rows={2} />
    </FormDialog>
  );
}

/** Site material requests: sites ask, the manager approves, the store issues from Hardware stock (cost goes to the project) */
export default function Materials() {
  const { t, timeAgo } = useI18n();
  const { can, hasDivision } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('open');
  const [creating, setCreating] = useState(false);
  const [deciding, setDeciding] = useState<null | 'reject'>(null);
  const [comment, setComment] = useState('');
  const [issueFrom, setIssueFrom] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buy, setBuy] = useState({ amount: '', method: 'cash', paidTo: '' });
  const { data: hwId } = useHardwareDivisionId();
  const openId = params.get('id');

  const q = useQuery({
    queryKey: ['construction', 'materials', tab],
    queryFn: async () => {
      let query = supabase.from('material_requests').select(SELECT).order('created_at', { ascending: false }).limit(200);
      if (tab === 'open') query = query.in('status', ['pending', 'approved']);
      if (tab === 'done') query = query.in('status', ['issued', 'purchased', 'rejected', 'cancelled']);
      return must(await query) as MaterialRequest[];
    },
  });
  const { data: one } = useQuery({
    queryKey: ['construction', 'materials', 'one', openId],
    enabled: !!openId,
    queryFn: async () => must(await supabase.from('material_requests').select(SELECT).eq('id', openId!).maybeSingle()) as MaterialRequest | null,
  });
  const close = () => { const n = new URLSearchParams(params); n.delete('id'); setParams(n, { replace: true }); setDeciding(null); setIssuing(false); setBuying(false); };
  const inv = [['construction']];
  const decide = useAction((approve: boolean) => rpc('decide_material_request', { p_id: openId, p_approve: approve, p_comment: comment || null }),
    { success: t('common.saved'), invalidate: inv, onSuccess: () => { setComment(''); close(); } });
  const issue = useAction(() => rpc<{ number: string }>('issue_material_request', { p_id: openId, p_from_location: issueFrom }),
    { success: r => t('construction.materials.issuedToast', { number: r.number }), invalidate: inv, onSuccess: close });
  const bought = useAction(() => rpc('mark_material_purchased', { p_id: openId, p_amount: Number(buy.amount), p_method: buy.method, p_paid_to: buy.paidTo || null }),
    { success: t('common.saved'), invalidate: inv, onSuccess: close });

  const canIssue = can('stock.transfer') && hasDivision('hardware');
  const rows = useMemo(() => q.data ?? [], [q.data]);

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={t('nav.pages.materials')} description={t('construction.materials.subtitle')}
        actions={can('materials.request') && <Button onClick={() => setCreating(true)} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('construction.materials.new')}</Button>} />
      <Tabs value={tab} onValueChange={v => setTab(v as Tab)}>
        <TabsList className="grid grid-cols-3 w-full sm:w-auto sm:inline-grid">
          <TabsTrigger value="open">{t('construction.materials.tabOpen')}</TabsTrigger>
          <TabsTrigger value="done">{t('construction.materials.tabDone')}</TabsTrigger>
          <TabsTrigger value="all">{t('common.all')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <DataView rows={rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={r => r.id}
        onRowClick={r => setParams({ id: r.id })}
        empty={{ icon: ClipboardList, title: t('construction.materials.empty'), text: t('construction.materials.emptyText') }}
        card={{ primary: r => `${r.number} · ${r.project?.name ?? ''}`, secondary: r => (r.material_request_lines ?? []).map(l => l.product?.name ?? l.description).join(', '), aside: r => <StatusPill status={r.status} /> }}
        columns={[
          { key: 'num', header: t('common.number'), cell: r => <span className="font-medium">{r.number}</span>, hideOnCard: true },
          { key: 'project', header: t('construction.project'), cell: r => r.project?.name ?? '—', hideOnCard: true },
          { key: 'source', header: t('construction.materials.source'), cell: r => <Pill tone="info" icon={null}>{r.source === 'hardware' ? t('construction.materials.fromHardware') : t('construction.materials.external')}</Pill> },
          { key: 'items', header: t('construction.materials.items'), cell: r => t('common.itemsCount_other', { count: r.material_request_lines?.length ?? 0 }), hideOnCard: true },
          { key: 'needed', header: t('construction.materials.neededBy'), cell: r => formatDate(r.needed_by) },
          { key: 'est', header: t('construction.materials.estCost'), align: 'right', cell: r => formatMoney(estTotal(r)) },
          { key: 'when', header: t('common.when'), cell: r => timeAgo(r.created_at), hideOnCard: true },
          { key: 'status', header: t('common.status'), cell: r => <StatusPill status={r.status} />, hideOnCard: true },
        ]} />

      <FormDialog open={!!openId && !!one} onOpenChange={o => { if (!o) close(); }} title={one ? `${one.number} · ${one.project?.name ?? ''}` : ''}
        description={one && <StatusPill status={one.status} />} className="sm:max-w-xl"
        footer={!one ? null : one.status === 'pending' && can('materials.approve') && hasDivision('construction') ? (
          deciding === 'reject'
            ? <><Button variant="outline" onClick={() => setDeciding(null)}>{t('common.back')}</Button>
                <Button variant="destructive" disabled={decide.isPending || !comment.trim()} onClick={() => decide.mutate(false)}>{t('common.reject')}</Button></>
            : <><Button variant="outline" className="text-destructive" onClick={() => setDeciding('reject')}>{t('common.reject')}</Button>
                <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={decide.isPending} onClick={() => decide.mutate(true)}>{t('common.approve')}</Button></>
        ) : one.status === 'approved' && one.source === 'hardware' && canIssue ? (
          issuing
            ? <><Button variant="outline" onClick={() => setIssuing(false)}>{t('common.back')}</Button>
                <Button disabled={!issueFrom || issue.isPending} onClick={() => issue.mutate(undefined)} className="gap-2"><PackageCheck className="w-4 h-4" aria-hidden />{t('construction.materials.issue')}</Button></>
            : <Button onClick={() => setIssuing(true)} className="gap-2"><PackageCheck className="w-4 h-4" aria-hidden />{t('construction.materials.issueFromHardware')}</Button>
        ) : one.status === 'approved' && one.source === 'external' && can('materials.approve') ? (
          buying
            ? <><Button variant="outline" onClick={() => setBuying(false)}>{t('common.back')}</Button>
                <Button disabled={!Number(buy.amount) || bought.isPending} onClick={() => bought.mutate(undefined)}>{t('common.save')}</Button></>
            : <Button onClick={() => { setBuy({ amount: String(Math.round(estTotal(one))), method: 'cash', paidTo: '' }); setBuying(true); }} className="gap-2"><ShoppingCart className="w-4 h-4" aria-hidden />{t('construction.materials.markBought')}</Button>
        ) : <Button variant="outline" onClick={close}>{t('common.close')}</Button>}>
        {one && (
          <>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Field label={t('construction.materials.source')}>{one.source === 'hardware' ? t('construction.materials.fromHardware') : t('construction.materials.external')}</Field>
              <Field label={t('construction.materials.neededBy')}>{formatDate(one.needed_by)}</Field>
              <Field label={t('common.who')}>{one.requester?.full_name ?? '—'}</Field>
              <Field label={t('construction.materials.estCost')}>{formatMoney(estTotal(one))}</Field>
              {one.notes && <Field label={t('common.notes')} className="col-span-2">{one.notes}</Field>}
              {one.decision_comment && <Field label={t('construction.materials.decision')} className="col-span-2">{one.decision_comment}</Field>}
            </dl>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {(one.material_request_lines ?? []).map(l => (
                <li key={l.id} className="px-3 py-2 flex justify-between gap-2 text-sm">
                  <span className="truncate">{l.product?.name ?? l.description}</span>
                  <span className="tabular-nums whitespace-nowrap">{formatQty(l.qty, l.unit)}</span>
                </li>
              ))}
            </ul>
            {deciding === 'reject' && <TextAreaField label={t('construction.materials.rejectReason')} value={comment} onChange={setComment} required />}
            {issuing && <LocationSelect label={t('construction.materials.issueFrom')} divisionId={hwId} types={['warehouse', 'shop']} value={issueFrom} onChange={setIssueFrom} />}
            {buying && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <MoneyField label={t('common.amount')} value={buy.amount} onChange={v => setBuy({ ...buy, amount: v })} required />
                  <MethodSelect label={t('common.method')} value={buy.method} onChange={v => setBuy({ ...buy, method: v })} />
                </div>
                <TextField label={t('construction.expenses.paidTo')} value={buy.paidTo} onChange={v => setBuy({ ...buy, paidTo: v })} />
              </div>
            )}
            {one.status === 'issued' && <p className="text-xs text-muted-foreground">{t('construction.materials.issuedNote', { date: formatDate(one.decided_at ?? today()) })}</p>}
          </>
        )}
      </FormDialog>
      <NewRequest open={creating} onOpenChange={setCreating} />
    </div>
  );
}
