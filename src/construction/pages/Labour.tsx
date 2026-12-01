import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Receipt, Users, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { errorText } from '@/shared/lib/errors';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { EmptyState } from '@/shared/components/EmptyState';
import { Pill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import type { MessageKey } from '@/shared/i18n/messages';
import { ExpenseForm } from '../components/ExpenseForm';
import { SignedImage } from '../components/SignedImage';
import { useConstruction, useProjectCosts } from '../hooks';
import type { Attendance, Expense, Worker } from '../types';

type Status = Attendance['status'];
const UNITS: Record<Status, number> = { present: 1, half_day: 0.5, absent: 0 };

function WorkerForm({ open, onOpenChange, worker, projects }: { open: boolean; onOpenChange: (o: boolean) => void; worker: Worker | null; projects: { value: string; label: string }[] }) {
  const t = useT();
  const { divisionId } = useConstruction();
  const [f, setF] = useState({ name: '', phone: '', trade: '', kind: 'worker', pay_basis: 'daily', rate: '', project_id: '' });
  const [e, setE] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (open) setF({ name: worker?.name ?? '', phone: worker?.phone ?? '', trade: worker?.trade ?? '', kind: worker?.kind ?? 'worker',
      pay_basis: worker?.pay_basis ?? 'daily', rate: worker ? String(worker.rate) : '', project_id: worker?.project_id ?? projects[0]?.value ?? '' });
    setE({});
  }, [open, worker, projects]);
  const save = useAction(async () => {
    const row = { name: f.name.trim(), phone: f.phone || null, trade: f.trade || null, kind: f.kind, pay_basis: f.pay_basis, rate: Number(f.rate || 0), project_id: f.project_id || null };
    must(worker ? await supabase.from('workers').update(row).eq('id', worker.id) : await supabase.from('workers').insert({ ...row, division_id: divisionId }));
  }, { success: t('common.saved'), invalidate: [['labour']], onSuccess: () => onOpenChange(false) });
  const submit = () => {
    const err = { name: f.name.trim().length < 2 ? t('validation.nameMin') : undefined, rate: Number(f.rate) <= 0 ? t('validation.positive') : undefined };
    setE(err); if (!hasErrors(err)) save.mutate(undefined);
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={worker ? t('construction.labour.editWorker') : t('construction.labour.newWorker')}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button><Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button></>}>
      <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={e.name} required />
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('common.phone')} type="tel" value={f.phone} onChange={v => setF({ ...f, phone: v })} placeholder="+250 7…" />
        <TextField label={t('construction.labour.trade')} value={f.trade} onChange={v => setF({ ...f, trade: v })} placeholder={t('construction.labour.tradeHint')} />
        <SelectField label={t('common.type')} value={f.kind} onChange={v => setF({ ...f, kind: v })}
          options={['worker', 'subcontractor'].map(k => ({ value: k, label: t(`status.worker_${k}` as MessageKey) }))} />
        <SelectField label={t('construction.labour.payBasis')} value={f.pay_basis} onChange={v => setF({ ...f, pay_basis: v })}
          options={['daily', 'weekly', 'task'].map(k => ({ value: k, label: t(`status.pay_${k}` as MessageKey) }))} />
      </div>
      <MoneyField label={t('construction.labour.rate')} value={f.rate} onChange={v => setF({ ...f, rate: v })} error={e.rate} required />
      <SelectField label={t('construction.project')} value={f.project_id} onChange={v => setF({ ...f, project_id: v })} options={projects} />
    </FormDialog>
  );
}

