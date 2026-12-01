import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import type { Phase } from '../types';

export function PhaseForm({ open, onOpenChange, projectId, phase, nextOrder }: {
  open: boolean; onOpenChange: (o: boolean) => void; projectId: string; phase?: Phase | null; nextOrder: number;
}) {
  const t = useT();
  const [f, setF] = useState({ name: '', budget: '', progress: '0', start: '', end: '' });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (open) {
      setF({ name: phase?.name ?? '', budget: phase ? String(Math.round(phase.budget)) : '', progress: String(phase?.progress_pct ?? 0),
        start: phase?.start_date ?? '', end: phase?.end_date ?? '' });
      setErrors({});
    }
  }, [open, phase]);

  const save = useAction(async () => {
    const row = { name: f.name.trim(), budget: Number(f.budget || 0), progress_pct: Math.min(100, Math.max(0, Number(f.progress || 0))),
      start_date: f.start || null, end_date: f.end || null };
    if (phase) must(await supabase.from('project_phases').update(row).eq('id', phase.id));
    else must(await supabase.from('project_phases').insert({ ...row, project_id: projectId, sort_order: nextOrder }));
  }, { success: t('common.saved'), invalidate: [['construction']], onSuccess: () => onOpenChange(false) });

  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (!f.name.trim()) e.name = t('validation.required');
    const p = Number(f.progress);
    if (Number.isNaN(p) || p < 0 || p > 100) e.progress = t('validation.max', { max: 100 });
    if (f.start && f.end && f.end < f.start) e.end = t('validation.dateOrder');
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={phase ? t('construction.phases.edit') : t('construction.phases.new')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button>
      </>}>
      <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={errors.name} required />
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label={t('construction.projects.budget')} value={f.budget} onChange={v => setF({ ...f, budget: v })} />
        <TextField type="number" inputMode="numeric" label={t('construction.projects.progress')} value={f.progress} onChange={v => setF({ ...f, progress: v })} error={errors.progress} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField type="date" label={t('construction.projects.start')} value={f.start} onChange={v => setF({ ...f, start: v })} />
        <TextField type="date" label={t('construction.projects.end')} value={f.end} onChange={v => setF({ ...f, end: v })} error={errors.end} />
      </div>
    </FormDialog>
  );
}
