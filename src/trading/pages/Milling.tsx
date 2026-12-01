import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Factory, Plus, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction, useDivision, useLocations, useProducts } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { KpiCard } from '@/shared/components/KpiCard';
import { FormDialog } from '@/shared/forms/FormDialog';
import { NumberField, SelectField, TextField } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { addDays, formatDate, formatMoney, formatPct, formatQty, today } from '@/shared/lib/format';

interface Run {
  id: string; number: string; run_date: string; input_qty: number; input_cost: number; output_qty: number; main_output_qty: number; loss_qty: number; yield_pct: number;
  notes: string | null; locations: { name: string } | null; input: { name: string } | null;
  milling_outputs: { qty: number; is_main: boolean; unit_cost: number; products: { name: string } | null }[];
}
interface Out { product_id: string; qty: string; is_main: boolean }

/** Maize milling at the Kayonza plant: grain in → Kawunga flour + by-products out, yield and losses */
export default function Milling() {
  const t = useT();
  const { can } = useAuth();
  const { divisionId } = useDivision('trading');
  const { data: plants = [] } = useLocations(divisionId, ['plant', 'warehouse']);
  const { data: products = [] } = useProducts(divisionId, '', { limit: 200 });
  const [open, setOpen] = useState(false);
  const runs = useQuery({
    queryKey: ['milling', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('milling_runs')
      .select('*, locations(name), input:products!milling_runs_input_product_id_fkey(name), milling_outputs(qty, is_main, unit_cost, products(name))')
      .eq('division_id', divisionId!).order('run_date', { ascending: false }).limit(200)) as unknown as Run[],
  });
  const last30 = useMemo(() => (runs.data ?? []).filter(r => r.run_date >= addDays(today(), -29)), [runs.data]);
  const sum = (k: keyof Run) => last30.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const inKg = sum('input_qty');

  // form
  const maize = products.find(p => p.sku === 'TR-MAIZE') ?? products.find(p => /maize grain/i.test(p.name));
  const [f, setF] = useState({ location_id: '', run_date: today(), input_product_id: '', input_qty: '', notes: '' });
  const [outs, setOuts] = useState<Out[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const start = () => {
    const flour = products.find(p => /kawunga|flour/i.test(p.name));
    const bran = products.find(p => /bran/i.test(p.name));
    setF({ location_id: plants.find(p => p.type === 'plant')?.id ?? '', run_date: today(), input_product_id: maize?.id ?? '', input_qty: '', notes: '' });
    setOuts([{ product_id: flour?.id ?? '', qty: '', is_main: true }, { product_id: bran?.id ?? '', qty: '', is_main: false }]);
    setErr(null); setOpen(true);
  };
  const outTotal = outs.reduce((s, o) => s + Number(o.qty || 0), 0);
  const mainTotal = outs.filter(o => o.is_main).reduce((s, o) => s + Number(o.qty || 0), 0);
  const input = Number(f.input_qty || 0);
  const save = useAction(() => rpc<{ number: string; yield_pct: number }>('record_milling', { p: {
    ...f, input_qty: input, outputs: outs.filter(o => o.product_id && Number(o.qty) > 0).map(o => ({ ...o, qty: Number(o.qty) })) } }),
    { success: r => t('trading.milling.saved', { number: r.number, pct: formatPct(r.yield_pct) }), invalidate: [['milling'], ['stock-levels']], onSuccess: () => setOpen(false) });
  const submit = () => {
    if (!f.location_id || !f.input_product_id || input <= 0) { setErr(t('trading.milling.inputRequired')); return; }
    if (outTotal <= 0) { setErr(t('trading.milling.outputRequired')); return; }
    if (outTotal > input) { setErr(t('trading.milling.tooMuch')); return; }
    setErr(null); save.mutate(undefined);
  };
  const opts = products.map(p => ({ value: p.id, label: p.name }));

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.milling')} description={t('trading.milling.subtitle')}
        actions={can('milling.record') && <Button onClick={start}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('trading.milling.new')}</Button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title={t('trading.milling.kpiInput')} value={formatQty(inKg, 'kg')} loading={runs.isLoading} hint={t('trading.milling.last30')} />
        <KpiCard title={t('trading.milling.kpiFlour')} value={formatQty(sum('main_output_qty'), 'kg')} loading={runs.isLoading} />
        <KpiCard title={t('trading.milling.kpiYield')} value={formatPct(inKg ? (sum('main_output_qty') / inKg) * 100 : null)} loading={runs.isLoading} />
        <KpiCard title={t('trading.milling.kpiLoss')} value={formatPct(inKg ? (sum('loss_qty') / inKg) * 100 : null)} loading={runs.isLoading} hint={formatQty(sum('loss_qty'), 'kg')} />
      </div>
      <DataView rows={runs.data} loading={runs.isLoading} error={runs.error} onRetry={() => runs.refetch()} rowKey={r => r.id}
        empty={{ icon: Factory, title: t('trading.milling.empty'), text: t('trading.milling.emptyText') }}
        card={{ primary: r => `${r.number} · ${formatDate(r.run_date)}`, secondary: r => r.locations?.name, aside: r => <span className="font-semibold">{formatPct(r.yield_pct)}</span> }}
        columns={[
          { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
          { key: 'd', header: t('common.date'), hideOnCard: true, cell: r => formatDate(r.run_date) },
          { key: 'in', header: t('trading.milling.input'), cell: r => `${formatQty(r.input_qty, 'kg')} ${r.input?.name ?? ''}` },
          { key: 'out', header: t('trading.milling.outputs'), cell: r => r.milling_outputs.map(o => `${o.products?.name}: ${formatQty(o.qty, 'kg')}`).join(' · ') },
          { key: 'y', header: t('trading.milling.yield'), align: 'right', hideOnCard: true, cell: r => formatPct(r.yield_pct) },
          { key: 'l', header: t('trading.milling.loss'), align: 'right', cell: r => formatQty(r.loss_qty, 'kg') },
          { key: 'c', header: t('trading.milling.costPerKg'), align: 'right', cell: r => formatMoney(r.milling_outputs[0]?.unit_cost) },
        ]} />

      <FormDialog open={open} onOpenChange={setOpen} title={t('trading.milling.new')} description={t('trading.milling.newText')} className="sm:max-w-xl"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button><Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button></>}>
        <div className="grid sm:grid-cols-2 gap-3">
          <SelectField label={t('trading.milling.plant')} value={f.location_id} onChange={v => setF({ ...f, location_id: v })} options={plants.map(p => ({ value: p.id, label: p.name }))} required />
          <TextField label={t('common.date')} type="date" value={f.run_date} onChange={v => setF({ ...f, run_date: v })} />
          <SelectField label={t('trading.milling.input')} value={f.input_product_id} onChange={v => setF({ ...f, input_product_id: v })} options={opts} required />
          <NumberField label={t('trading.milling.inputKg')} value={f.input_qty} onChange={v => setF({ ...f, input_qty: v })} suffix="kg" required />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('trading.milling.outputs')}</p>
          {outs.map((o, i) => (
            <div key={i} className="grid grid-cols-[1fr_120px_auto_auto] gap-2 items-end">
              <SelectField label={<span className="sr-only">{t('common.product')}</span>} value={o.product_id} options={opts} onChange={v => setOuts(os => os.map((x, j) => (j === i ? { ...x, product_id: v } : x)))} />
              <NumberField label={<span className="sr-only">{t('common.qty')}</span>} value={o.qty} suffix="kg" onChange={v => setOuts(os => os.map((x, j) => (j === i ? { ...x, qty: v } : x)))} />
              <label className="flex items-center gap-1.5 h-11 text-sm"><Checkbox checked={o.is_main} onCheckedChange={c => setOuts(os => os.map((x, j) => (j === i ? { ...x, is_main: !!c } : x)))} />{t('trading.milling.main')}</label>
              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.removeLine')} onClick={() => setOuts(os => os.filter((_, j) => j !== i))}><X className="w-4 h-4" /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setOuts(os => [...os, { product_id: '', qty: '', is_main: false }])}><Plus className="w-4 h-4 mr-1" aria-hidden />{t('common.addLine')}</Button>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 grid grid-cols-3 gap-2 text-sm">
          <div><p className="text-xs text-muted-foreground">{t('trading.milling.yield')}</p><p className="font-semibold">{formatPct(input ? (mainTotal / input) * 100 : null)}</p></div>
          <div><p className="text-xs text-muted-foreground">{t('trading.milling.outputs')}</p><p className="font-semibold">{formatQty(outTotal, 'kg')}</p></div>
          <div><p className="text-xs text-muted-foreground">{t('trading.milling.loss')}</p><p className="font-semibold">{formatQty(Math.max(0, input - outTotal), 'kg')}</p></div>
        </div>
        <TextField label={t('common.notes')} value={f.notes} onChange={v => setF({ ...f, notes: v })} />
        {err && <p role="alert" className="text-sm font-medium text-destructive">{err}</p>}
      </FormDialog>
    </div>
  );
}
