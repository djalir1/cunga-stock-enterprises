import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, HardHat, MapPin, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { useLocations } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { EmptyState } from '@/shared/components/EmptyState';
import { ErrorState } from '@/shared/components/DataView';
import { StatusPill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { formatDate, formatMoneyShort, formatPct } from '@/shared/lib/format';
import { ProgressBar } from '../components/ProgressBar';
import { ProjectForm } from '../components/ProjectForm';
import { useConstruction, useProjectCosts } from '../hooks';

/** Every project: how far it is, what it has cost against its budget, and whether it is on track */
export default function Projects() {
  const t = useT();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { divisionId } = useConstruction();
  const q = useProjectCosts();
  const { data: sites = [] } = useLocations(divisionId, ['site']);
  const siteName = useMemo(() => new Map(sites.map(s => [s.id, s.name])), [sites]);
  const [creating, setCreating] = useState(false);
  const rows = (q.data ?? []).slice().sort((a, b) => (a.health === 'closed' ? 1 : 0) - (b.health === 'closed' ? 1 : 0));

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.projects')} description={t('construction.projects.subtitle')}
        actions={can('projects.manage') && <Button onClick={() => setCreating(true)} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('construction.projects.new')}</Button>} />
      {q.error ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>
        : q.isLoading ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48" />)}</div>
        : rows.length === 0 ? <Card><EmptyState icon={HardHat} title={t('construction.projects.empty')} text={t('construction.projects.emptyText')}
            action={can('projects.manage') && <Button onClick={() => setCreating(true)}>{t('construction.projects.new')}</Button>} /></Card>
        : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {rows.map(p => (
              <Link key={p.project_id} to={`/construction/projects/${p.project_id}`} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Card className="h-full hover:shadow-lg hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold leading-tight">{p.name}</p>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3" aria-hidden />{p.site_location_id ? siteName.get(p.site_location_id) ?? '—' : '—'} · {p.number}
                        </p>
                      </div>
                      <StatusPill status={p.health === 'closed' ? p.status : p.health} />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1"><span>{t('construction.projects.done')}</span><span className="font-semibold tabular-nums">{formatPct(p.progress_pct, 0)}</span></div>
                      <ProgressBar value={p.progress_pct} label={t('construction.projects.done')} />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span>{t('construction.projects.spent')}</span>
                        <span className="font-semibold tabular-nums">{formatMoneyShort(p.actual_cost)} / {formatMoneyShort(p.budget)}</span>
                      </div>
                      <ProgressBar value={p.spent_pct} label={t('construction.projects.spent')}
                        tone={p.health === 'over_budget' ? 'destructive' : p.health === 'at_risk' ? 'warning' : 'success'} />
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" aria-hidden />{formatDate(p.start_date)} – {formatDate(p.end_date)}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      <ProjectForm open={creating} onOpenChange={setCreating} onSaved={id => navigate(`/construction/projects/${id}`)} />
    </div>
  );
}
