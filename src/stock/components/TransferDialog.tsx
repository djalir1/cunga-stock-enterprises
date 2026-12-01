import { useEffect, useState } from 'react';
import { useT } from '@/shared/i18n/I18nProvider';
import { rpc, useAction, useLocations, useStockAt } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { SelectField, TextAreaField } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { formatMoney } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import { LinesEditor, newLine, validLines, type Line } from './LinesEditor';

/** Move stock between locations of one division, or issue it to a construction site (cost goes to the project) */
export function TransferDialog({ open, onOpenChange, divisionId, defaultFrom }: {
  open: boolean; onOpenChange: (o: boolean) => void; divisionId: string | undefined; defaultFrom?: string;
}) {
  const t = useT();
  const { data: all = [] } = useLocations(null);
  const own = all.filter(l => l.division_id === divisionId && l.type !== 'site');
  const [from, setFrom] = useState(defaultFrom ?? '');
  const [to, setTo] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [errors, setErrors] = useState<{ from?: string; to?: string; lines?: string }>({});
  const { data: stock } = useStockAt(divisionId, from || null);

  useEffect(() => { if (open) { setFrom(defaultFrom ?? ''); setTo(''); setNotes(''); setLines([newLine()]); setErrors({}); } }, [open, defaultFrom]);

  const save = useAction((p: Record<string, unknown>) => rpc<{ number: string; value: number }>('create_transfer', { p }), {
    success: r => t('stock.transfer.done', { number: r.number, value: formatMoney(r.value) }),
    invalidate: [['stock-levels'], ['stock'], ['transfers'], ['products']],
    onSuccess: () => onOpenChange(false),
  });

  const toOptions = all.filter(l => l.id !== from && (l.division_id === divisionId || l.type === 'site'))
    .map(l => ({ value: l.id, label: `${l.name} · ${t(`status.location_${l.type}` as MessageKey)}` }));
  const toSite = all.find(l => l.id === to)?.type === 'site';

  const submit = () => {
    const ok = validLines(lines);
    const e: typeof errors = {};
    if (!from) e.from = t('validation.required');
    if (!to) e.to = t('validation.required');
    if (!ok.length) e.lines = t('stock.lines.atLeastOne');
    if (ok.some(l => stock && Number(l.qty) > (stock.byProduct.get(l.product!.id) ?? 0))) e.lines = t('stock.lines.notEnough');
    setErrors(e);
    if (Object.keys(e).length) return;
    save.mutate({ from_location_id: from, to_location_id: to, notes: notes || null,
      lines: ok.map(l => ({ product_id: l.product!.id, qty: Number(l.qty), grade: l.grade || null })) });
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('stock.transfer.title')} description={t('stock.transfer.subtitle')} className="sm:max-w-2xl"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('stock.transfer.submit')}</Button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <SelectField label={t('stock.transfer.from')} value={from} onChange={setFrom} required error={errors.from}
          options={own.map(l => ({ value: l.id, label: l.name }))} placeholder={t('common.choose')} />
        <SelectField label={t('stock.transfer.to')} value={to} onChange={setTo} required error={errors.to} options={toOptions} placeholder={t('common.choose')}
          hint={toSite ? t('stock.transfer.siteHint') : undefined} />
      </div>
      <LinesEditor divisionId={divisionId} lines={lines} onChange={setLines} available={from ? stock?.byProduct : undefined} error={errors.lines} />
      <TextAreaField label={t('common.notes')} value={notes} onChange={setNotes} rows={2} />
    </FormDialog>
  );
}
