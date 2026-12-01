import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { KpiCard } from '@/shared/components/KpiCard';
import { Pill } from '@/shared/components/StatusPill';
import { formatDate, formatMoney, formatPhone } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import type { DivisionCode } from '@/shared/lib/types';
import type { MessageKey } from '@/shared/i18n/messages';
import { useBalances } from '../hooks';

/** Customer accounts of one division: credit used vs limit, overdue, ageing — worst first */
export function AccountsPage({ division, kinds }: { division: DivisionCode; kinds?: string[] }) {
  const t = useT();
  const navigate = useNavigate();
  const { division: d, divisionId } = useDivision(division);
  const q = useBalances(divisionId);
  const rows = useMemo(() => (q.data ?? []).filter(r => !kinds || kinds.includes(r.kind)).sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(b.balance) - Number(a.balance)), [q.data, kinds]);
  const sum = (k: 'balance' | 'overdue') => rows.reduce((s, r) => s + Number(r[k]), 0);
  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t(division === 'industrial' ? 'nav.pages.distributors' : 'nav.pages.accounts')} description={t('customers.accountsSubtitle', { division: d?.name ?? '' })} />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard title={t('customers.owes')} value={formatMoney(sum('balance'))} loading={q.isLoading} />
        <KpiCard title={t('common.overdue')} value={formatMoney(sum('overdue'))} loading={q.isLoading} />
        <KpiCard title={t('customers.accountsOwing')} value={String(rows.length)} loading={q.isLoading} />
      </div>
      <DataView rows={rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={r => r.customer_id} onRowClick={r => navigate(`/customers/${r.customer_id}`)}
        empty={{ icon: Users, title: t('customers.noAccounts'), text: t('customers.noAccountsText') }}
        card={{ primary: r => r.customer_name, secondary: r => formatPhone(r.phone),
          aside: r => <span className={cn('font-semibold tabular-nums', Number(r.overdue) > 0 && 'text-destructive')}>{formatMoney(r.balance)}</span> }}
        columns={[
          { key: 'n', header: t('common.customer'), hideOnCard: true, cell: r => <span className="font-medium">{r.customer_name}</span> },
          { key: 'k', header: t('common.type'), hideOnCard: true, cell: r => t(`status.customer_${r.kind}` as MessageKey) },
          { key: 'u', header: t('customers.creditUsed'), cell: r => {
            const pct = Number(r.credit_limit) > 0 ? Math.min(100, (Number(r.balance) / Number(r.credit_limit)) * 100) : 100;
            return (
              <div className="min-w-28">
                <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden><div className={cn('h-full', pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-success')} style={{ width: `${pct}%` }} /></div>
                <p className="text-xs text-muted-foreground mt-0.5">{t('customers.ofLimit', { limit: formatMoney(r.credit_limit) })}</p>
              </div>
            );
          } },
          { key: 'b', header: t('customers.owes'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.balance) },
          { key: 'o', header: t('common.overdue'), cell: r => (Number(r.overdue) > 0 ? <Pill tone="problem">{formatMoney(r.overdue)}</Pill> : <Pill tone="good">{t('customers.onTime')}</Pill>) },
          { key: 'd', header: t('customers.oldest'), hideOnCard: true, cell: r => formatDate(r.oldest_overdue_date) },
          { key: 'a1', header: '0–30', align: 'right', hideOnCard: true, cell: r => formatMoney(r.age_0_30) },
          { key: 'a2', header: '31–60', align: 'right', hideOnCard: true, cell: r => formatMoney(r.age_31_60) },
          { key: 'a3', header: '61–90', align: 'right', hideOnCard: true, cell: r => formatMoney(r.age_61_90) },
          { key: 'a4', header: '90+', align: 'right', hideOnCard: true, cell: r => <span className={Number(r.age_90_plus) > 0 ? 'text-destructive font-semibold' : ''}>{formatMoney(r.age_90_plus)}</span> },
        ]} />
    </div>
  );
}
