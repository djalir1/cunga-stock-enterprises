import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Paperclip, Plus, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView, Pager } from '@/shared/components/DataView';
import { Section } from '@/shared/components/Section';
import { Button } from '@/shared/ui/button';
import { FormDialog } from '@/shared/forms/FormDialog';
import { PhotoInput } from '@/shared/forms/PhotoInput';
import { FormField, MoneyField, SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { LocationSelect, MethodSelect, useDivisionOptions } from '@/shared/forms/Pickers';
import { signedUrl, uploadFile } from '@/shared/lib/image';
import { errorText } from '@/shared/lib/errors';
import { addDays, formatDate, formatMoney, today } from '@/shared/lib/format';
import type { MessageKey } from '@/shared/i18n/messages';
import { DateFilter, DivisionFilter, FilterBar, FilterSelect } from '../components/FilterBar';
import { PAGE_SIZE, num, type ExpenseRow } from '../lib';

function AddExpense({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const { divisions, settings, divisionById } = useAuth();
  const divisionOptions = useDivisionOptions();
  const blank = { division_id: divisions[0]?.id ?? '', location_id: '', project_id: '', category: settings?.expense_categories[0] ?? '', description: '',
    amount: '', method: 'cash', paid_to: '', expense_date: today() };
  const [f, setF] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const set = (k: keyof typeof f, v: string) => setF(s => ({ ...s, [k]: v }));
  const isConstruction = divisionById(f.division_id)?.code === 'construction';
  const projects = useQuery({
    queryKey: ['projects', 'options', f.division_id],
    enabled: open && isConstruction,
    queryFn: async () => must(await supabase.from('projects').select('id, name').eq('division_id', f.division_id).in('status', ['planning', 'active', 'on_hold']).order('name')) as { id: string; name: string }[],
  });
  const save = useAction(async () => {
    const receipt_path = file ? await uploadFile(file, 'receipts') : null;
    const { error } = await supabase.from('expenses').insert({
      division_id: f.division_id, location_id: f.location_id || null, project_id: f.project_id || null, category: f.category,
      description: f.description.trim(), amount: Number(f.amount), method: f.method, paid_to: f.paid_to.trim() || null, expense_date: f.expense_date, receipt_path,
    });
    if (error) throw error;
  }, { success: t('finance.expenses.saved'), invalidate: [['expenses']], onSuccess: () => { onOpenChange(false); setF(blank); setFile(null); } });
  const submit = () => {
    const e = {
      division_id: f.division_id ? undefined : t('validation.required'),
      category: f.category ? undefined : t('validation.required'),
      description: f.description.trim().length >= 2 ? undefined : t('validation.required'),
      amount: Number(f.amount) > 0 ? undefined : t('validation.positive'),
    };
    setErrors(e);
    if (!hasErrors(e)) save.mutate(undefined);
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={t('finance.expenses.add')}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? t('common.saving') : t('common.save')}</Button>
      </>}>
      <SelectField label={t('common.division')} value={f.division_id} onChange={v => setF(s => ({ ...s, division_id: v, location_id: '', project_id: '' }))} options={divisionOptions} error={errors.division_id} required />
      {isConstruction && (
        <SelectField label={t('finance.expenses.project')} value={f.project_id} onChange={v => set('project_id', v)} placeholder={t('common.optional')}
          options={(projects.data ?? []).map(p => ({ value: p.id, label: p.name }))} />
      )}
      <LocationSelect label={`${t('common.location')} (${t('common.optional')})`} divisionId={f.division_id} value={f.location_id} onChange={v => set('location_id', v)} />
      <SelectField label={t('common.category')} value={f.category} onChange={v => set('category', v)} error={errors.category} required
        options={(settings?.expense_categories ?? []).map(c => ({ value: c, label: c }))} />
      <TextField label={t('common.description')} value={f.description} onChange={v => set('description', v)} error={errors.description} required />
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label={t('common.amount')} value={f.amount} onChange={v => set('amount', v)} error={errors.amount} required />
        <MethodSelect label={t('common.method')} value={f.method} onChange={v => set('method', v)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('finance.expenses.paidTo')} value={f.paid_to} onChange={v => set('paid_to', v)} />
        <TextField label={t('common.date')} type="date" value={f.expense_date} onChange={v => set('expense_date', v)} />
      </div>
      <FormField label={t('finance.expenses.receipt')} hint={t('photo.hint')}>
        {() => <PhotoInput file={file} onFile={setFile} onRemove={() => setFile(null)} />}
      </FormField>
    </FormDialog>
  );
}

