import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileSignature, MapPin, Pencil, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { EmptyState } from '@/shared/components/EmptyState';
import { ErrorState, ListSkeleton } from '@/shared/components/DataView';
import { StatusPill } from '@/shared/components/StatusPill';
import { FormDialog } from '@/shared/forms/FormDialog';
import { MoneyField, NumberField, SelectField, TextAreaField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { formatMoney, formatQty } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import type { MessageKey } from '@/shared/i18n/messages';
import type { Property } from '../types';
import { useConstruction } from '../hooks';
import { ContractForm } from '../components/ContractForm';

const KINDS = ['building', 'plot', 'house', 'apartment', 'shop', 'office', 'unit'];
const STATUSES = ['available', 'reserved', 'sold', 'rented'] as const;

function PropertyForm({ open, onOpenChange, property, buildings }: { open: boolean; onOpenChange: (o: boolean) => void; property: Property | null; buildings: Property[] }) {
  const t = useT();
  const { divisionId } = useConstruction();
  const empty = { name: '', kind: 'apartment', parent: '', address: '', size: '', bedrooms: '', status: 'available', price: '', rent: '', notes: '' };
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (!open) return;
    setF(property ? {
      name: property.name, kind: property.kind, parent: property.parent_id ?? '', address: property.address ?? '', size: property.size_sqm?.toString() ?? '',
      bedrooms: property.bedrooms?.toString() ?? '', status: property.status, price: property.sale_price ? String(Math.round(property.sale_price)) : '',
      rent: property.monthly_rent ? String(Math.round(property.monthly_rent)) : '', notes: property.notes ?? '',
    } : empty);
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, property]);
  const save = useAction(async () => {
    const row = {
      division_id: divisionId, name: f.name.trim(), kind: f.kind, parent_id: f.parent || null, address: f.address.trim() || null,
      size_sqm: f.size ? Number(f.size) : null, bedrooms: f.bedrooms ? Number(f.bedrooms) : null, status: f.status,
      sale_price: f.price ? Number(f.price) : null, monthly_rent: f.rent ? Number(f.rent) : null, notes: f.notes.trim() || null,
    };
    if (property) must(await supabase.from('properties').update(row).eq('id', property.id));
    else must(await supabase.from('properties').insert(row));
  }, { success: t('common.saved'), invalidate: [['construction']], onSuccess: () => onOpenChange(false) });
  const submit = () => {
    const e: Record<string, string | undefined> = {};
    if (f.name.trim().length < 2) e.name = t('validation.nameMin');
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={property ? t('construction.properties.edit') : t('construction.properties.new')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button>
      </>}>
      <TextField label={t('common.name')} value={f.name} onChange={v => setF({ ...f, name: v })} error={errors.name} required />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('common.type')} value={f.kind} onChange={v => setF({ ...f, kind: v })} options={KINDS.map(k => ({ value: k, label: t(`status.property_${k}` as MessageKey) }))} />
        <SelectField label={t('common.status')} value={f.status} onChange={v => setF({ ...f, status: v })} options={STATUSES.map(s => ({ value: s, label: t(`status.${s}` as MessageKey) }))} />
      </div>
      {f.kind !== 'building' && f.kind !== 'plot' && buildings.length > 0 && (
        <SelectField label={t('construction.properties.inBuilding')} value={f.parent} onChange={v => setF({ ...f, parent: v === 'none' ? '' : v })}
          options={[{ value: 'none', label: t('common.none') }, ...buildings.filter(b => b.id !== property?.id).map(b => ({ value: b.id, label: b.name }))]} />
      )}
      <TextField label={t('common.address')} value={f.address} onChange={v => setF({ ...f, address: v })} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label={t('construction.properties.size')} value={f.size} onChange={v => setF({ ...f, size: v })} suffix="m²" />
        <NumberField label={t('construction.properties.bedrooms')} value={f.bedrooms} onChange={v => setF({ ...f, bedrooms: v })} step="1" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label={t('construction.properties.salePrice')} value={f.price} onChange={v => setF({ ...f, price: v })} />
        <MoneyField label={t('construction.contracts.rent')} value={f.rent} onChange={v => setF({ ...f, rent: v })} />
      </div>
      <TextAreaField label={t('common.notes')} value={f.notes} onChange={v => setF({ ...f, notes: v })} rows={2} />
    </FormDialog>
  );
}

