import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction, type CustomerRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, NumberField, SelectField, TextAreaField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import type { MessageKey } from '@/shared/i18n/messages';

export const CUSTOMER_KINDS = ['individual', 'contractor', 'shop', 'supermarket', 'hotel', 'distributor', 'institution', 'exporter', 'other'];
const PHONE = /^\+?[0-9 ]{9,16}$/;

export function CustomerForm({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer: CustomerRow | null }) {
  const t = useT();
  const { settings } = useAuth();
  const blank = { name: '', kind: 'individual', phone: '', email: '', tin: '', address: '', price_level: 'retail', credit_limit: '', payment_terms_days: String(settings?.default_payment_terms_days ?? 30), notes: '' };
  const [f, setF] = useState(blank);
  const [e, setE] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (!open) return;
    setE({});
    setF(customer ? { name: customer.name, kind: customer.kind, phone: customer.phone ?? '', email: customer.email ?? '', tin: customer.tin ?? '', address: customer.address ?? '',
      price_level: customer.price_level, credit_limit: String(customer.credit_limit ?? 0), payment_terms_days: String(customer.payment_terms_days), notes: customer.notes ?? '' } : blank);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer]);
  const save = useAction(async () => {
    const row = { name: f.name.trim(), kind: f.kind, phone: f.phone.trim() || null, email: f.email.trim() || null, tin: f.tin.trim() || null, address: f.address.trim() || null,
      price_level: f.price_level, credit_limit: Number(f.credit_limit || 0), payment_terms_days: Number(f.payment_terms_days || 0), notes: f.notes.trim() || null };
    must(customer ? await supabase.from('customers').update(row).eq('id', customer.id) : await supabase.from('customers').insert(row));
  }, { success: t('common.saved'), invalidate: [['customers']], onSuccess: () => onOpenChange(false) });
  const submit = () => {
    const err = {
      name: f.name.trim().length < 2 ? t('validation.nameMin') : undefined,
      phone: f.phone.trim() && !PHONE.test(f.phone.trim()) ? t('validation.phone') : undefined,
      email: f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()) ? t('validation.email') : undefined,
    };
    setE(err); if (!hasErrors(err)) save.mutate(undefined);
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={customer ? t('customers.edit') : t('customers.new')}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button><Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button></>}>
      <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={e.name} required />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('common.type')} value={f.kind} onChange={v => setF({ ...f, kind: v })} options={CUSTOMER_KINDS.map(k => ({ value: k, label: t(`status.customer_${k}` as MessageKey) }))} />
        <SelectField label={t('customers.priceLevel')} value={f.price_level} onChange={v => setF({ ...f, price_level: v })} options={(settings?.price_levels ?? []).map(l => ({ value: l.code, label: l.name }))} />
        <TextField label={t('common.phone')} type="tel" value={f.phone} onChange={v => setF({ ...f, phone: v })} error={e.phone} placeholder="+250 788 123 456" />
        <TextField label={t('common.email')} type="email" value={f.email} onChange={v => setF({ ...f, email: v })} error={e.email} />
        <TextField label={t('customers.tin')} value={f.tin} onChange={v => setF({ ...f, tin: v })} />
        <TextField label={t('common.address')} value={f.address} onChange={v => setF({ ...f, address: v })} />
        <MoneyField label={t('customers.creditLimit')} value={f.credit_limit} onChange={v => setF({ ...f, credit_limit: v })} hint={t('customers.creditLimitHint')} />
        <NumberField label={t('customers.terms')} value={f.payment_terms_days} onChange={v => setF({ ...f, payment_terms_days: v })} suffix={t('customers.days')} />
      </div>
      <TextAreaField label={t('common.notes')} value={f.notes} onChange={v => setF({ ...f, notes: v })} rows={2} />
    </FormDialog>
  );
}