/** Expenses per division and category, with receipt photos */
export default function Expenses() {
  const t = useT();
  const { can, settings, divisionById } = useAuth();
  const [page, setPage] = useState(0);
  const [flt, setFlt] = useState({ division: 'all', category: 'all', from: addDays(today(), -29), to: today() });
  const [adding, setAdding] = useState(false);
  const setFilter = (k: keyof typeof flt, v: string) => { setFlt(s => ({ ...s, [k]: v })); setPage(0); };

  const list = useQuery({
    queryKey: ['expenses', 'list', flt, page],
    queryFn: async () => {
      let q = supabase.from('expenses').select('id, number, division_id, location_id, project_id, category, description, amount, method, paid_to, expense_date, receipt_path, project:projects(name), location:locations(name)', { count: 'exact' })
        .gte('expense_date', flt.from).lte('expense_date', flt.to);
      if (flt.division !== 'all') q = q.eq('division_id', flt.division);
      if (flt.category !== 'all') q = q.eq('category', flt.category);
      const res = await q.order('expense_date', { ascending: false }).order('created_at', { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (res.error) throw res.error;
      return { rows: (res.data ?? []) as unknown as ExpenseRow[], count: res.count ?? 0 };
    },
  });
  const byCategory = useQuery({
    queryKey: ['expenses', 'by-category', flt],
    queryFn: async () => {
      let q = supabase.from('expenses').select('category, amount').gte('expense_date', flt.from).lte('expense_date', flt.to);
      if (flt.division !== 'all') q = q.eq('division_id', flt.division);
      if (flt.category !== 'all') q = q.eq('category', flt.category);
      const rows = must(await q.limit(10000)) as { category: string; amount: number }[];
      const m = new Map<string, number>();
      rows.forEach(r => m.set(r.category, (m.get(r.category) ?? 0) + num(r.amount)));
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    },
  });
  const total = (byCategory.data ?? []).reduce((s, [, v]) => s + v, 0);

  const openReceipt = async (path: string) => {
    const url = await signedUrl('receipts', path);
    if (url) window.open(url, '_blank', 'noopener'); else toast.error(errorText(null, t));
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.expenses')} description={t('finance.expenses.subtitle')}
        actions={can('expenses.record') && <Button onClick={() => setAdding(true)} className="gap-2"><Plus className="w-4 h-4" aria-hidden />{t('finance.expenses.add')}</Button>} />
      <FilterBar>
        <DivisionFilter value={flt.division} onChange={v => setFilter('division', v)} />
        <FilterSelect id="f-cat" label={t('common.category')} value={flt.category} onChange={v => setFilter('category', v)}
          options={(settings?.expense_categories ?? []).map(c => ({ value: c, label: c }))} />
        <DateFilter id="f-from" label={t('common.from')} value={flt.from} max={flt.to} onChange={v => v && setFilter('from', v)} />
        <DateFilter id="f-to" label={t('common.to')} value={flt.to} min={flt.from} onChange={v => v && setFilter('to', v)} />
      </FilterBar>
      <Section title={t('finance.expenses.byCategory')} description={t('finance.expenses.total', { amount: formatMoney(total) })}>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
          {(byCategory.data ?? []).map(([c, v]) => (
            <li key={c} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{c}</span><span className="font-semibold tabular-nums">{formatMoney(v)}</span></div>
              <div className="h-1.5 rounded-full bg-muted mt-1 overflow-hidden" aria-hidden><div className="h-full bg-primary rounded-full" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div>
            </li>
          ))}
          {byCategory.data?.length === 0 && <li className="text-sm text-muted-foreground">{t('finance.expenses.empty')}</li>}
        </ul>
      </Section>
      <DataView rows={list.data?.rows} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={e => e.id}
        empty={{ icon: Receipt, title: t('finance.expenses.empty'), text: t('finance.expenses.emptyText'),
          action: can('expenses.record') ? <Button onClick={() => setAdding(true)}>{t('finance.expenses.add')}</Button> : undefined }}
        card={{ primary: e => e.description, secondary: e => `${e.category} · ${formatDate(e.expense_date)}`, aside: e => <span className="font-semibold tabular-nums">{formatMoney(e.amount)}</span> }}
        columns={[
          { key: 'date', header: t('common.date'), cell: e => formatDate(e.expense_date), hideOnCard: true },
          { key: 'desc', header: t('common.description'), cell: e => <span className="font-medium">{e.description}</span>, hideOnCard: true },
          { key: 'cat', header: t('common.category'), cell: e => e.category, hideOnCard: true },
          { key: 'div', header: t('common.division'), cell: e => divisionById(e.division_id)?.short_name ?? '—' },
          { key: 'where', header: t('finance.expenses.where'), cell: e => e.project?.name ?? e.location?.name ?? '—' },
          { key: 'method', header: t('common.method'), cell: e => t(`status.method_${e.method}` as MessageKey) },
          { key: 'receipt', header: t('finance.expenses.receipt'), cell: e => (e.receipt_path
            ? <Button variant="ghost" size="sm" className="h-8 gap-1 px-2" onClick={() => openReceipt(e.receipt_path!)}><Paperclip className="w-4 h-4" aria-hidden />{t('common.view')}</Button>
            : '—') },
          { key: 'amount', header: t('common.amount'), align: 'right', hideOnCard: true, cell: e => <span className="font-semibold">{formatMoney(e.amount)}</span> },
        ]}
        footer={<Pager page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onPage={setPage} />} />
      <AddExpense open={adding} onOpenChange={setAdding} />
    </div>
  );
}