/** Buildings with their units, plots and shops: what is available, reserved, sold or rented */
export default function Properties() {
  const t = useT();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [filter, setFilter] = useState<'all' | typeof STATUSES[number]>('all');
  const [editing, setEditing] = useState<Property | null | 'new'>(null);
  const [contractFor, setContractFor] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['construction', 'properties'],
    queryFn: async () => must(await supabase.from('properties').select('*').eq('is_active', true).order('name')) as Property[],
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const buildings = all.filter(p => p.kind === 'building');
  const units = all.filter(p => p.kind !== 'building');
  const counts = Object.fromEntries(STATUSES.map(s => [s, units.filter(u => u.status === s).length])) as Record<string, number>;
  const shown = units.filter(u => filter === 'all' || u.status === filter);
  const groups = [
    ...buildings.map(b => ({ key: b.id, title: b.name, sub: b.address, building: b, items: shown.filter(u => u.parent_id === b.id) })),
    { key: 'other', title: t('construction.properties.standalone'), sub: null, building: null, items: shown.filter(u => !u.parent_id || !buildings.some(b => b.id === u.parent_id)) },
  ].filter(g => g.items.length > 0);

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <PageHeader title={t('nav.pages.properties')} description={t('construction.properties.subtitle')}
        actions={can('properties.manage') && <Button onClick={() => setEditing('new')} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('construction.properties.new')}</Button>} />
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label={t('common.status')}>
        {(['all', ...STATUSES] as const).map(s => (
          <button key={s} type="button" role="radio" aria-checked={filter === s} onClick={() => setFilter(s)}
            className={cn('shrink-0 inline-flex items-center gap-2 rounded-full border h-9 px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors',
              filter === s ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted')}>
            {s === 'all' ? t('common.all') : t(`status.${s}` as MessageKey)}
            <span className={cn('tabular-nums text-xs font-semibold rounded-full px-1.5', filter === s ? 'bg-primary-foreground/20' : 'bg-muted')}>
              {s === 'all' ? units.length : counts[s]}
            </span>
          </button>
        ))}
      </div>
      {q.error ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>
        : q.isLoading ? <Card><ListSkeleton /></Card>
        : groups.length === 0 ? <Card><EmptyState icon={Building2} title={t('construction.properties.empty')} text={t('construction.properties.emptyText')} /></Card>
        : groups.map(g => {
          const free = g.items.filter(u => u.status === 'available').length;
          return (
            <Card key={g.key} className="overflow-hidden">
              <section aria-label={g.title}>
                <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-muted/30">
                  <span className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    {g.building ? <Building2 className="w-4 h-4" aria-hidden /> : <MapPin className="w-4 h-4" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold leading-tight break-words">{g.title}</h2>
                    <p className="text-xs text-muted-foreground break-words">
                      {[g.sub, t('construction.properties.unitsSummary', { count: g.items.length, free })].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {g.building && can('properties.manage') && (
                    <Button size="icon" variant="ghost" aria-label={t('construction.properties.edit')} onClick={() => setEditing(g.building)}><Pencil className="w-4 h-4" aria-hidden /></Button>
                  )}
                </div>
                <ul className="divide-y divide-border">
                  {g.items.map(u => (
                    <li key={u.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-4 py-3">
                      <button type="button" disabled={!can('properties.manage')} onClick={() => setEditing(u)}
                        className="min-w-0 flex-1 text-left rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default">
                        <p className="font-medium break-words">{u.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {[t(`status.property_${u.kind}` as MessageKey), u.size_sqm ? `${formatQty(u.size_sqm)} m²` : null, u.bedrooms ? t('construction.properties.beds', { count: u.bedrooms }) : null].filter(Boolean).join(' · ')}
                        </p>
                      </button>
                      <div className="text-right text-sm tabular-nums leading-tight sm:w-36">
                        {u.sale_price ? <p className="font-semibold">{formatMoney(u.sale_price)}</p> : null}
                        {u.monthly_rent ? <p className="text-xs text-muted-foreground">{t('construction.properties.perMonth', { amount: formatMoney(u.monthly_rent) })}</p> : null}
                      </div>
                      <div className="sm:w-24 flex sm:justify-end"><StatusPill status={u.status} /></div>
                      {can('contracts.manage') && (
                        <div className="sm:w-[7.5rem] flex sm:justify-end">
                          {(u.status === 'available' || u.status === 'reserved') && (
                            <Button size="sm" variant="outline" className="gap-1" onClick={() => setContractFor(u.id)}><FileSignature className="w-4 h-4" aria-hidden />{t('construction.properties.sellOrRent')}</Button>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            </Card>
          );
        })}
      <PropertyForm open={editing !== null} onOpenChange={o => { if (!o) setEditing(null); }} property={editing === 'new' ? null : editing} buildings={buildings} />
      <ContractForm open={contractFor !== null} onOpenChange={o => { if (!o) setContractFor(null); }} propertyId={contractFor ?? undefined}
        onSaved={id => navigate(`/construction/contracts/${id}`)} />
    </div>
  );
}
