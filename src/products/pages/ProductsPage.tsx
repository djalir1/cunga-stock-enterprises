import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, priceOf, type ProductRow } from '@/shared/hooks/useData';
import { usePriceLevels } from '@/shared/forms/Pickers';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { formatMoney, formatQty } from '@/shared/lib/format';
import { ProductDialog } from '../components/ProductDialog';

/** The catalogue of every division the person can see: prices per level, stock, units */
export default function ProductsPage({ fixedDivision }: { fixedDivision?: string }) {
  const t = useT();
  const { can, divisions } = useAuth();
  const levels = usePriceLevels();
  const [params, setParams] = useSearchParams();
  const [div, setDiv] = useState(fixedDivision ?? divisions[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');
  const [editing, setEditing] = useState<ProductRow | null | 'new'>(null);
  const showCost = can('finance.view') || can('products.manage');
  const openId = params.get('id');

  useEffect(() => { if (!div && divisions[0]) setDiv(fixedDivision ?? divisions[0].id); }, [divisions, div, fixedDivision]);

  const q = useQuery({
    queryKey: ['products', 'catalogue', div],
    enabled: !!div,
    queryFn: async () => must(await supabase.from('products').select('*, product_prices(price_level, price), product_units(id, unit_code, label, factor, barcode)')
      .eq('division_id', div).eq('is_active', true).order('category').order('name')) as ProductRow[],
  });
  const stock = useQuery({
    queryKey: ['products', 'stock', div],
    enabled: !!div && can('stock.view'),
    queryFn: async () => new Map((must(await supabase.from('product_stock').select('product_id, on_hand').eq('division_id', div)) as { product_id: string; on_hand: number }[])
      .map(r => [r.product_id, Number(r.on_hand)])),
  });
  // ?id= opens a product (links from search, alerts and dashboards)
  const { data: linked } = useQuery({
    queryKey: ['products', 'one', openId],
    enabled: !!openId,
    queryFn: async () => must(await supabase.from('products').select('*, product_prices(price_level, price), product_units(id, unit_code, label, factor, barcode)').eq('id', openId!).maybeSingle()) as ProductRow | null,
  });
  useEffect(() => { if (linked) { setDiv(linked.division_id); setEditing(linked); } }, [linked]);

  const cats = useMemo(() => Array.from(new Set((q.data ?? []).map(p => p.category))).sort(), [q.data]);
  const s = search.trim().toLowerCase();
  const rows = (q.data ?? []).filter(p => (cat === 'all' || p.category === cat)
    && (!s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || (p.barcode ?? '') === s || (p.brand ?? '').toLowerCase().includes(s)));
  const close = () => { setEditing(null); if (openId) { const n = new URLSearchParams(params); n.delete('id'); setParams(n, { replace: true }); } };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <PageHeader title={t('nav.pages.products')} description={t('products.subtitle')}
        actions={can('products.manage') && <Button onClick={() => setEditing('new')}><Plus className="w-4 h-4 mr-2" />{t('products.new')}</Button>} />
      <div className="flex flex-col sm:flex-row gap-2">
        {!fixedDivision && divisions.length > 1 && (
          <Select value={div} onValueChange={v => { setDiv(v); setCat('all'); }}>
            <SelectTrigger className="h-11 sm:w-60" aria-label={t('common.division')}><SelectValue /></SelectTrigger>
            <SelectContent>{divisions.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Input className="h-11 sm:max-w-xs" placeholder={t('products.searchPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} aria-label={t('common.search')} />
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="h-11 sm:w-52" aria-label={t('common.category')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('products.allCategories')}</SelectItem>
            {cats.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <DataView rows={q.isLoading ? undefined : rows} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={p => p.id} onRowClick={p => setEditing(p)}
        empty={{ icon: Boxes, title: t('products.empty'), text: t('products.emptyText') }}
        card={{ primary: p => p.name, secondary: p => [p.sku, p.category, p.pack_size].filter(Boolean).join(' · '),
          aside: p => <span className="font-semibold tabular-nums">{formatMoney(priceOf(p, 'retail'))}</span> }}
        columns={[
          { key: 'n', header: t('common.product'), hideOnCard: true, cell: p => <div><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.sku}{p.brand ? ` · ${p.brand}` : ''}</p></div> },
          { key: 'c', header: t('common.category'), hideOnCard: true, cell: p => p.category },
          ...levels.map(l => ({ key: `p-${l.value}`, header: l.label, align: 'right' as const, hideOnCard: l.value === 'retail',
            cell: (p: ProductRow) => formatMoney(p.product_prices?.find(x => x.price_level === l.value)?.price) })),
          ...(showCost ? [{ key: 'cost', header: t('common.cost'), align: 'right' as const, cell: (p: ProductRow) => formatMoney(p.cost_price) }] : []),
          ...(can('stock.view') ? [{ key: 's', header: t('products.inStock'), align: 'right' as const, cell: (p: ProductRow) => {
            const q2 = stock.data?.get(p.id) ?? 0;
            return <span className="inline-flex items-center gap-2">{formatQty(q2, p.base_unit)}
              {p.reorder_level > 0 && q2 <= 0 ? <Pill tone="problem" icon={null}>{t('stock.out')}</Pill> : p.reorder_level > 0 && q2 <= p.reorder_level ? <Pill tone="watch" icon={null}>{t('stock.low')}</Pill> : null}</span>;
          } }] : []),
        ]} />
      {editing && <ProductDialog product={editing === 'new' ? null : editing} divisionId={div} onClose={close} />}
    </div>
  );
}
