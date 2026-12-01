import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Banknote, ClipboardList, HardHat, Pencil, Plus, Receipt, Wallet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must } from '@/shared/hooks/useData';
import { usePageCrumb } from '@/shared/layout/breadcrumbs';
import { PageHeader } from '@/shared/components/PageHeader';
import { KpiCard } from '@/shared/components/KpiCard';
import { Section } from '@/shared/components/Section';
import { StatusPill } from '@/shared/components/StatusPill';
import { DataView, ErrorState } from '@/shared/components/DataView';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { formatDate, formatMoney, formatMoneyShort, formatPct, formatQty } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import type { Expense, Phase, Project, ProjectCost, ProjectUpdate, Worker } from '../types';
import { ProgressBar } from '../components/ProgressBar';
import { ProjectForm } from '../components/ProjectForm';
import { PhaseForm } from '../components/PhaseForm';
import { ProgressUpdateForm } from '../components/ProgressUpdateForm';
import { ExpenseForm } from '../components/ExpenseForm';
import { SignedImage } from '../components/SignedImage';

interface TransferRow { id: string; number: string; transfer_date: string; value: number; stock_transfer_lines: { id: string; qty: number; unit_cost: number; product: { name: string; base_unit: string } | null }[] }

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, timeAgo } = useI18n();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [phaseOpen, setPhaseOpen] = useState<Phase | null | 'new'>(null);
  const [logging, setLogging] = useState(false);
  const [addingExpense, setAddingExpense] = useState(false);

  const q = useQuery({
    queryKey: ['construction', 'project', id],
    queryFn: async () => {
      const [p, c, ph, up, tr, ex, wk] = await Promise.all([
        supabase.from('projects').select('*, client:customers(name), site:locations(name)').eq('id', id!).maybeSingle(),
        supabase.from('project_costs').select('*').eq('project_id', id!).maybeSingle(),
        supabase.from('project_phases').select('*').eq('project_id', id!).order('sort_order'),
        supabase.from('project_updates').select('*, author:profiles!project_updates_created_by_fkey(full_name), phase:project_phases(name)').eq('project_id', id!).order('created_at', { ascending: false }).limit(30),
        supabase.from('stock_transfers').select('id, number, transfer_date, value, stock_transfer_lines(id, qty, unit_cost, product:products(name, base_unit))').eq('project_id', id!).order('transfer_date', { ascending: false }),
        supabase.from('expenses').select('*').eq('project_id', id!).order('expense_date', { ascending: false }).limit(100),
        supabase.from('workers').select('*').eq('project_id', id!).eq('is_active', true).order('name'),
      ]);
      return {
        project: must(p) as Project | null, cost: must(c) as ProjectCost | null, phases: (must(ph) ?? []) as Phase[], updates: (must(up) ?? []) as ProjectUpdate[],
        transfers: (must(tr) ?? []) as unknown as TransferRow[], expenses: (must(ex) ?? []) as Expense[], workers: (must(wk) ?? []) as Worker[],
      };
    },
  });
  usePageCrumb(q.data?.project?.name);

  if (q.error) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  if (q.isLoading || !q.data) return <PageSkeleton />;
  const { project, cost, phases, updates, transfers, expenses, workers } = q.data;
  if (!project || !cost) return <Card><ErrorState error={new Error('not found')} /></Card>;
  const canManage = can('projects.manage');
  const canLog = canManage || can('materials.request');
  const total = cost.actual_cost || 1;
  const breakdown = [
    { key: 'materials', label: t('construction.cost.materials'), value: cost.materials },
    { key: 'labour', label: t('construction.cost.labour'), value: cost.labour },
    { key: 'expenses', label: t('construction.cost.expenses'), value: cost.expenses },
  ];
  const projectsForExpense = [cost];

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader
        title={<span className="flex items-center gap-3 flex-wrap">{project.name}<StatusPill status={cost.health === 'closed' ? project.status : cost.health} /></span>}
        description={[project.number, project.site?.name, project.client?.name, `${formatDate(project.start_date)} – ${formatDate(project.end_date)}`].filter(Boolean).join(' · ')}
        actions={<>
          {canLog && <Button onClick={() => setLogging(true)} className="gap-2"><ClipboardList className="w-4 h-4" aria-hidden />{t('construction.updates.new')}</Button>}
          {can('expenses.record') && <Button variant="outline" onClick={() => setAddingExpense(true)} className="gap-2"><Receipt className="w-4 h-4" aria-hidden />{t('construction.expenses.new')}</Button>}
          {canManage && <Button variant="outline" onClick={() => setEditing(true)} className="gap-2"><Pencil className="w-4 h-4" aria-hidden />{t('common.edit')}</Button>}
        </>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title={t('construction.projects.budget')} icon={Wallet} value={formatMoneyShort(cost.budget)} />
        <KpiCard title={t('construction.cost.actual')} icon={Banknote} value={formatMoneyShort(cost.actual_cost)}
          hint={t('construction.cost.spentPct', { pct: formatPct(cost.spent_pct, 0) })} />
        <KpiCard title={t('construction.cost.remaining')} icon={Wallet}
          value={<span className={cost.remaining < 0 ? 'text-destructive' : undefined}>{formatMoneyShort(cost.remaining)}</span>} />
        <KpiCard title={t('construction.projects.done')} icon={HardHat} value={formatPct(cost.progress_pct, 0)}
          hint={t('construction.cost.vsSpent', { pct: formatPct(cost.spent_pct, 0) })} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Section title={t('construction.cost.title')} description={t('construction.cost.text')}>
          <ul className="space-y-3">
            {breakdown.map(b => (
              <li key={b.key}>
                <div className="flex justify-between text-sm"><span>{b.label}</span><span className="font-semibold tabular-nums">{formatMoney(b.value)}</span></div>
                <ProgressBar value={(b.value / total) * 100} label={b.label} className="mt-1" />
              </li>
            ))}
          </ul>
          <div className="mt-4 pt-3 border-t border-border">
            <div className="flex justify-between text-xs mb-1"><span>{t('construction.projects.spent')}</span><span className="font-semibold">{formatPct(cost.spent_pct, 0)}</span></div>
            <ProgressBar value={cost.spent_pct} label={t('construction.projects.spent')} tone={cost.health === 'over_budget' ? 'destructive' : cost.health === 'at_risk' ? 'warning' : 'success'} />
            <div className="flex justify-between text-xs mb-1 mt-3"><span>{t('construction.projects.done')}</span><span className="font-semibold">{formatPct(cost.progress_pct, 0)}</span></div>
            <ProgressBar value={cost.progress_pct} label={t('construction.projects.done')} />
          </div>
        </Section>

        <Section title={t('construction.phases.title')} className="lg:col-span-2"
          action={canManage && <Button size="sm" variant="outline" className="gap-1" onClick={() => setPhaseOpen('new')}><Plus className="w-4 h-4" aria-hidden />{t('construction.phases.new')}</Button>}>
          {phases.length === 0 ? <p className="text-sm text-muted-foreground py-4">{t('construction.phases.empty')}</p> : (
            <ul className="divide-y divide-border">
              {phases.map(ph => (
                <li key={ph.id} className="py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="font-medium truncate">{ph.name}</span>
                      <span className="tabular-nums font-semibold">{formatPct(ph.progress_pct, 0)}</span>
                    </div>
                    <ProgressBar value={ph.progress_pct} label={ph.name} className="mt-1" tone={ph.progress_pct >= 100 ? 'success' : 'primary'} />
                    <p className="text-xs text-muted-foreground mt-1">{formatMoneyShort(ph.budget)} · {formatDate(ph.start_date)} – {formatDate(ph.end_date)}</p>
                  </div>
                  {canManage && <Button size="icon" variant="ghost" aria-label={`${t('common.edit')}: ${ph.name}`} onClick={() => setPhaseOpen(ph)}><Pencil className="w-4 h-4" /></Button>}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Section title={t('construction.updates.title')}>
          {updates.length === 0 ? <p className="text-sm text-muted-foreground py-4">{t('construction.updates.empty')}</p> : (
            <ul className="space-y-4">
              {updates.map(u => (
                <li key={u.id} className="flex gap-3">
                  {u.photo_path && <SignedImage bucket="receipts" path={u.photo_path} alt={u.note} className="w-16 h-16 shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-sm">{u.note}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {[u.phase?.name, u.progress_pct !== null ? formatPct(u.progress_pct, 0) : null, u.author?.full_name, timeAgo(u.created_at)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t('construction.materialsIssued.title')} description={t('construction.materialsIssued.total', { amount: formatMoney(cost.materials) })}>
          {transfers.length === 0 ? <p className="text-sm text-muted-foreground py-4">{t('construction.materialsIssued.empty')}</p> : (
            <ul className="divide-y divide-border">
              {transfers.map(tr => (
                <li key={tr.id} className="py-2.5">
                  <div className="flex justify-between text-sm"><span className="font-medium">{tr.number} · {formatDate(tr.transfer_date)}</span><span className="tabular-nums font-semibold">{formatMoney(tr.value)}</span></div>
                  <p className="text-xs text-muted-foreground">
                    {tr.stock_transfer_lines.map(l => `${l.product?.name ?? ''} × ${formatQty(l.qty, l.product?.base_unit)}`).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={t('construction.expenses.title')} contentClassName="p-0 sm:p-0">
        <DataView rows={expenses} rowKey={e => e.id} className="p-4 pt-0"
          empty={{ icon: Receipt, title: t('construction.expenses.empty') }}
          card={{ primary: e => e.description, secondary: e => `${e.category} · ${formatDate(e.expense_date)}`, aside: e => <span className="font-semibold tabular-nums">{formatMoney(e.amount)}</span> }}
          columns={[
            { key: 'date', header: t('common.date'), cell: e => formatDate(e.expense_date), hideOnCard: true },
            { key: 'cat', header: t('common.category'), cell: e => e.category, hideOnCard: true },
            { key: 'desc', header: t('common.description'), cell: e => e.description, hideOnCard: true },
            { key: 'method', header: t('common.method'), cell: e => t(`status.method_${e.method}` as MessageKey) },
            { key: 'receipt', header: t('construction.expenses.receipt'), cell: e => (e.receipt_path ? <SignedImage bucket="receipts" path={e.receipt_path} alt={e.description} className="w-10 h-10" /> : '—') },
            { key: 'amount', header: t('common.amount'), align: 'right', cell: e => formatMoney(e.amount), hideOnCard: true },
          ]} />
      </Section>

      <Section title={t('construction.workers.onProject', { count: workers.length })}>
        {workers.length === 0 ? <p className="text-sm text-muted-foreground">{t('construction.workers.empty')}</p> : (
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {workers.map(w => (
              <li key={w.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium truncate">{w.name}</p>
                <p className="text-xs text-muted-foreground">{[w.trade, `${formatMoney(w.rate)} ${t(`status.pay_${w.pay_basis}` as MessageKey).toLowerCase()}`].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <ProjectForm open={editing} onOpenChange={setEditing} project={project} />
      <PhaseForm open={phaseOpen !== null} onOpenChange={o => { if (!o) setPhaseOpen(null); }} projectId={project.id}
        phase={phaseOpen === 'new' ? null : phaseOpen} nextOrder={phases.length + 1} />
      <ProgressUpdateForm open={logging} onOpenChange={setLogging} projectId={project.id} phases={phases} />
      <ExpenseForm open={addingExpense} onOpenChange={setAddingExpense} projects={projectsForExpense} projectId={project.id} />
    </div>
  );
}
