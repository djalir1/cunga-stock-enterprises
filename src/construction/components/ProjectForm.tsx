import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction, type CustomerRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, SelectField, TextAreaField, TextField, hasErrors } from '@/shared/forms/Fields';
import { CustomerPicker, LocationSelect } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import type { MessageKey } from '@/shared/i18n/messages';
import type { Project } from '../types';
import { useConstruction } from '../hooks';

const STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];

/** New project or edit an existing one (projects.manage) */
export function ProjectForm({ open, onOpenChange, project, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; project?: Project | null; onSaved?: (id: string) => void;
}) {
  const t = useT();
  const { divisionId } = useConstruction();
  const [f, setF] = useState({ name: '', site: '', start: '', end: '', budget: '', description: '', status: 'active', progress: '0' });
  const [client, setClient] = useState<CustomerRow | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  useEffect(() => {
    if (!open) return;
    setF({
      name: project?.name ?? '', site: project?.site_location_id ?? '', start: project?.start_date ?? '', end: project?.end_date ?? '',
      budget: project ? String(Math.round(project.budget)) : '', description: project?.description ?? '', status: project?.status ?? 'active',
      progress: String(project?.progress_pct ?? 0),
    });
    setClient(project?.client_id ? ({ id: project.client_id, name: project.client?.name ?? '' } as CustomerRow) : null);
    setErrors({});
  }, [open, project]);

  const save = useAction(async () => {
    const row = {
      division_id: divisionId, name: f.name.trim(), client_id: client?.id ?? null, site_location_id: f.site || null,
      start_date: f.start || null, end_date: f.end || null, budget: Number(f.budget || 0), description: f.description.trim() || null,
      status: f.status, progress_pct: Math.min(100, Math.max(0, Number(f.progress || 0))),
    };
    if (project) {
      must(await supabase.from('projects').update(row).eq('id', project.id));
      return project.id;
    }
    const created = must(await supabase.from('projects').insert(row).select('id').single()) as { id: string };
    return created.id;
  }, { success: t('common.saved'), invalidate: [['construction']], onSuccess: id => { onOpenChange(false); onSaved?.(id); } });

  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (f.name.trim().length < 2) e.name = t('validation.nameMin');
    if (!f.budget || Number(f.budget) <= 0) e.budget = t('validation.positive');
    if (f.start && f.end && f.end < f.start) e.end = t('validation.dateOrder');
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={project ? t('construction.projects.edit') : t('construction.projects.new')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.save')}</Button>
      </>}>
      <TextField label={t('construction.projects.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={errors.name} required />
      <CustomerPicker label={t('construction.projects.client')} value={client} onChange={setClient} allowWalkIn />
      <LocationSelect label={t('construction.projects.site')} divisionId={divisionId} types={['site']} value={f.site} onChange={v => setF({ ...f, site: v })} />
      <div className="grid grid-cols-2 gap-3">
        <TextField type="date" label={t('construction.projects.start')} value={f.start} onChange={v => setF({ ...f, start: v })} />
        <TextField type="date" label={t('construction.projects.end')} value={f.end} onChange={v => setF({ ...f, end: v })} error={errors.end} />
      </div>
      <MoneyField label={t('construction.projects.budget')} value={f.budget} onChange={v => setF({ ...f, budget: v })} error={errors.budget} required />
      {project && (
        <div className="grid grid-cols-2 gap-3">
          <SelectField label={t('common.status')} value={f.status} onChange={v => setF({ ...f, status: v })}
            options={STATUSES.map(s => ({ value: s, label: t(`status.${s}` as MessageKey) }))} />
          <TextField type="number" inputMode="numeric" label={t('construction.projects.progress')} value={f.progress} onChange={v => setF({ ...f, progress: v })} />
        </div>
      )}
      <TextAreaField label={t('common.description')} value={f.description} onChange={v => setF({ ...f, description: v })} />
    </FormDialog>
  );
}
