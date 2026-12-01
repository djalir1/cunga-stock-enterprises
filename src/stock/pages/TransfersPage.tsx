import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useDivision, useLocations } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import { TransferDialog } from '../components/TransferDialog';

interface Transfer {
  id: string; number: string; from_location_id: string; to_location_id: string; project_id: string | null; transfer_date: string; value: number; notes: string | null;
  stock_transfer_lines: { id: string }[]; projects: { name: string } | null;
}

/** Stock moved between shops and warehouses, and issued to construction sites */
export default function TransfersPage() {
  const t = useT();
  const { can } = useAuth();
  const { divisionId } = useDivision('hardware');
  const { data: locs = [] } = useLocations(null);
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ['transfers', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('stock_transfers').select('*, stock_transfer_lines(id), projects(name)')
      .eq('division_id', divisionId!).order('transfer_date', { ascending: false }).limit(100)) as Transfer[],
  });
  const name = (id: string) => locs.find(l => l.id === id)?.name ?? '—';
  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.transfers')} description={t('stock.transfer.pageSubtitle')}
        actions={can('stock.transfer') && <Button onClick={() => setOpen(true)}><ArrowLeftRight className="w-4 h-4 mr-2" />{t('stock.transfer.button')}</Button>} />
      <DataView rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={r => r.id}
        empty={{ icon: ArrowLeftRight, title: t('stock.transfer.empty'), text: t('stock.transfer.emptyText') }}
        card={{ primary: r => `${name(r.from_location_id)} → ${name(r.to_location_id)}`, secondary: r => `${r.number} · ${formatDateTime(r.transfer_date)}`,
          aside: r => <span className="font-semibold tabular-nums">{formatMoney(r.value)}</span> }}
        columns={[
          { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
          { key: 'd', header: t('common.date'), hideOnCard: true, cell: r => formatDateTime(r.transfer_date) },
          { key: 'f', header: t('stock.transfer.from'), hideOnCard: true, cell: r => name(r.from_location_id) },
          { key: 't', header: t('stock.transfer.to'), hideOnCard: true, cell: r => name(r.to_location_id) },
          { key: 'p', header: t('stock.transfer.project'), cell: r => r.projects ? <Pill tone="info" icon={null}>{r.projects.name}</Pill> : '—' },
          { key: 'l', header: t('stock.transfer.lines'), align: 'right', cell: r => r.stock_transfer_lines.length },
          { key: 'v', header: t('common.value'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.value) },
        ]} />
      <TransferDialog open={open} onOpenChange={setOpen} divisionId={divisionId} />
    </div>
  );
}
