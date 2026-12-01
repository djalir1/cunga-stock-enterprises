import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Receipt } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { StatusPill } from '@/shared/components/StatusPill';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { exportExcel, exportPdf } from '@/shared/lib/export';
import { addDays, formatDateTime, formatMoney, today } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';

export interface SaleRow {
  id: string; number: string; division_id: string; location_id: string; customer_id: string | null; kind: string; status: string; sale_date: string;
  due_date: string | null; total: number; paid_amount: number; balance: number; cost_total: number; ebm_receipt_no: string | null; delivery_status: string;
  customers: { name: string } | null; locations: { name: string } | null;
}
const PAGE = 30;

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const h = setTimeout(() => setD(v), ms); return () => clearTimeout(h); }, [v, ms]);
  return d;
}

/** Sales of one division, paged on the server: search by invoice number, status, date */
export function SalesList({ division }: { division: DivisionCode }) {
  const t = useT();
  const navigate = useNavigate();
  const { settings, can } = useAuth();
  const { division: div, divisionId } = useDivision(division);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState(addDays(today(), -29));
  const [to, setTo] = useState(today());
  const [page, setPage] = useState(0);
  const term = useDebounced(search.trim());
  useEffect(() => setPage(0), [term, status, from, to]);

  const build = (q: ReturnType<typeof supabase.from>) => {
    let x = q.select('*, customers(name), locations(name)', { count: 'exact' }).eq('division_id', divisionId!)
      .gte('sale_date', `${from}T00:00:00+02:00`).lte('sale_date', `${to}T23:59:59+02:00`).order('sale_date', { ascending: false });
    if (status === 'unpaid') x = x.eq('status', 'completed').gt('balance', 0);
    else if (status !== 'all') x = x.eq('status', status);
    if (term) x = x.or(`number.ilike.%${term}%,ebm_receipt_no.ilike.%${term}%`);
    return x;
  };
  const q = useQuery({
    queryKey: ['sales', 'list', divisionId, term, status, from, to, page],
    enabled: !!divisionId,
    queryFn: async () => {
      const { data, error, count } = await build(supabase.from('sales')).range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      return { rows: (data ?? []) as SaleRow[], count: count ?? 0 };
    },
  });
  if (!div) return <NotAllowed />;

  const doExport = async (kind: 'pdf' | 'xlsx') => {
    const { data, error } = await build(supabase.from('sales')).limit(2000);
    if (error) return;
    const rows = (data ?? []) as SaleRow[];
    const o = {
      title: t('sales.exportTitle', { division: div.name }), subtitle: `${from} – ${to}`, fileName: `sales-${division}-${from}-${to}`, company: settings?.company_name, rows,
      columns: [
        { header: t('common.number'), value: (r: SaleRow) => r.number }, { header: t('common.date'), value: (r: SaleRow) => formatDateTime(r.sale_date) },
        { header: t('common.customer'), value: (r: SaleRow) => r.customers?.name ?? t('common.walkIn') }, { header: t('common.location'), value: (r: SaleRow) => r.locations?.name },
        { header: t('common.total'), value: (r: SaleRow) => Number(r.total), numeric: true }, { header: t('common.paid'), value: (r: SaleRow) => Number(r.paid_amount), numeric: true },
        { header: t('common.balance'), value: (r: SaleRow) => Number(r.balance), numeric: true }, { header: 'EBM', value: (r: SaleRow) => r.ebm_receipt_no },
        { header: t('common.status'), value: (r: SaleRow) => t(`status.${r.status}` as never) },
      ],
      summary: [[t('common.total'), formatMoney(rows.reduce((s, r) => s + Number(r.total), 0))] as [string, string]],
    };
    if (kind === 'pdf') await exportPdf(o); else await exportExcel(o);
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.hardwareSales')} description={t('sales.subtitle', { division: div.short_name })}
        actions={can('reports.export') && <>
          <Button variant="outline" size="sm" onClick={() => doExport('xlsx')}><Download className="w-4 h-4 mr-1" />{t('common.exportExcel')}</Button>
          <Button variant="outline" size="sm" onClick={() => doExport('pdf')}><FileText className="w-4 h-4 mr-1" />{t('common.exportPdf')}</Button>
        </>} />
      <div className="grid grid-cols-2 sm:flex gap-2">
        <Input className="h-11 col-span-2 sm:max-w-xs" placeholder={t('sales.searchPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} aria-label={t('common.search')} />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-11 sm:w-48 col-span-2" aria-label={t('common.status')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('common.all')}</SelectItem>
            <SelectItem value="completed">{t('status.completed')}</SelectItem>
            <SelectItem value="unpaid">{t('sales.unpaidOnly')}</SelectItem>
            <SelectItem value="pending_approval">{t('status.pending_approval')}</SelectItem>
            <SelectItem value="rejected">{t('status.rejected')}</SelectItem>
          </SelectContent>
        </Select>
        <Input type="date" className="h-11 sm:w-40" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} aria-label={t('common.from')} />
        <Input type="date" className="h-11 sm:w-40" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} aria-label={t('common.to')} />
      </div>
      <DataView rows={q.data?.rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={r => r.id} onRowClick={r => navigate(`/sales/${r.id}`)}
        empty={{ icon: Receipt, title: t('sales.empty'), text: t('sales.emptyText') }}
        card={{ primary: r => r.customers?.name ?? t('common.walkIn'), secondary: r => `${r.number} · ${formatDateTime(r.sale_date)}`,
          aside: r => <div><p className="font-semibold tabular-nums">{formatMoney(r.total)}</p>{Number(r.balance) > 0 && r.status === 'completed' && <p className="text-xs text-destructive">{t('sales.owes', { amount: formatMoney(r.balance) })}</p>}</div> }}
        columns={[
          { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
          { key: 'd', header: t('common.date'), hideOnCard: true, cell: r => formatDateTime(r.sale_date) },
          { key: 'c', header: t('common.customer'), hideOnCard: true, cell: r => r.customers?.name ?? t('common.walkIn') },
          { key: 'l', header: t('common.location'), cell: r => r.locations?.name },
          { key: 't', header: t('common.total'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.total) },
          { key: 'b', header: t('common.balance'), align: 'right', hideOnCard: true, cell: r => (Number(r.balance) > 0 ? formatMoney(r.balance) : '—') },
          { key: 's', header: t('common.status'), cell: r => <StatusPill status={r.status === 'completed' && Number(r.balance) > 0 ? (Number(r.paid_amount) > 0 ? 'partly_paid' : 'unpaid') : r.status} /> },
        ]}
        footer={q.data && <Pager page={page} pageSize={PAGE} total={q.data.count} onPage={setPage} />} />
    </div>
  );
}

export const HardwareSales = () => <SalesList division="hardware" />;
