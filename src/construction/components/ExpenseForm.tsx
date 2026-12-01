import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { uploadFile } from '@/shared/lib/image';
import { today } from '@/shared/lib/format';
import { FormDialog } from '@/shared/forms/FormDialog';
import { FormField, MoneyField, SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { MethodSelect } from '@/shared/forms/Pickers';
import { PhotoInput } from '@/shared/forms/PhotoInput';
import { Button } from '@/shared/ui/button';
import type { ProjectCost } from '../types';
import { useConstruction } from '../hooks';

/** A site expense with its receipt photo (transport, fuel, food…) charged to a project */
export function ExpenseForm({ open, onOpenChange, projects, projectId }: {
  open: boolean; onOpenChange: (o: boolean) => void; projects: ProjectCost[]; projectId?: string;
}) {
  const t = useT();
  const { settings } = useAuth();
  const { divisionId } = useConstruction();
  const [f, setF] = useState({ project: '', category: '', description: '', amount: '', method: 'cash', paidTo: '', date: today() });
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  useEffect(() => {
    if (open) { setF({ project: projectId ?? '', category: '', description: '', amount: '', method: 'cash', paidTo: '', date: today() }); setFile(null); setErrors({}); }
  }, [open, projectId]);

  const save = useAction(async () => {
    const receipt = file ? await uploadFile(file, 'receipts') : null;
    const project = projects.find(p => p.project_id === f.project);
    must(await supabase.from('expenses').insert({
      division_id: divisionId, project_id: f.project, location_id: project?.site_location_id ?? null, category: f.category,
      description: f.description.trim(), amount: Number(f.amount), method: f.method, paid_to: f.paidTo.trim() || null,
      expense_date: f.date, receipt_path: receipt,
    }));
  }, { success: t('construction.expenses.saved'), invalidate: [['construction'], ['expenses']], onSuccess: () => onOpenChange(false) });

  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (!f.project) e.project = t('validation.pickOne');
    if (!f.category) e.category = t('validation.pickOne');
    if (!f.description.trim()) e.description = t('validation.required');
    if (!Number(f.amount)) e.amount = t('validation.positive');
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('construction.expenses.new')} description={t('construction.expenses.newText')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.save')}</Button>
      </>}>
      <SelectField label={t('construction.project')} value={f.project} onChange={v => setF({ ...f, project: v })} error={errors.project} required
        options={projects.filter(p => p.health !== 'closed').map(p => ({ value: p.project_id, label: p.name }))} placeholder={t('common.choose')} />
      <SelectField label={t('common.category')} value={f.category} onChange={v => setF({ ...f, category: v })} error={errors.category} required
        options={(settings?.expense_categories ?? []).map(c => ({ value: c, label: c }))} placeholder={t('common.choose')} />
      <TextField label={t('common.description')} value={f.description} onChange={v => setF({ ...f, description: v })} error={errors.description} required />
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label={t('common.amount')} value={f.amount} onChange={v => setF({ ...f, amount: v })} error={errors.amount} required />
        <MethodSelect label={t('common.method')} value={f.method} onChange={v => setF({ ...f, method: v })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('construction.expenses.paidTo')} value={f.paidTo} onChange={v => setF({ ...f, paidTo: v })} />
        <TextField type="date" label={t('common.date')} value={f.date} onChange={v => setF({ ...f, date: v })} />
      </div>
      <FormField label={t('construction.expenses.receipt')}>
        {() => <PhotoInput file={file} onFile={setFile} onRemove={() => setFile(null)} />}
      </FormField>
    </FormDialog>
  );
}
