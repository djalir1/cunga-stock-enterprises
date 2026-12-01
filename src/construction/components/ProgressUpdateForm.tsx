import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { uploadFile } from '@/shared/lib/image';
import { FormDialog } from '@/shared/forms/FormDialog';
import { FormField, SelectField, TextAreaField, TextField, hasErrors } from '@/shared/forms/Fields';
import { PhotoInput } from '@/shared/forms/PhotoInput';
import { Button } from '@/shared/ui/button';
import type { Phase } from '../types';

/** From the site: what was done today, optionally with % done of a phase and a photo */
export function ProgressUpdateForm({ open, onOpenChange, projectId, phases }: {
  open: boolean; onOpenChange: (o: boolean) => void; projectId: string; phases: Phase[];
}) {
  const t = useT();
  const [f, setF] = useState({ phase: '', progress: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  useEffect(() => { if (open) { setF({ phase: '', progress: '', note: '' }); setFile(null); setErrors({}); } }, [open]);

  const save = useAction(async () => {
    const photo = file ? await uploadFile(file, 'receipts') : null;
    must(await supabase.from('project_updates').insert({
      project_id: projectId, phase_id: f.phase || null, progress_pct: f.progress === '' ? null : Number(f.progress),
      note: f.note.trim(), photo_path: photo,
    }));
  }, { success: t('construction.updates.saved'), invalidate: [['construction']], onSuccess: () => onOpenChange(false) });

  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (!f.note.trim()) e.note = t('validation.required');
    if (f.progress !== '') {
      const p = Number(f.progress);
      if (Number.isNaN(p) || p < 0 || p > 100) e.progress = t('validation.max', { max: 100 });
    }
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('construction.updates.new')} description={t('construction.updates.newText')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.save')}</Button>
      </>}>
      <SelectField label={t('construction.phases.phase')} value={f.phase} onChange={v => setF({ ...f, phase: v })}
        options={phases.map(p => ({ value: p.id, label: `${p.name} (${Math.round(p.progress_pct)}%)` }))} placeholder={t('construction.updates.wholeProject')} />
      <TextField type="number" inputMode="numeric" label={t('construction.updates.percent')} hint={t('construction.updates.percentHint')}
        value={f.progress} onChange={v => setF({ ...f, progress: v })} error={errors.progress} />
      <TextAreaField label={t('construction.updates.note')} value={f.note} onChange={v => setF({ ...f, note: v })} error={errors.note} required />
      <FormField label={t('common.photo')}>{() => <PhotoInput file={file} onFile={setFile} onRemove={() => setFile(null)} />}</FormField>
    </FormDialog>
  );
}
