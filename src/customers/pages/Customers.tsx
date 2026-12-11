import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, type CustomerRow } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { SelectField } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { formatMoney, formatPhone } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import { CustomerForm, CUSTOMER_KINDS } from '../components/CustomerForm';
import { byCustomer, useBalances, useCustomerDivisions } from '../hooks';

/**
 * Customers of the divisions you work in (the owner and accountant see everyone). Someone who buys from two businesses
 * is one customer linked to both, with one balance that splits per division.
 */
export default function Customers() {
  const t = useT();
  const { can, access, divisions, divisionById } = useAuth();
  const links = useCustomerDivisions();
  const [div, setDiv] = useState('all');
  const showDivisions = !!access?.sees_all || divisions.length > 1;
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [owing, setOwing] = useState('all');
  const [adding, setAdding] = useState(false);
  const list = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: async () => must(await supabase.from('customers').select('*').eq('is_active', true).order('name')) as CustomerRow[],
  });
  const balances = useBalances();
  const bal = useMemo(() => byCustomer(balances.data ?? []), [balances.data]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list.data ?? []).filter(c => (kind === 'all' || c.kind === kind)
      && (!s || c.name.toLowerCase().includes(s) || (c.phone ?? '').includes(s))
      && (div === 'all' || (links.data?.get(c.id) ?? []).includes(div))
      && (owing === 'all' || (owing === 'owing' ? (bal.get(c.id)?.balance ?? 0) > 0 : (bal.get(c.id)?.overdue ?? 0) > 0)));
  }, [list.data, q, kind, owing, bal, div, links.data]);
  const divNames = (id: string) => (links.data?.get(id) ?? []).map(d => divisionById(d)?.short_name).filter(Boolean).join(', ');

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.customers')} description={t('customers.subtitle')}
        actions={can('customers.manage') && <Button onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('customers.new')}</Button>} />
      <div className={showDivisions ? 'grid sm:grid-cols-2 lg:grid-cols-[1fr_200px_180px_180px] gap-2 items-end' : 'grid sm:grid-cols-[1fr_200px_200px] gap-2 items-end'}>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder={t('customers.search')} aria-label={t('customers.search')} className="h-11 pl-9" />
        </div>
        {showDivisions && (
          <SelectField label={<span className="sr-only">{t('common.division')}</span>} value={div} onChange={setDiv}
            options={[{ value: 'all', label: t('customers.allDivisions') }, ...divisions.map(d => ({ value: d.id, label: d.short_name }))]} />
        )}
        <SelectField label={<span className="sr-only">{t('common.type')}</span>} value={kind} onChange={setKind}
          options={[{ value: 'all', label: t('customers.allKinds') }, ...CUSTOMER_KINDS.map(k => ({ value: k, label: t(`status.customer_${k}` as MessageKey) }))]} />
        <SelectField label={<span className="sr-only">{t('common.balance')}</span>} value={owing} onChange={setOwing}
          options={[{ value: 'all', label: t('customers.everyone') }, { value: 'owing', label: t('customers.owing') }, { value: 'overdue', label: t('customers.overdueOnly') }]} />
      </div>
      <DataView rows={rows} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={c => c.id} onRowClick={c => navigate(`/customers/${c.id}`)}
        empty={{ icon: UserRound, title: t('customers.empty'), text: t('customers.emptyText') }}
        card={{ primary: c => c.name, secondary: c => [t(`status.customer_${c.kind}` as MessageKey), showDivisions ? divNames(c.id) : formatPhone(c.phone)].filter(Boolean).join(' · '),
          aside: c => { const b = bal.get(c.id); return b && b.balance > 0 ? <span className={b.overdue > 0 ? 'font-semibold text-destructive' : 'font-semibold'}>{formatMoney(b.balance)}</span> : null; } }}
        columns={[
          { key: 'n', header: t('common.name'), hideOnCard: true, cell: c => <span className="font-medium">{c.name}</span> },
          { key: 'k', header: t('common.type'), hideOnCard: true, cell: c => t(`status.customer_${c.kind}` as MessageKey) },
          ...(showDivisions ? [{ key: 'd', header: t('customers.businesses'), hideOnCard: true, cell: (c: CustomerRow) => divNames(c.id) || '—' }] : []),
          { key: 'p', header: t('common.phone'), hideOnCard: true, cell: c => formatPhone(c.phone) },
          { key: 'l', header: t('customers.creditLimit'), align: 'right', cell: c => formatMoney(c.credit_limit) },
          { key: 'b', header: t('customers.owes'), align: 'right', hideOnCard: true, cell: c => formatMoney(bal.get(c.id)?.balance ?? 0) },
          { key: 'o', header: t('common.overdue'), cell: c => { const o = bal.get(c.id)?.overdue ?? 0; return o > 0 ? <Pill tone="problem">{formatMoney(o)}</Pill> : '—'; } },
        ]} />
      <CustomerForm open={adding} onOpenChange={setAdding} customer={null} />
    </div>
  );
}
