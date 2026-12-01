import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileSignature, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import type { Contract, ScheduleRow } from '../types';
import { ContractForm } from '../components/ContractForm';

interface Row extends Contract { paid: number; balance: number; overdue: number; next_due: string | null }

/** Sale contracts with instalments and rental contracts: what was paid, what is left, what is late */
export default function Contracts() {
  const t = useT();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [kind, setKind] = useState<'all' | 'sale' | 'rental'>('all');
  const [creating, setCreating] = useState(false);
  const q = useQuery({
    queryKey: ['construction', 'contracts'],
    queryFn: async () => {
      const contracts = must(await supabase.from('contracts').select('*, property:properties(name), customer:customers(name, phone)').order('start_date', { ascending: false })) as Contract[];
      const ids = contracts.map(c => c.id);
      const sched = ids.length ? must(await supabase.from('contract_schedule').select('*').in('contract_id', ids)) as ScheduleRow[] : [];
      const d = today();
      return contracts.map<Row>(c => {
        const rows = sched.filter(s => s.contract_id === c.id);
        return {
          ...c,
          paid: rows.reduce((s, r) => s + Number(r.paid_amount), 0),
          balance: rows.reduce((s, r) => s + Number(r.balance), 0),
          overdue: rows.filter(r => r.due_date < d).reduce((s, r) => s + Number(r.balance), 0),
          next_due: rows.filter(r => Number(r.balance) > 0).map(r => r.due_date).sort()[0] ?? null,
        };
      });
    },
  });
  const rows = (q.data ?? []).filter(c => kind === 'all' || c.kind === kind);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.contracts')} description={t('construction.contracts.subtitle')}
        actions={can('contracts.manage') && <Button onClick={() => setCreating(true)} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('construction.contracts.new')}</Button>} />
      <Tabs value={kind} onValueChange={v => setKind(v as typeof kind)}>
        <TabsList className="grid grid-cols-3 w-full sm:w-auto sm:inline-grid">
          <TabsTrigger value="all">{t('common.all')}</TabsTrigger>
          <TabsTrigger value="sale">{t('status.contract_sale')}</TabsTrigger>
          <TabsTrigger value="rental">{t('status.contract_rental')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <DataView rows={rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={c => c.id}
        onRowClick={c => navigate(`/construction/contracts/${c.id}`)}
        empty={{ icon: FileSignature, title: t('construction.contracts.empty'), text: t('construction.contracts.emptyText') }}
        card={{
          primary: c => c.customer?.name ?? '—',
          secondary: c => `${c.number} · ${c.property?.name ?? ''} · ${t(c.kind === 'sale' ? 'status.contract_sale' : 'status.contract_rental')}`,
          aside: c => c.overdue > 0 ? <Pill tone="problem">{formatMoney(c.overdue)}</Pill> : <StatusPill status={c.status} />,
        }}
        columns={[
          { key: 'num', header: t('common.number'), cell: c => <span className="font-medium">{c.number}</span>, hideOnCard: true },
          { key: 'cust', header: t('common.customer'), cell: c => c.customer?.name ?? '—', hideOnCard: true },
          { key: 'prop', header: t('construction.contracts.property'), cell: c => c.property?.name ?? '—', hideOnCard: true },
          { key: 'kind', header: t('common.type'), cell: c => t(c.kind === 'sale' ? 'status.contract_sale' : 'status.contract_rental'), hideOnCard: true },
          { key: 'paid', header: t('common.paid'), align: 'right', cell: c => formatMoney(c.paid) },
          { key: 'bal', header: t('construction.contracts.left'), align: 'right', cell: c => formatMoney(c.balance) },
          { key: 'over', header: t('common.overdue'), align: 'right', cell: c => <span className={c.overdue > 0 ? 'text-destructive font-semibold' : ''}>{formatMoney(c.overdue)}</span>, hideOnCard: true },
          { key: 'next', header: t('construction.contracts.nextDue'), cell: c => formatDate(c.next_due) },
        ]} />
      <ContractForm open={creating} onOpenChange={setCreating} onSaved={id => navigate(`/construction/contracts/${id}`)} />
    </div>
  );
}
