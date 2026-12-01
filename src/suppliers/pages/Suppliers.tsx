import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction, type SupplierRow } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { SelectField, TextAreaField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { formatMoney, formatPhone } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';

const KINDS = ['local', 'farmer', 'cooperative', 'trader', 'importer', 'manufacturer', 'foreign', 'service', 'other'];

/** One supplier list for the group, with what we owe each one */
export default function Suppliers() {
  const t = useT();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [edit, setEdit] = useState<SupplierRow | null | undefined>(undefined);
  const list = useQuery({ queryKey: ['suppliers', 'list'], queryFn: async () => must(await supabase.from('suppliers').select('*').order('name')) as SupplierRow[] });
  const owed = useQuery({
    queryKey: ['suppliers', 'owed'],
    enabled: can('finance.view') || can('purchases.manage'),
    queryFn: async () => must(await supabase.from('supplier_balances').select('supplier_id, balance, overdue')) as { supplier_id: string; balance: number; overdue: number }[],
  });
  const owe = useMemo(() => {
    const m = new Map<string, { balance: number; overdue: number }>();
    for (const r of owed.data ?? []) { const c = m.get(r.supplier_id) ?? { balance: 0, overdue: 0 }; m.set(r.supplier_id, { balance: c.balance + Number(r.balance), overdue: c.overdue + Number(r.overdue) }); }
    return m;
  }, [owed.data]);
  useEffect(() => { const id = params.get('id'); if (id && list.data) setEdit(list.data.find(s => s.id === id)); }, [params, list.data]);

  const [f, setF] = useState({ name: '', kind: 'local', country: 'Rwanda', currency: 'RWF', phone: '', email: '', tin: '', address: '', notes: '' });
  const [e, setE] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (edit === undefined) return;
    setE({});
    setF({ name: edit?.name ?? '', kind: edit?.kind ?? 'local', country: edit?.country ?? 'Rwanda', currency: edit?.currency ?? 'RWF', phone: edit?.phone ?? '',
      email: edit?.email ?? '', tin: edit?.tin ?? '', address: edit?.address ?? '', notes: edit?.notes ?? '' });
  }, [edit]);
  const close = () => { setEdit(undefined); if (params.get('id')) setParams({}, { replace: true }); };
  const save = useAction(async () => {
    const row = { ...f, name: f.name.trim(), phone: f.phone || null, email: f.email || null, tin: f.tin || null, address: f.address || null, notes: f.notes || null };
    must(edit ? await supabase.from('suppliers').update(row).eq('id', edit.id) : await supabase.from('suppliers').insert(row));
  }, { success: t('common.saved'), invalidate: [['suppliers']], onSuccess: close });
  const canEdit = can('suppliers.manage');

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.suppliers')} description={t('suppliers.subtitle')}
        actions={canEdit && <Button onClick={() => setEdit(null)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('suppliers.new')}</Button>} />
      <DataView rows={list.data} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={s => s.id} onRowClick={canEdit ? s => setEdit(s) : undefined}
        empty={{ icon: Truck, title: t('suppliers.empty'), text: t('suppliers.emptyText') }}
        card={{ primary: s => s.name, secondary: s => `${t(`status.supplier_${s.kind}` as MessageKey)} · ${s.country}`, aside: s => (owe.get(s.id)?.balance ? <span className="font-semibold">{formatMoney(owe.get(s.id)!.balance)}</span> : null) }}
        columns={[
          { key: 'n', header: t('common.name'), hideOnCard: true, cell: s => <span className="font-medium">{s.name}</span> },
          { key: 'k', header: t('common.type'), hideOnCard: true, cell: s => t(`status.supplier_${s.kind}` as MessageKey) },
          { key: 'c', header: t('suppliers.country'), hideOnCard: true, cell: s => `${s.country} · ${s.currency}` },
          { key: 'p', header: t('common.phone'), cell: s => formatPhone(s.phone) },
          { key: 'o', header: t('suppliers.weOwe'), align: 'right', hideOnCard: true, cell: s => formatMoney(owe.get(s.id)?.balance ?? 0) },
          { key: 'd', header: t('common.overdue'), cell: s => ((owe.get(s.id)?.overdue ?? 0) > 0 ? <Pill tone="problem">{formatMoney(owe.get(s.id)!.overdue)}</Pill> : '—') },
        ]} />
      <FormDialog open={edit !== undefined} onOpenChange={o => { if (!o) close(); }} title={edit ? t('suppliers.edit') : t('suppliers.new')}
        footer={canEdit ? <><Button variant="outline" onClick={close}>{t('common.cancel')}</Button>
          <Button disabled={save.isPending} onClick={() => { const er = { name: f.name.trim().length < 2 ? t('validation.nameMin') : undefined }; setE(er); if (!hasErrors(er)) save.mutate(undefined); }}>{t('common.save')}</Button></>
          : <Button variant="outline" onClick={close}>{t('common.close')}</Button>}>
        <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={e.name} required />
        <div className="grid grid-cols-2 gap-3">
          <SelectField label={t('common.type')} value={f.kind} onChange={v => setF({ ...f, kind: v })} options={KINDS.map(k => ({ value: k, label: t(`status.supplier_${k}` as MessageKey) }))} />
          <TextField label={t('suppliers.country')} value={f.country} onChange={v => setF({ ...f, country: v })} />
          <SelectField label={t('suppliers.currency')} value={f.currency} onChange={v => setF({ ...f, currency: v })} options={['RWF', 'USD', 'EUR', 'KES', 'TZS', 'UGX'].map(c => ({ value: c, label: c }))} />
          <TextField label={t('common.phone')} type="tel" value={f.phone} onChange={v => setF({ ...f, phone: v })} />
          <TextField label={t('common.email')} type="email" value={f.email} onChange={v => setF({ ...f, email: v })} />
          <TextField label={t('customers.tin')} value={f.tin} onChange={v => setF({ ...f, tin: v })} />
        </div>
        <TextField label={t('common.address')} value={f.address} onChange={v => setF({ ...f, address: v })} />
        <TextAreaField label={t('common.notes')} value={f.notes} onChange={v => setF({ ...f, notes: v })} rows={2} />
      </FormDialog>
    </div>
  );
}
