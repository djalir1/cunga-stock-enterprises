import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { NAV, pageAllowed } from '@/shared/nav/navigation';
import { PageHeader } from '@/shared/components/PageHeader';
import { PeriodSwitch, usePeriod } from '@/shared/components/PeriodSwitch';
import { HealthPill } from '@/shared/components/StatusPill';
import { Card, CardContent } from '@/shared/ui/card';
import { NotAllowed } from '@/shared/components/NotAllowed';
import type { DivisionCode } from '@/shared/lib/types';
import { KpiRow } from '../components/KpiRow';
import { AttentionInbox } from '../components/AttentionInbox';
import { useAttention, useDivisionCards, useKpis } from '../hooks/useDashboard';

/** Same layout for every division: KPI row → attention list → the division's main modules */
export function DivisionDashboard({ code }: { code: DivisionCode }) {
  const { t } = useI18n();
  const { divisionByCode, can, hasDivision } = useAuth();
  const division = divisionByCode(code);
  const [period, setPeriod] = usePeriod('month');
  const kpis = useKpis(period, division?.id);
  const attention = useAttention(division?.id);
  const cards = useDivisionCards(period);
  if (!division) return <NotAllowed />;
  const card = cards.data?.find(c => c.code === code);
  const modules = (NAV.find(s => s.key === code)?.pages ?? []).filter(p => !p.hidden && p.path !== `/${code}` && pageAllowed(p, can, hasDivision));

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={<span className="flex items-center gap-3 flex-wrap">{division.name}{card && <HealthPill status={card.status} />}</span>}
        description={division.description}
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />
      <KpiRow data={kpis.data} loading={kpis.isLoading} hideStock={code === 'construction'} />
      <div className="grid lg:grid-cols-5 gap-4">
        <AttentionInbox data={attention.data} loading={attention.isLoading} className="lg:col-span-3" />
        <section className="lg:col-span-2" aria-labelledby="modules-title">
          <h2 id="modules-title" className="text-base font-semibold px-1 mb-3">{t('dashboard.modulesTitle')}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
            {modules.map(p => {
              const Icon = p.icon;
              return (
                <Link key={p.key} to={p.path} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring group">
                  <Card className="h-full hover:shadow-md hover:-translate-y-0.5 transition-all">
                    <CardContent className="p-4 flex items-center gap-3 min-h-[72px]">
                      <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><Icon className="w-5 h-5" aria-hidden /></span>
                      <span className="flex-1 font-medium text-sm leading-tight">{t(p.labelKey)}</span>
                      <ChevronRight className="w-4 h-4 text-muted-foreground hidden lg:block group-hover:translate-x-0.5 transition-transform" aria-hidden />
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export const ConstructionDashboard = () => <DivisionDashboard code="construction" />;
export const HardwareDashboard = () => <DivisionDashboard code="hardware" />;
export const TradingDashboard = () => <DivisionDashboard code="trading" />;
export const IndustrialDashboard = () => <DivisionDashboard code="industrial" />;
