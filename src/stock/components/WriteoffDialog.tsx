import { useEffect, useState } from 'react';
import { useT } from '@/shared/i18n/I18nProvider';
import { rpc, useAction, useStockAt, type ProductRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { NumberField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { LocationSelect, ProductPicker } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { formatQty } from '@/shared/lib/format';

/** Damaged, expired or lost stock. Needs the owner's approval unless the owner does it. */
export function WriteoffDialog({ open, onOpenChange, divisionId }: { open: boolean; onOpenChange: (o: boolean) => void; divisionId: string | undefined }) {
  const t = useT();
  const [loc, setLoc] = useState('');
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [qty, setQty] = useState('');
  const [grade, setGrade] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: stock } = useStockAt(divisionId, loc || null);
  useEffect(() => { if (open) { setLoc(''); setProduct(null); setQty(''); setGrade(''); setReason(''); setErrors({}); } }, [open]);

  const save = useAction((p: Record<string, unknown>) => rpc<{ status: string }>('request_writeoff', { p }), {
    success: r => (r.status === 'approved' ? t('stock.writeoff.done') : t('common.sentForApproval')),
    invalidate: [['stock-levels'], ['stock'], ['approvals']],
    onSuccess: () => onOpenChange(false),
  });
  const avail = product ? stock?.byProduct.get(product.id) ?? 0 : undefined;

  const submit = () => {
    const e: Record<string, string> = {};
    if (!loc) e.loc = t('validation.required');
    if (!product) e.product = t('validation.required');
    if (!(Number(qty) > 0)) e.qty = t('validation.positive');
    else if (avail !== undefined && Number(qty) > avail) e.qty = t('stock.lines.notEnough');
    if (!reason.trim()) e.reason = t('stock.writeoff.reasonRequired');
    setErrors(e);
    if (Object.keys(e).length) return;
    save.mutate({ location_id: loc, product_id: product!.id, qty: Number(qty), grade: grade || null, reason: reason.trim() });
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('stock.writeoff.title')} description={t('stock.writeoff.subtitle')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button variant="destructive" onClick={submit} disabled={save.isPending}>{t('stock.writeoff.submit')}</Button>
      </>}>
      <LocationSelect divisionId={divisionId} value={loc} onChange={setLoc} label={t('common.location')} error={errors.loc} />
      <ProductPicker divisionId={divisionId} value={product} onChange={setProduct} label={t('common.product')} error={errors.product} stock={stock?.byProduct} />
      <NumberField label={t('common.quantity')} value={qty} onChange={setQty} error={errors.qty} suffix={product?.base_unit}
        hint={avail !== undefined ? t('stock.lines.available', { qty: formatQty(avail, product?.base_unit) }) : undefined} />
      {product?.track_grades && <TextField label={t('common.grade')} value={grade} onChange={setGrade} />}
      <TextAreaField label={t('stock.writeoff.reason')} value={reason} onChange={setReason} error={errors.reason} required />
    </FormDialog>
  );
}
