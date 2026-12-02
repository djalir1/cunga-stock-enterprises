import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { uploadFile } from '@/shared/lib/image';
import { PageHeader } from '@/shared/components/PageHeader';
import { Section } from '@/shared/components/Section';
import { MoneyField, NumberField, TextField } from '@/shared/forms/Fields';
import { PhotoInput } from '@/shared/forms/PhotoInput';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Switch } from '@/shared/ui/switch';
import type { CompanySettings, NamedCode } from '@/shared/lib/types';
import type { MessageKey } from '@/shared/i18n/messages';

declare const __BUILD_DATE__: string;
const HEALTH_KEYS = ['sales_drop_watch_pct', 'sales_drop_problem_pct', 'overdue_watch_amount', 'overdue_problem_amount', 'stockouts_watch', 'stockouts_problem',
  'budget_overrun_watch_pct', 'budget_overrun_problem_pct'];

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
      <div className="min-w-0 flex-1"><Label htmlFor={id} className="break-words">{label}</Label>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** Company settings: everything the brief left open (thresholds, rules, lists) is changed here, without code */
export default function Settings() {
  const t = useT();
  const { settings, refresh } = useAuth();
  const [s, setS] = useState<CompanySettings | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const seqs = useQuery({ queryKey: ['settings', 'sequences'], queryFn: async () => must(await supabase.from('document_sequences').select('doc_type, prefix').order('doc_type')) as { doc_type: string; prefix: string }[] });
  const [prefixes, setPrefixes] = useState<Record<string, string>>({});
  useEffect(() => { if (settings) setS(structuredClone(settings)); }, [settings]);
  useEffect(() => { if (seqs.data) setPrefixes(Object.fromEntries(seqs.data.map(x => [x.doc_type, x.prefix]))); }, [seqs.data]);
  const save = useAction(async () => {
    if (!s) return;
    const logo_path = logo ? await uploadFile(logo, 'branding') : s.logo_path;
    const { company_name, short_name, tin, address, phone, email, purchase_approval_threshold, discount_approval_pct, require_price_change_approval,
      require_writeoff_approval, require_credit_limit_approval, vat_rate, prices_include_vat, price_levels, bag_sizes, payment_methods, expense_categories,
      health_rules, default_payment_terms_days, low_cash_difference_tolerance } = s;
    must(await supabase.from('company_settings').update({ company_name, short_name, tin, address, phone, email, logo_path, purchase_approval_threshold, discount_approval_pct,
      require_price_change_approval, require_writeoff_approval, require_credit_limit_approval, vat_rate, prices_include_vat, price_levels, bag_sizes, payment_methods,
      expense_categories, health_rules, default_payment_terms_days, low_cash_difference_tolerance }).eq('id', 1));
    for (const [doc_type, prefix] of Object.entries(prefixes)) {
      if (seqs.data?.find(x => x.doc_type === doc_type)?.prefix !== prefix && prefix.trim()) must(await supabase.from('document_sequences').update({ prefix: prefix.trim() }).eq('doc_type', doc_type));
    }
    setLogo(null);
    await refresh();
  }, { success: t('admin.settings.saved'), invalidate: [['settings']] });
  if (!s) return null;
  const set = <K extends keyof CompanySettings>(k: K, v: CompanySettings[K]) => setS({ ...s, [k]: v });
  const setList = (k: 'price_levels' | 'payment_methods', i: number, v: Partial<NamedCode>) => set(k, s[k].map((x, j) => (j === i ? { ...x, ...v } : x)));

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-24">
      <PageHeader title={t('nav.pages.settings')} description={t('admin.settings.subtitle')} />
      <Section title={t('admin.settings.company')}>
        <div className="grid sm:grid-cols-2 gap-3">
          <TextField label={t('admin.settings.companyName')} value={s.company_name} onChange={v => set('company_name', v)} />
          <TextField label={t('admin.settings.shortName')} value={s.short_name} onChange={v => set('short_name', v)} />
          <TextField label={t('customers.tin')} value={s.tin ?? ''} onChange={v => set('tin', v || null)} />
          <TextField label={t('common.phone')} value={s.phone ?? ''} onChange={v => set('phone', v || null)} />
          <TextField label={t('common.email')} value={s.email ?? ''} onChange={v => set('email', v || null)} />
          <TextField label={t('common.address')} value={s.address} onChange={v => set('address', v)} />
        </div>
        <div className="mt-3">
          <p className="text-sm font-medium mb-1.5">{t('admin.settings.logo')}</p>
          <PhotoInput url={s.logo_path} file={logo} onFile={setLogo} onRemove={() => { setLogo(null); set('logo_path', null); }} />
        </div>
      </Section>
      <Section title={t('admin.settings.approvals')} description={t('admin.settings.approvalsText')}>
        <div className="grid sm:grid-cols-2 gap-3">
          <MoneyField label={t('admin.settings.poThreshold')} value={String(s.purchase_approval_threshold)} onChange={v => set('purchase_approval_threshold', Number(v || 0))} />
          <NumberField label={t('admin.settings.discountPct')} value={String(s.discount_approval_pct)} onChange={v => set('discount_approval_pct', Number(v || 0))} suffix="%" />
        </div>
        <div className="space-y-2 mt-3">
          <Toggle id="ap-price" label={t('admin.settings.priceApproval')} checked={s.require_price_change_approval} onChange={v => set('require_price_change_approval', v)} />
          <Toggle id="ap-wo" label={t('admin.settings.writeoffApproval')} checked={s.require_writeoff_approval} onChange={v => set('require_writeoff_approval', v)} />
          <Toggle id="ap-credit" label={t('admin.settings.creditApproval')} checked={s.require_credit_limit_approval} onChange={v => set('require_credit_limit_approval', v)} />
        </div>
      </Section>
      <Section title={t('admin.settings.tax')}>
        <div className="grid sm:grid-cols-2 gap-3 items-end">
          <NumberField label={t('admin.settings.vat')} value={String(s.vat_rate)} onChange={v => set('vat_rate', Number(v || 0))} suffix="%" />
          <Toggle id="vat-incl" label={t('admin.settings.vatIncluded')} checked={s.prices_include_vat} onChange={v => set('prices_include_vat', v)} />
          <NumberField label={t('admin.settings.terms')} value={String(s.default_payment_terms_days)} onChange={v => set('default_payment_terms_days', Number(v || 0))} suffix={t('customers.days')} />
          <MoneyField label={t('admin.settings.cashTolerance')} value={String(s.low_cash_difference_tolerance)} onChange={v => set('low_cash_difference_tolerance', Number(v || 0))} />
        </div>
      </Section>
      <Section title={t('admin.settings.lists')}>
        <div className="grid md:grid-cols-2 gap-6">
          {(['price_levels', 'payment_methods'] as const).map(k => (
            <div key={k} className="space-y-2">
              <p className="text-sm font-medium">{t(`admin.settings.${k}` as MessageKey)}</p>
              {s[k].map((x, i) => (
                <div key={x.code} className="flex gap-2">
                  <Input value={x.code} disabled className="w-32 h-10" aria-label={t('admin.settings.code')} />
                  <Input value={x.name} onChange={e => setList(k, i, { name: e.target.value })} className="h-10" aria-label={t('common.name')} />
                </div>
              ))}
            </div>
          ))}
          <div className="space-y-2">
            <p className="text-sm font-medium">{t('admin.settings.bagSizes')}</p>
            <div className="flex flex-wrap gap-2">
              {s.bag_sizes.map((b, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded-full border border-border pl-3 pr-1 h-9 text-sm">{b} kg
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t('common.remove')} onClick={() => set('bag_sizes', s.bag_sizes.filter((_, j) => j !== i))}><X className="w-3 h-3" /></Button></span>
              ))}
              <AddInline label={t('admin.settings.addBag')} numeric onAdd={v => set('bag_sizes', [...s.bag_sizes, Number(v)].sort((a, b) => a - b))} />
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t('admin.settings.expenseCategories')}</p>
            <div className="flex flex-wrap gap-2">
              {s.expense_categories.map((c, i) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full border border-border pl-3 pr-1 h-9 text-sm">{c}
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t('common.remove')} onClick={() => set('expense_categories', s.expense_categories.filter((_, j) => j !== i))}><X className="w-3 h-3" /></Button></span>
              ))}
              <AddInline label={t('admin.settings.addCategory')} onAdd={v => set('expense_categories', [...s.expense_categories, v])} />
            </div>
          </div>
        </div>
      </Section>
      <Section title={t('admin.settings.health')} description={t('admin.settings.healthText')}>
        <div className="grid sm:grid-cols-2 gap-3">
          {HEALTH_KEYS.map(k => (
            <NumberField key={k} label={t(`admin.settings.rules.${k}` as MessageKey)} value={String(s.health_rules[k] ?? 0)}
              onChange={v => set('health_rules', { ...s.health_rules, [k]: Number(v || 0) })} suffix={k.endsWith('pct') ? '%' : k.endsWith('amount') ? 'RWF' : undefined} />
          ))}
        </div>
      </Section>
      <Section title={t('admin.settings.numbering')} description={t('admin.settings.numberingText')}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Object.entries(prefixes).map(([k, v]) => (
            <TextField key={k} label={t(`admin.settings.docs.${k}` as MessageKey)} value={v} onChange={x => setPrefixes(p => ({ ...p, [k]: x.toUpperCase() }))} />
          ))}
        </div>
      </Section>
      <Section title={t('admin.settings.about')}>
        <p className="text-sm">{t('common.appFullName')} · {t('common.appEdition')}</p>
        <p className="text-xs text-muted-foreground">{t('admin.settings.build', { date: __BUILD_DATE__ })}</p>
      </Section>
      <div className="fixed bottom-16 lg:bottom-0 inset-x-0 lg:left-64 z-30 border-t border-border bg-card/95 backdrop-blur p-3 flex justify-end">
        <Button size="lg" onClick={() => save.mutate(undefined)} disabled={save.isPending}>{t('common.saveChanges')}</Button>
      </div>
    </div>
  );
}

function AddInline({ label, onAdd, numeric }: { label: string; onAdd: (v: string) => void; numeric?: boolean }) {
  const [v, setV] = useState('');
  const add = () => { if (v.trim() && (!numeric || Number(v) > 0)) { onAdd(v.trim()); setV(''); } };
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} type={numeric ? 'number' : 'text'} className="h-9 w-32" aria-label={label} placeholder={label} />
      <Button variant="outline" size="icon" className="h-9 w-9" onClick={add} aria-label={label}><Plus className="w-4 h-4" /></Button>
    </span>
  );
}