/** Workers and subcontractors, daily attendance (big tap targets for supervisors), paying them, and site expenses */
export default function Labour() {
  const t = useT();
  const { can } = useAuth();
  const qc = useQueryClient();
  const { divisionId } = useConstruction();
  const projectsQ = useProjectCosts();
  const projects = useMemo(() => (projectsQ.data ?? []).filter(p => p.health !== 'closed'), [projectsQ.data]);
  const projectOpts = projects.map(p => ({ value: p.project_id, label: p.name }));
  const [project, setProject] = useState('');
  useEffect(() => { if (!project && projects.length) setProject(projects[0].project_id); }, [projects, project]);
  const [day, setDay] = useState(today());
  const [editing, setEditing] = useState<Worker | null | undefined>(undefined);
  const [expOpen, setExpOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payMethod, setPayMethod] = useState('cash');
  const [payRef, setPayRef] = useState('');

  const workers = useQuery({
    queryKey: ['labour', 'workers'],
    queryFn: async () => must(await supabase.from('workers').select('*').order('name')) as Worker[],
  });
  const attendance = useQuery({
    queryKey: ['labour', 'attendance', project, day],
    enabled: !!project,
    queryFn: async () => must(await supabase.from('attendance').select('*').eq('project_id', project).eq('work_date', day)) as Attendance[],
  });
  const unpaid = useQuery({
    queryKey: ['labour', 'unpaid', project],
    enabled: !!project,
    queryFn: async () => must(await supabase.from('attendance').select('worker_id, amount').eq('project_id', project).eq('paid', false).gt('amount', 0)) as { worker_id: string; amount: number }[],
  });
  const expenses = useQuery({
    queryKey: ['labour', 'expenses', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('expenses').select('*, project:projects(name)').eq('division_id', divisionId!).not('project_id', 'is', null)
      .order('expense_date', { ascending: false }).limit(200)) as Expense[],
  });

  const onProject = (workers.data ?? []).filter(w => w.project_id === project && w.is_active);
  const mark = async (w: Worker, status: Status) => {
    const existing = attendance.data?.find(a => a.worker_id === w.id);
    const units = w.pay_basis === 'task' ? (status === 'absent' ? 0 : 1) : UNITS[status];
    const row = { status, units, rate: w.rate };
    const res = existing
      ? await supabase.from('attendance').update(row).eq('id', existing.id)
      : await supabase.from('attendance').insert({ ...row, division_id: divisionId, worker_id: w.id, project_id: project, work_date: day });
    if (res.error) { toast.error(errorText(res.error, t)); return; }
    qc.invalidateQueries({ queryKey: ['labour'] });
  };
  const owed = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of unpaid.data ?? []) m.set(r.worker_id, (m.get(r.worker_id) ?? 0) + Number(r.amount));
    return m;
  }, [unpaid.data]);
  const owedTotal = [...owed.values()].reduce((s, v) => s + v, 0);
  const pay = useAction(() => rpc<{ workers: number; total: number }>('pay_workers', { p: { project_id: project, method: payMethod, reference: payRef || null } }),
    { success: r => t('construction.labour.paid', { count: r.workers, amount: formatMoney(r.total) }), invalidate: [['labour']], onSuccess: () => setPaying(false) });
  const workerName = (id: string) => workers.data?.find(w => w.id === id)?.name ?? '—';

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.labour')} description={t('construction.labour.subtitle')} />
      <SelectField label={t('construction.project')} className="max-w-sm" value={project} onChange={setProject} options={projectOpts} />
      <Tabs defaultValue="attendance">
        <TabsList className="grid grid-cols-4 w-full sm:w-auto sm:inline-grid">
          <TabsTrigger value="attendance">{t('construction.labour.tabs.attendance')}</TabsTrigger>
          <TabsTrigger value="workers">{t('construction.labour.tabs.workers')}</TabsTrigger>
          <TabsTrigger value="pay">{t('construction.labour.tabs.pay')}</TabsTrigger>
          <TabsTrigger value="expenses">{t('construction.labour.tabs.expenses')}</TabsTrigger>
        </TabsList>

        <TabsContent value="attendance" className="mt-3 space-y-3">
          <TextField label={t('common.date')} type="date" className="max-w-xs" value={day} onChange={setDay} />
          {onProject.length === 0 ? <Card><CardContent><EmptyState icon={Users} title={t('construction.workers.empty')} /></CardContent></Card> : (
            <ul className="space-y-2">
              {onProject.map(w => {
                const a = attendance.data?.find(x => x.worker_id === w.id);
                return (
                  <li key={w.id}>
                    <Card><CardContent className="p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{w.name}</p>
                        <p className="text-xs text-muted-foreground">{w.trade ?? t(`status.worker_${w.kind}` as MessageKey)} · {formatMoney(w.rate)} {t(`status.pay_${w.pay_basis}` as MessageKey).toLowerCase()}</p>
                      </div>
                      <div role="radiogroup" aria-label={w.name} className="grid grid-cols-3 gap-1.5">
                        {(['present', 'half_day', 'absent'] as Status[]).map(s => (
                          <button key={s} type="button" role="radio" aria-checked={a?.status === s} disabled={!can('labour.manage') || a?.paid}
                            onClick={() => mark(w, s)}
                            className={cn('h-11 px-3 rounded-lg border text-sm font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                              a?.status === s ? (s === 'absent' ? 'bg-destructive text-destructive-foreground border-destructive' : 'bg-success text-success-foreground border-success')
                                : 'border-border hover:bg-muted')}>
                            {t(`status.${s}` as MessageKey)}
                          </button>
                        ))}
                      </div>
                    </CardContent></Card>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="workers" className="mt-3 space-y-3">
          {can('labour.manage') && <div className="flex justify-end"><Button onClick={() => setEditing(null)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('construction.labour.newWorker')}</Button></div>}
          <DataView rows={workers.data} loading={workers.isLoading} error={workers.error} onRetry={() => workers.refetch()} rowKey={w => w.id}
            onRowClick={can('labour.manage') ? w => setEditing(w) : undefined}
            empty={{ icon: Users, title: t('construction.workers.empty') }}
            card={{ primary: w => w.name, secondary: w => w.trade ?? '', aside: w => <span className="tabular-nums">{formatMoney(w.rate)}</span> }}
            columns={[
              { key: 'n', header: t('common.name'), hideOnCard: true, cell: w => <span className="font-medium">{w.name}</span> },
              { key: 'k', header: t('common.type'), cell: w => t(`status.worker_${w.kind}` as MessageKey) },
              { key: 'p', header: t('construction.labour.payBasis'), cell: w => t(`status.pay_${w.pay_basis}` as MessageKey) },
              { key: 'r', header: t('construction.labour.rate'), align: 'right', hideOnCard: true, cell: w => formatMoney(w.rate) },
              { key: 'j', header: t('construction.project'), cell: w => projects.find(p => p.project_id === w.project_id)?.name ?? '—' },
              { key: 'a', header: t('common.status'), cell: w => <Pill tone={w.is_active ? 'good' : 'neutral'}>{w.is_active ? t('common.active') : t('common.inactive')}</Pill> },
            ]} />
        </TabsContent>

        <TabsContent value="pay" className="mt-3 space-y-3">
          <Card><CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm text-muted-foreground">{t('construction.labour.owed')}</p><p className="text-2xl font-bold tabular-nums">{formatMoney(owedTotal)}</p></div>
            {can('payments.record') && owedTotal > 0 && <Button onClick={() => setPaying(true)}><Wallet className="w-4 h-4 mr-2" aria-hidden />{t('construction.labour.payAll')}</Button>}
          </CardContent></Card>
          <DataView rows={[...owed.entries()].map(([id, amount]) => ({ id, amount }))} rowKey={r => r.id}
            empty={{ icon: Wallet, title: t('construction.labour.nothingOwed') }}
            card={{ primary: r => workerName(r.id), aside: r => <span className="font-semibold tabular-nums">{formatMoney(r.amount)}</span> }}
            columns={[
              { key: 'w', header: t('common.name'), hideOnCard: true, cell: r => workerName(r.id) },
              { key: 'a', header: t('construction.labour.owed'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.amount) },
            ]} />
        </TabsContent>

        <TabsContent value="expenses" className="mt-3 space-y-3">
          {can('expenses.record') && <div className="flex justify-end"><Button onClick={() => setExpOpen(true)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('construction.expenses.new')}</Button></div>}
          <DataView rows={expenses.data} loading={expenses.isLoading} error={expenses.error} onRetry={() => expenses.refetch()} rowKey={e => e.id}
            empty={{ icon: Receipt, title: t('construction.expenses.empty') }}
            card={{ primary: e => e.description, secondary: e => `${e.project?.name ?? ''} · ${formatDate(e.expense_date)}`, aside: e => <span className="font-semibold tabular-nums">{formatMoney(e.amount)}</span> }}
            columns={[
              { key: 'd', header: t('common.date'), hideOnCard: true, cell: e => formatDate(e.expense_date) },
              { key: 'p', header: t('construction.project'), hideOnCard: true, cell: e => e.project?.name ?? '—' },
              { key: 'c', header: t('common.category'), cell: e => e.category },
              { key: 's', header: t('common.description'), hideOnCard: true, cell: e => e.description },
              { key: 'm', header: t('common.method'), cell: e => t(`status.method_${e.method}` as MessageKey) },
              { key: 'a', header: t('common.amount'), align: 'right', hideOnCard: true, cell: e => formatMoney(e.amount) },
              { key: 'r', header: t('construction.expenses.receipt'), cell: e => (e.receipt_path ? <SignedImage bucket="receipts" path={e.receipt_path} alt={e.description} className="h-10 w-10 rounded object-cover" /> : '—') },
            ]} />
        </TabsContent>
      </Tabs>

      <WorkerForm open={editing !== undefined} onOpenChange={o => { if (!o) setEditing(undefined); }} worker={editing ?? null} projects={projectOpts} />
      <ExpenseForm open={expOpen} onOpenChange={setExpOpen} projects={projects} projectId={project} />
      <FormDialog open={paying} onOpenChange={setPaying} title={t('construction.labour.payAll')} description={t('construction.labour.payText', { amount: formatMoney(owedTotal) })}
        footer={<><Button variant="outline" onClick={() => setPaying(false)}>{t('common.cancel')}</Button><Button onClick={() => pay.mutate(undefined)} disabled={pay.isPending}>{t('construction.labour.pay')}</Button></>}>
        <MethodSelect label={t('common.method')} value={payMethod} onChange={setPayMethod} />
        <TextField label={t('common.reference')} value={payRef} onChange={setPayRef} placeholder={t('common.optional')} />
      </FormDialog>
    </div>
  );
}
