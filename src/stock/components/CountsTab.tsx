import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction, useLocations } from '@/shared/hooks/useData';
import { DataView } from '@/shared/components/DataView';
import { StatusPill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { LocationSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { errorText } from '@/shared/lib/errors';
import { formatDate, formatMoney, formatQty } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';

interface Count { id: string; number: string; location_id: string; status: string; count_date: string; created_at: string }
interface CountLine { id: string; product_id: string; grade: string | null; batch_no: string | null; expected_qty: number; counted_qty: number | null; variance: number; unit_cost: number; products: { name: string; base_unit: string } | null }

function CountSheet({ count, onClose }: { count: Count; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const { can } = useAuth();
  const editable = count.status === 'open' && can('stock.count');
  const [search, setSearch] = useState('');
  const lines = useQuery({
    queryKey: ['stock', 'count-lines', count.id],
    queryFn: async () => must(await supabase.from('stock_count_lines').select('*, products(name, base_unit)').eq('count_id', count.id)) as CountLine[],
  });
  const saveLine = async (id: string, value: string) => {
    const { error } = await supabase.from('stock_count_lines').update({ counted_qty: value === '' ? null : Number(value) }).eq('id', id);
    if (error) toast.error(errorText(error, t));
    else qc.invalidateQueries({ queryKey: ['stock', 'count-lines', count.id] });
  };
  const submit = useAction(() => rpc<{ status: string; lines: number }>('submit_stock_count', { p_count: count.id }), {
    success: r => (r.status === 'approved' ? t('stock.counts.applied', { lines: r.lines }) : t('stock.counts.sent', { lines: r.lines })),
    invalidate: [['stock'], ['stock-levels'], ['approvals']], onSuccess: onClose,
  });
  const rows = (lines.data ?? []).filter(l => !search || l.products?.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (a.products?.name ?? '').localeCompare(b.products?.name ?? ''));
  const diff = (lines.data ?? []).filter(l => l.counted_qty !== null && Number(l.variance) !== 0);
  const diffValue = diff.reduce((s, l) => s + Math.abs(Number(l.variance)) * Number(l.unit_cost), 0);
  return (
    <FormDialog open onOpenChange={o => { if (!o) onClose(); }} title={`${count.number}`} description={t('stock.counts.sheetHint')} className="sm:max-w-2xl"
      footer={<>
        <span className="text-sm text-muted-foreground sm:mr-auto self-center">{t('stock.counts.differences', { lines: diff.length, value: formatMoney(diffValue) })}</span>
        <Button variant="outline" onClick={onClose}>{t('common.close')}</Button>
        {editable && <Button onClick={() => submit.mutate(undefined)} disabled={submit.isPending}>{t('stock.counts.submit')}</Button>}
      </>}>
      <Input placeholder={t('common.searchPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} className="h-11" aria-label={t('common.search')} />
      <ul className="divide-y divide-border">
        {rows.map(l => (
          <li key={l.id} className="py-2 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{l.products?.name}{l.grade ? ` · ${t('common.grade')} ${l.grade}` : ''}</p>
              <p className="text-xs text-muted-foreground">{t('stock.counts.expected', { qty: formatQty(l.expected_qty, l.products?.base_unit) })}
                {l.batch_no ? ` · ${l.batch_no}` : ''}</p>
            </div>
            <Input type="number" inputMode="decimal" min={0} step="any" disabled={!editable} defaultValue={l.counted_qty ?? ''}
              aria-label={t('stock.counts.counted', { name: l.products?.name ?? '' })}
              className={cn('w-28 h-11 tabular-nums', l.counted_qty !== null && Number(l.variance) !== 0 && 'border-warning')}
              onBlur={e => { if (e.target.value !== String(l.counted_qty ?? '')) saveLine(l.id, e.target.value); }} />
          </li>
        ))}
      </ul>
    </FormDialog>
  );
}

/** Stock counts: start a count at a location, enter what is on the shelf, submit (differences go to the owner) */
export function CountsTab({ divisionId }: { divisionId: string | undefined }) {
  const t = useT();
  const { can } = useAuth();
  const { data: locs = [] } = useLocations(divisionId);
  const [starting, setStarting] = useState(false);
  const [loc, setLoc] = useState('');
  const [open, setOpen] = useState<Count | null>(null);
  const q = useQuery({
    queryKey: ['stock', 'counts', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('stock_counts').select('*').eq('division_id', divisionId!).order('created_at', { ascending: false }).limit(50)) as Count[],
  });
  const start = useAction((l: string) => rpc<string>('start_stock_count', { p_location: l }), {
    success: t('stock.counts.started'), invalidate: [['stock', 'counts']],
    onSuccess: async id => {
      setStarting(false);
      const { data } = await supabase.from('stock_counts').select('*').eq('id', id).maybeSingle();
      if (data) setOpen(data as Count);
    },
  });
  const locName = (id: string) => locs.find(l => l.id === id)?.name ?? '—';
  return (
    <div className="space-y-3">
      {can('stock.count') && (
        <div className="flex justify-end"><Button onClick={() => { setLoc(''); setStarting(true); }}><ClipboardCheck className="w-4 h-4 mr-2" />{t('stock.counts.start')}</Button></div>
      )}
      <DataView rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={c => c.id} onRowClick={c => setOpen(c)}
        empty={{ icon: ClipboardCheck, title: t('stock.counts.empty'), text: t('stock.counts.emptyText') }}
        card={{ primary: c => c.number, secondary: c => `${locName(c.location_id)} · ${formatDate(c.count_date)}`, aside: c => <StatusPill status={c.status} /> }}
        columns={[
          { key: 'n', header: t('common.number'), cell: c => <span className="font-medium">{c.number}</span>, hideOnCard: true },
          { key: 'l', header: t('common.location'), cell: c => locName(c.location_id), hideOnCard: true },
          { key: 'd', header: t('common.date'), cell: c => formatDate(c.count_date), hideOnCard: true },
          { key: 's', header: t('common.status'), cell: c => <StatusPill status={c.status} />, hideOnCard: true },
        ]} />
      <FormDialog open={starting} onOpenChange={setStarting} title={t('stock.counts.start')} description={t('stock.counts.startHint')}
        footer={<>
          <Button variant="outline" onClick={() => setStarting(false)}>{t('common.cancel')}</Button>
          <Button disabled={!loc || start.isPending} onClick={() => start.mutate(loc)}>{t('stock.counts.start')}</Button>
        </>}>
        <LocationSelect divisionId={divisionId} types={['shop', 'warehouse', 'plant']} value={loc} onChange={setLoc} label={t('common.location')} />
      </FormDialog>
      {open && <CountSheet count={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
