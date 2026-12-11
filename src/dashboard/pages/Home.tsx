import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { PageHeader } from '@/shared/components/PageHeader';
import { PeriodSwitch, usePeriod } from '@/shared/components/PeriodSwitch';
import { InstallCard } from '@/shared/pwa/InstallApp';
import { formatDate } from '@/shared/lib/format';
import { Skeleton } from '@/shared/ui/skeleton';
import { KpiRow } from '../components/KpiRow';
import { AttentionInbox } from '../components/AttentionInbox';
import { DivisionHealthCard } from '../components/DivisionHealthCard';
import { GroupView } from '../components/GroupView';
import { useAttention, useDivisionCards, useGroupView, useKpis } from '../hooks/useDashboard';

function greeting(h: number) { return h < 12 ? 'dashboard.morning' : h < 17 ? 'dashboard.afternoon' : 'dashboard.evening'; }

/**
 * The owner's 60-second view: 4 headline numbers for the whole group, then one card per business (tap to open it),
 * then what needs attention (approve right there), then the group detail below the fold.
 */
function OwnerDashboard() {
  const { t } = useI18n();
  const { access } = useAuth();
  const [period, setPeriod] = usePeriod('month');
  const kpis = useKpis(period);
  const attention = useAttention();
  const cards = useDivisionCards(period);
  const group = useGroupView(period);
  const first = access?.full_name.split(' ')[0] ?? '';
  const rangeLabel = period.from === period.to ? formatDate(period.from) : `${formatDate(period.from)} – ${formatDate(period.to)}`;

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader title={t(greeting(new Date().getHours()), { name: first })} description={t('dashboard.ownerSubtitle', { range: rangeLabel })}
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />
      <KpiRow data={kpis.data} loading={kpis.isLoading}
        links={{ sales: '/reports?tab=sales', cash: '/finance/payments', receivables: '/finance/receivables', stock: '/reports?tab=stock' }} />
      <section className="space-y-3" aria-labelledby="div-health">
        <div className="px-1">
          <h2 id="div-health" className="text-base font-semibold">{t('dashboard.divisionsTitle')}</h2>
          <p className="text-xs text-muted-foreground">{t('dashboard.divisionsHint')}</p>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {cards.isLoading && !cards.data
            ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40" />)
            : (cards.data ?? []).map(d => <DivisionHealthCard key={d.id} d={d} />)}
        </div>
      </section>
      <AttentionInbox data={attention.data} loading={attention.isLoading} />
      <InstallCard />
      <h2 className="text-base font-semibold px-1 pt-2">{t('dashboard.groupTitle')}</h2>
      <GroupView data={group.data} loading={group.isLoading} />
    </div>
  );
}

/** Owner and accountant land on the company overview; everyone else on their own division */
export default function Home() {
  const { can, divisions } = useAuth();
  if (can('dashboard.group')) return <OwnerDashboard />;
  if (divisions.length > 0) return <Navigate to={`/${divisions[0].code}`} replace />;
  return <OwnerDashboard />;
}
