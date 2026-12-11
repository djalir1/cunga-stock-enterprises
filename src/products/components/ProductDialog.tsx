import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, type ProductRow } from '@/shared/hooks/useData';
import { FormDialog } from '@/shared/forms/FormDialog';
import { NumberField, SelectField, TextAreaField, TextField } from '@/shared/forms/Fields';
import { useDivisionOptions, usePriceLevels } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Switch } from '@/shared/ui/switch';
import { Label } from '@/shared/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { errorText } from '@/shared/lib/errors';
import { formatMoney } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';

interface Unit { code: string; name: string }

const SKU_PREFIX: Record<string, string> = { hardware: 'HW', trading: 'TR', industrial: 'IP', construction: 'CS' };
/** A product code is made for you when you leave it empty (division prefix + a short unique part) */
const autoSku = (code?: string) => `${SKU_PREFIX[code ?? ''] ?? 'P'}-${Date.now().toString(36).toUpperCase().slice(-6)}`;

/** Add or edit a product: details, prices per level (changes need the owner's approval) and selling units */
export function ProductDialog({ product, divisionId, onClose }: { product: ProductRow | null; divisionId?: string; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const { can, settings, divisionById } = useAuth();
  const levels = usePriceLevels();
  const divisions = useDivisionOptions();
  const editing = !!product;
  const canEdit = can('products.manage');
  const { data: units = [] } = useQuery({ queryKey: ['units'], staleTime: 600_000,
    queryFn: async () => must(await supabase.from('units').select('code, name').eq('is_active', true).order('sort_order')) as Unit[] });

  const [more, setMore] = useState(false);
  const [f, setF] = useState({ division_id: '', sku: '', name: '', category: '', brand: '', pack_size: '', base_unit: 'pc', barcode: '', reorder_level: '0',
    vat_applicable: true, track_grades: false, track_batches: false, description: '' });
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [newUnit, setNewUnit] = useState({ unit_code: 'bag', label: '', factor: '' });

  useEffect(() => {
    setF(product ? {
      division_id: product.division_id, sku: product.sku, name: product.name, category: product.category, brand: product.brand ?? '', pack_size: product.pack_size ?? '',
      base_unit: product.base_unit, barcode: product.barcode ?? '', reorder_level: String(product.reorder_level), vat_applicable: product.vat_applicable,
      track_grades: product.track_grades, track_batches: product.track_batches, description: product.description ?? '',
    } : { division_id: divisionId ?? '', sku: '', name: '', category: '', brand: '', pack_size: '', base_unit: 'pc', barcode: '', reorder_level: '0',
      vat_applicable: true, track_grades: false, track_batches: false, description: '' });
    setPrices(Object.fromEntries((product?.product_prices ?? []).map(p => [p.price_level, String(p.price)])));
    setReason(''); setErrors({});
  }, [product, divisionId]);

  const set = (k: keyof typeof f, v: string | boolean) => setF(x => ({ ...x, [k]: v }));
  const { data: categories = [] } = useQuery({ queryKey: ['products', 'categories', f.division_id], enabled: !!f.division_id && !editing,
    queryFn: async () => Array.from(new Set((must(await supabase.from('products').select('category').eq('division_id', f.division_id).eq('is_active', true)) as { category: string }[])
      .map(r => r.category))).sort() });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['stock'] }); };

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.division_id) e.division_id = t('validation.required');
    if (f.name.trim().length < 2) e.name = t('validation.nameMin');
    if (editing && !f.sku.trim()) e.sku = t('validation.required');
    if (!f.category.trim()) e.category = t('validation.required');
    if (!(Number(f.reorder_level) >= 0)) e.reorder_level = t('validation.notNegative');
    if (!editing && !(Number(prices.retail) > 0)) e.retail = t('products.retailRequired');
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const sku = f.sku.trim() || autoSku(divisionById(f.division_id)?.code);
      const row = { division_id: f.division_id, sku, name: f.name.trim(), category: f.category.trim(), brand: f.brand.trim() || null,
        pack_size: f.pack_size.trim() || null, base_unit: f.base_unit, barcode: f.barcode.trim() || null, reorder_level: Number(f.reorder_level),
        vat_applicable: f.vat_applicable, track_grades: f.track_grades, track_batches: f.track_batches, description: f.description.trim() || null };
      if (editing) {
        must(await supabase.from('products').update(row).eq('id', product!.id));
        const old = Object.fromEntries((product!.product_prices ?? []).map(p => [p.price_level, Number(p.price)]));
        const changed = Object.fromEntries(Object.entries(prices).filter(([k, v]) => v !== '' && Number(v) !== old[k]).map(([k, v]) => [k, Number(v)]));
        if (Object.keys(changed).length) {
          const r = await rpc<{ status: string }>('request_price_change', { p: { product_id: product!.id, prices: changed, reason: reason || null } });
          toast.success(r.status === 'approved' ? t('products.pricesUpdated') : t('products.pricesSent'));
        } else toast.success(t('common.saved'));
      } else {
        const created = must(await supabase.from('products').insert(row).select('id').single()) as { id: string };
        const rows = Object.entries(prices).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ product_id: created.id, price_level: k, price: Number(v) }));
        if (rows.length) must(await supabase.from('product_prices').insert(rows));
        toast.success(t('products.created'));
      }
      refresh();
      onClose();
    } catch (err) {
      toast.error(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  const addUnit = async () => {
    if (!product || !(Number(newUnit.factor) > 0)) return;
    const { error } = await supabase.from('product_units').insert({ product_id: product.id, unit_code: newUnit.unit_code, label: newUnit.label || null, factor: Number(newUnit.factor) });
    if (error) toast.error(errorText(error, t)); else { toast.success(t('common.saved')); setNewUnit({ unit_code: 'bag', label: '', factor: '' }); refresh(); }
  };
  const removeUnit = async (id: string) => {
    const { error } = await supabase.from('product_units').delete().eq('id', id);
    if (error) toast.error(errorText(error, t)); else refresh();
  };

  return (
    <FormDialog open onOpenChange={o => { if (!o) onClose(); }} title={editing ? product!.name : t('products.new')} className="sm:max-w-2xl"
      description={editing ? `${product!.sku}${can('finance.view') || canEdit ? ` · ${t('products.cost', { amount: formatMoney(product!.cost_price) })}` : ''}` : t('products.add.intro')}
      footer={<>
        <Button variant="outline" onClick={onClose}>{canEdit || can('prices.change') ? t('common.cancel') : t('common.close')}</Button>
        {(canEdit || can('prices.change')) && <Button onClick={save} disabled={busy}>{busy ? t('common.saving') : editing ? t('common.save') : t('products.add.save')}</Button>}
      </>}>
      {editing ? (
        <Tabs defaultValue="details">
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="details">{t('products.tabs.details')}</TabsTrigger>
            <TabsTrigger value="prices">{t('products.tabs.prices')}</TabsTrigger>
            <TabsTrigger value="units" disabled={!editing}>{t('products.tabs.units')}</TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="space-y-3 mt-3">
            <div className="grid sm:grid-cols-2 gap-3">
              {!editing && <SelectField label={t('common.division')} value={f.division_id} onChange={v => set('division_id', v)} options={divisions} error={errors.division_id} required />}
              <TextField label={t('common.name')} value={f.name} onChange={v => set('name', v)} error={errors.name} required />
              <TextField label={t('products.sku')} value={f.sku} onChange={v => set('sku', v)} error={errors.sku} required />
              <TextField label={t('common.category')} value={f.category} onChange={v => set('category', v)} error={errors.category} required />
              <TextField label={t('products.brand')} value={f.brand} onChange={v => set('brand', v)} />
              <TextField label={t('products.packSize')} value={f.pack_size} onChange={v => set('pack_size', v)} hint={t('products.packSizeHint')} />
              <SelectField label={t('products.baseUnit')} value={f.base_unit} onChange={v => set('base_unit', v)} options={units.map(u => ({ value: u.code, label: u.name }))} />
              <TextField label={t('products.barcode')} value={f.barcode} onChange={v => set('barcode', v)} inputMode="numeric" />
              <NumberField label={t('products.reorderLevel')} value={f.reorder_level} onChange={v => set('reorder_level', v)} error={errors.reorder_level} suffix={f.base_unit} hint={t('products.reorderHint')} />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              {([['vat_applicable', 'products.vat'], ['track_grades', 'products.grades'], ['track_batches', 'products.batches']] as const).map(([k, l]) => (
                <div key={k} className="flex items-center gap-2 rounded-lg border border-border p-3">
                  <Switch id={`p-${k}`} checked={f[k]} onCheckedChange={v => set(k, v)} />
                  <Label htmlFor={`p-${k}`}>{t(l)}</Label>
                </div>
              ))}
            </div>
            <TextAreaField label={t('common.description')} value={f.description} onChange={v => set('description', v)} rows={2} />
          </TabsContent>
          <TabsContent value="prices" className="space-y-3 mt-3">
            <p className="text-sm text-muted-foreground">{t('products.pricesHint', { unit: f.base_unit })}
              {editing && settings?.require_price_change_approval && ` ${t('products.pricesApproval')}`}</p>
            <div className="grid sm:grid-cols-3 gap-3">
              {levels.map(l => (
                <NumberField key={l.value} label={l.label} value={prices[l.value] ?? ''} onChange={v => setPrices({ ...prices, [l.value]: v })}
                  error={l.value === 'retail' ? errors.retail : undefined} suffix="RWF" />
              ))}
            </div>
            {editing && <TextField label={t('products.priceReason')} value={reason} onChange={setReason} />}
          </TabsContent>
          <TabsContent value="units" className="space-y-3 mt-3">
            <p className="text-sm text-muted-foreground">{t('products.unitsHint', { unit: f.base_unit })}</p>
            <ul className="divide-y divide-border">
              {(product?.product_units ?? []).map(u => (
                <li key={u.id} className="py-2 flex items-center gap-2 text-sm">
                  <span className="flex-1">{u.label ?? u.unit_code} = {u.factor} {f.base_unit}</span>
                  {canEdit && <Button variant="ghost" size="icon" aria-label={t('common.remove')} onClick={() => removeUnit(u.id)}><Trash2 className="w-4 h-4" /></Button>}
                </li>
              ))}
              {!(product?.product_units ?? []).length && <li className="py-2 text-sm text-muted-foreground">{t('products.noUnits')}</li>}
            </ul>
            {canEdit && (
              <div className="space-y-2 rounded-xl border border-border p-3">
                {f.base_unit === 'kg' && (
                  <div className="flex flex-wrap gap-2">
                    {(settings?.bag_sizes ?? []).map(b => (
                      <Button key={b} type="button" size="sm" variant="outline" onClick={() => setNewUnit({ unit_code: 'bag', label: t('products.bagOf', { kg: b }), factor: String(b) })}>
                        {t('products.bagOf', { kg: b })}
                      </Button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <SelectField label={t('common.unit')} value={newUnit.unit_code} onChange={v => setNewUnit({ ...newUnit, unit_code: v })} options={units.map(u => ({ value: u.code, label: u.name }))} />
                  <TextField label={t('products.unitLabel')} value={newUnit.label} onChange={v => setNewUnit({ ...newUnit, label: v })} />
                  <label className="space-y-1.5">
                    <span className="text-sm">{t('products.factor', { unit: f.base_unit })}</span>
                    <Input type="number" min={0} step="any" className="h-11" value={newUnit.factor} onChange={e => setNewUnit({ ...newUnit, factor: e.target.value })} />
                  </label>
                </div>
                <Button type="button" variant="outline" onClick={addUnit} disabled={!(Number(newUnit.factor) > 0)}><Plus className="w-4 h-4 mr-1" />{t('products.addUnit')}</Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      ) : (
        <div className="space-y-5">
          <Step n={1} title={t('products.add.step1')}>
            {divisions.length > 1 && <SelectField label={t('products.add.business')} value={f.division_id} onChange={v => set('division_id', v)} options={divisions} error={errors.division_id} required />}
            <TextField label={t('products.add.name')} value={f.name} onChange={v => set('name', v)} error={errors.name} placeholder={t('products.add.namePlaceholder')} required autoFocus />
            <TextField label={t('common.category')} value={f.category} onChange={v => set('category', v)} error={errors.category} placeholder={t('products.add.categoryPlaceholder')} required />
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 -mt-1" aria-label={t('products.add.pickCategory')}>
                {categories.slice(0, 12).map(c => (
                  <button key={c} type="button" onClick={() => set('category', c)}
                    className={cn('rounded-full border px-2.5 h-7 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      f.category === c ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted')}>{c}</button>
                ))}
              </div>
            )}
            <SelectField label={t('products.add.countedIn')} value={f.base_unit} onChange={v => set('base_unit', v)} options={units.map(u => ({ value: u.code, label: u.name }))}
              hint={t('products.add.countedInHint')} />
          </Step>
          <Step n={2} title={t('products.add.step2', { unit: units.find(u => u.code === f.base_unit)?.name ?? f.base_unit })}>
            <div className="grid sm:grid-cols-3 gap-3">
              {levels.map(l => (
                <NumberField key={l.value} label={l.label} value={prices[l.value] ?? ''} onChange={v => setPrices({ ...prices, [l.value]: v })}
                  error={l.value === 'retail' ? errors.retail : undefined} required={l.value === 'retail'} suffix="RWF" />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t('products.add.priceHint')}</p>
          </Step>
          <div className="rounded-xl border border-border">
            <button type="button" onClick={() => setMore(m => !m)} aria-expanded={more}
              className="w-full flex items-center justify-between gap-2 px-4 h-12 text-sm font-medium rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('products.add.more')}
              <ChevronDown className={cn('w-4 h-4 transition-transform', more && 'rotate-180')} aria-hidden />
            </button>
            {more && (
              <div className="px-4 pb-4 space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <TextField label={t('products.sku')} value={f.sku} onChange={v => set('sku', v)} hint={t('products.add.skuHint')} />
                  <TextField label={t('products.barcode')} value={f.barcode} onChange={v => set('barcode', v)} inputMode="numeric" />
                  <TextField label={t('products.brand')} value={f.brand} onChange={v => set('brand', v)} />
                  <TextField label={t('products.packSize')} value={f.pack_size} onChange={v => set('pack_size', v)} hint={t('products.packSizeHint')} />
                  <NumberField label={t('products.reorderLevel')} value={f.reorder_level} onChange={v => set('reorder_level', v)} error={errors.reorder_level} suffix={f.base_unit} hint={t('products.reorderHint')} />
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  {([['vat_applicable', 'products.vat'], ['track_grades', 'products.grades'], ['track_batches', 'products.batches']] as const).map(([k, l]) => (
                    <div key={k} className="flex items-center gap-2 rounded-lg border border-border p-3">
                      <Switch id={`pn-${k}`} checked={f[k]} onCheckedChange={v => set(k, v)} />
                      <Label htmlFor={`pn-${k}`}>{t(l)}</Label>
                    </div>
                  ))}
                </div>
                <TextAreaField label={t('common.description')} value={f.description} onChange={v => set('description', v)} rows={2} />
              </div>
            )}
          </div>
        </div>
      )}
    </FormDialog>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center shrink-0" aria-hidden>{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}
