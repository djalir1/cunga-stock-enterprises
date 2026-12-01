import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction, type LocationRow } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';
import { Switch } from '@/shared/ui/switch';
import type { MessageKey } from '@/shared/i18n/messages';

const TYPES = ['office', 'shop', 'warehouse', 'site', 'plant'] as const;

/** Shops, warehouses, construction sites, the plant and offices, each in a division */
export default function Locations() {
  const t = useT();
  const { divisions, divisionById, can } = useAuth();
  const [edit, setEdit] = useState<LocationRow | null | undefined>(undefined);
  const list = useQuery({ queryKey: ['locations', 'admin'], queryFn: async () => must(await supabase.from('locations').select('*').order('code')) as LocationRow[] });
  const [f, setF] = useState({ division_id: '', code: '', name: '', type: 'shop', address: '', is_active: true });
  const [e, setE] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (edit === undefined) return;
    setE({});
    setF({ division_id: edit?.division_id ?? divisions[0]?.id ?? '', code: edit?.code ?? '', name: edit?.name ?? '', type: edit?.type ?? 'shop', address: edit?.address ?? '', is_active: edit?.is_active ?? true });
  }, [edit, divisions]);
  const save = useAction(async () => {
    const row = { division_id: f.division_id || null, code: f.code.trim().toUpperCase(), name: f.name.trim(), type: f.type, address: f.address.trim() || null, is_active: f.is_active };
    must(edit ? await supabase.from('locations').update(row).eq('id', edit.id) : await supabase.from('locations').insert(row));
  }, { success: t('common.saved'), invalidate: [['locations']], onSuccess: () => setEdit(undefined) });
  const canEdit = can('products.manage') || can('settings.edit');

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={t('nav.pages.locations')} description={t('admin.locations.subtitle')}
        actions={canEdit && <Button onClick={() => setEdit(null)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('admin.locations.new')}</Button>} />
      <DataView rows={list.data} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={l => l.id} onRowClick={canEdit ? l => setEdit(l) : undefined}
        empty={{ icon: MapPin, title: t('admin.locations.empty') }}
        card={{ primary: l => l.name, secondary: l => `${l.code} · ${divisionById(l.division_id)?.short_name ?? t('admin.locations.group')}`, aside: l => t(`status.location_${l.type}` as MessageKey) }}
        columns={[
          { key: 'c', header: t('admin.settings.code'), hideOnCard: true, cell: l => <span className="font-mono text-xs">{l.code}</span> },
          { key: 'n', header: t('common.name'), hideOnCard: true, cell: l => <span className="font-medium">{l.name}</span> },
          { key: 't', header: t('common.type'), hideOnCard: true, cell: l => t(`status.location_${l.type}` as MessageKey) },
          { key: 'd', header: t('common.division'), hideOnCard: true, cell: l => divisionById(l.division_id)?.name ?? t('admin.locations.group') },
          { key: 'a', header: t('common.address'), cell: l => l.address ?? '—' },
          { key: 's', header: t('common.status'), cell: l => <Pill tone={l.is_active ? 'good' : 'neutral'}>{l.is_active ? t('common.active') : t('common.inactive')}</Pill> },
        ]} />
      <FormDialog open={edit !== undefined} onOpenChange={o => { if (!o) setEdit(undefined); }} title={edit ? t('admin.locations.edit') : t('admin.locations.new')}
        footer={<><Button variant="outline" onClick={() => setEdit(undefined)}>{t('common.cancel')}</Button>
          <Button disabled={save.isPending} onClick={() => {
            const er = { name: f.name.trim().length < 2 ? t('validation.nameMin') : undefined, code: !/^[A-Za-z0-9_-]{2,20}$/.test(f.code.trim()) ? t('admin.locations.codeFormat') : undefined };
            setE(er); if (!hasErrors(er)) save.mutate(undefined);
          }}>{t('common.save')}</Button></>}>
        <SelectField label={t('common.division')} value={f.division_id} onChange={v => setF({ ...f, division_id: v })} options={divisions.map(d => ({ value: d.id, label: d.name }))} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label={t('admin.settings.code')} value={f.code} onChange={v => setF({ ...f, code: v })} error={e.code} placeholder="HW-SHOP-01" required />
          <SelectField label={t('common.type')} value={f.type} onChange={v => setF({ ...f, type: v })} options={TYPES.map(x => ({ value: x, label: t(`status.location_${x}` as MessageKey) }))} />
        </div>
        <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={e.name} required />
        <TextField label={t('common.address')} value={f.address} onChange={v => setF({ ...f, address: v })} />
        <div className="flex items-center justify-between rounded-lg border border-border p-3">
          <Label htmlFor="loc-active">{t('common.active')}</Label>
          <Switch id="loc-active" checked={f.is_active} onCheckedChange={v => setF({ ...f, is_active: v })} />
        </div>
      </FormDialog>
    </div>
  );
}
