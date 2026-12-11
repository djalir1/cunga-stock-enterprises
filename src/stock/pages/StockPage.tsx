import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Boxes, Download, FileText, History, MoreHorizontal, PackageMinus, Plus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';
import { ProductDialog } from '@/products/components/ProductDialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, useDivision, useLocations } from '@/shared/hooks/useData';
import { useCachedQuery } from '@/shared/hooks/useCachedQuery';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Switch } from '@/shared/ui/switch';
import { Label } from '@/shared/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { exportExcel, exportPdf } from '@/shared/lib/export';
import { formatDateTime, formatMoney, formatQty } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';
import type { MessageKey } from '@/shared/i18n/messages';
import { TransferDialog } from '../components/TransferDialog';
import { WriteoffDialog } from '../components/WriteoffDialog';
import { CountsTab } from '../components/CountsTab';

interface ProductStock { product_id: string; sku: string; name: string; category: string; brand: string | null; pack_size: string | null; base_unit: string; reorder_level: number; cost_price: number; on_hand: number; value: number; is_out: boolean; is_low: boolean }
interface Level { location_id: string; product_id: string; grade: string | null; batch_no: string | null; qty: number; value: number; last_movement_at: string }
interface Move { id: string; occurred_at: string; product_id: string; location_id: string; qty: number; movement_type: string; grade: string | null; batch_no: string | null; note: string | null }

/** Kilograms read as tonnes and 50 kg bags for commodities */
function kgHint(qty: number, unit: string) {
  if (unit !== 'kg' || Math.abs(qty) < 1000) return null;
  return `${formatQty(qty / 1000)} t · ${formatQty(Math.floor(qty / 50))} × 50 kg`;
}

/** Stock of one division: by product, by location / grade / batch, movements and counts */
export function StockPage({ division }: { division: DivisionCode }) {
  const { t } = useI18n();
  const { can, settings } = useAuth();
  const { division: div, divisionId } = useDivision(division);
  const { data: locs = [] } = useLocations(divisionId);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [loc, setLoc] = useState('all');
  const [transfer, setTransfer] = useState(false);
  const [writeoff, setWriteoff] = useState(false);
  const [adding, setAdding] = useState(false);
  const showValue = can('finance.view') || can('products.manage');

  const products = useCachedQuery(['stock', 'products', divisionId], async () =>
    must(await supabase.from('product_stock').select('*').eq('division_id', divisionId!).order('name')) as ProductStock[], { enabled: !!divisionId });
  const levels = useQuery({
    queryKey: ['stock', 'levels', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('stock_levels').select('*').eq('division_id', divisionId!)) as Level[],
  });
  const moves = useQuery({
    queryKey: ['stock', 'moves', divisionId, loc],
    enabled: !!divisionId,
    queryFn: async () => {
      let q = supabase.from('stock_movements').select('id, occurred_at, product_id, location_id, qty, movement_type, grade, batch_no, note')
        .eq('division_id', divisionId!).order('occurred_at', { ascending: false }).limit(200);
      if (loc !== 'all') q = q.eq('location_id', loc);
      return must(await q) as Move[];
    },
  });

  const byId = useMemo(() => new Map((products.data ?? []).map(p => [p.product_id, p])), [products.data]);
  const locName = (id: string) => locs.find(l => l.id === id)?.name ?? '—';
  const s = search.trim().toLowerCase();
  const match = (p?: ProductStock) => !!p && (!s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || (p.brand ?? '').toLowerCase().includes(s));

  // At one location the "by product" list shows that location's quantity
  const atLoc = useMemo(() => {
    const m = new Map<string, number>();
    (levels.data ?? []).filter(l => l.location_id === loc).forEach(l => m.set(l.product_id, (m.get(l.product_id) ?? 0) + Number(l.qty)));
    return m;
  }, [levels.data, loc]);
  const productRows = (products.data ?? [])
    .filter(p => match(p) && (!lowOnly || ((p.is_low || p.is_out) && p.reorder_level > 0)))
    .filter(p => loc === 'all' || atLoc.has(p.product_id))
    .sort((a, b) => division === 'industrial' ? `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`) : 0);
  const qtyOf = (p: ProductStock) => (loc === 'all' ? Number(p.on_hand) : atLoc.get(p.product_id) ?? 0);
  const levelRows = (levels.data ?? []).filter(l => (loc === 'all' || l.location_id === loc) && match(byId.get(l.product_id)))
    .sort((a, b) => (byId.get(a.product_id)?.name ?? '').localeCompare(byId.get(b.product_id)?.name ?? '') || (a.grade ?? '').localeCompare(b.grade ?? ''));
  const totalValue = productRows.reduce((sum, p) => sum + qtyOf(p) * Number(p.cost_price), 0);

  if (!div) return <NotAllowed />;

  const doExport = (kind: 'pdf' | 'xlsx') => {
    const o = {
      title: t('stock.exportTitle', { division: div.name }), subtitle: loc === 'all' ? t('stock.allLocations') : locName(loc),
      fileName: `stock-${division}`, company: settings?.company_name, rows: productRows,
      columns: [
        { header: 'SKU', value: (p: ProductStock) => p.sku }, { header: t('common.product'), value: (p: ProductStock) => p.name },
        { header: t('common.category'), value: (p: ProductStock) => p.category },
        { header: t('stock.onHand'), value: (p: ProductStock) => qtyOf(p), numeric: true }, { header: t('common.unit'), value: (p: ProductStock) => p.base_unit },
        { header: t('stock.reorderLevel'), value: (p: ProductStock) => p.reorder_level, numeric: true },
        ...(showValue ? [{ header: t('common.value'), value: (p: ProductStock) => Math.round(qtyOf(p) * Number(p.cost_price)), numeric: true }] : []),
      ],
      summary: showValue ? [[t('stock.totalValue'), formatMoney(totalValue)] as [string, string]] : undefined,
    };
    return kind === 'pdf' ? exportPdf(o) : exportExcel(o);
  };

  const pill = (p: ProductStock) => p.is_out && p.reorder_level > 0 ? <Pill tone="problem">{t('stock.out')}</Pill>
    : p.is_low && p.reorder_level > 0 ? <Pill tone="watch">{t('stock.low')}</Pill> : <Pill tone="good">{t('stock.ok')}</Pill>;

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <PageHeader title={t(`nav.pages.${division}Stock` as MessageKey)} description={showValue ? t('stock.subtitleValue', { value: formatMoney(totalValue) }) : t('stock.subtitle')}
        actions={<>
          {can('products.manage') && <Button onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('products.new')}</Button>}
          {can('stock.transfer') && <Button variant="outline" onClick={() => setTransfer(true)}><ArrowLeftRight className="w-4 h-4 mr-2" aria-hidden />{t('stock.transfer.button')}</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t('common.more')}><MoreHorizontal className="w-4 h-4" aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {can('stock.adjust') && <DropdownMenuItem onSelect={() => setWriteoff(true)}><PackageMinus className="w-4 h-4 mr-2" aria-hidden />{t('stock.writeoff.button')}</DropdownMenuItem>}
              {division === 'hardware' && <DropdownMenuItem asChild><Link to="/hardware/transfers"><History className="w-4 h-4 mr-2" aria-hidden />{t('nav.pages.transfers')}</Link></DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => doExport('xlsx')}><Download className="w-4 h-4 mr-2" aria-hidden />{t('common.exportExcel')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => doExport('pdf')}><FileText className="w-4 h-4 mr-2" aria-hidden />{t('common.exportPdf')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>} />

      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <Input placeholder={t('stock.searchPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} className="h-11 sm:max-w-xs" aria-label={t('common.search')} />
        <Select value={loc} onValueChange={setLoc}>
          <SelectTrigger className="h-11 sm:w-64" aria-label={t('common.location')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('stock.allLocations')}</SelectItem>
            {locs.map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 sm:ml-2">
          <Switch id="low-only" checked={lowOnly} onCheckedChange={setLowOnly} />
          <Label htmlFor="low-only">{t('stock.lowOnly')}</Label>
        </div>
      </div>

      <Tabs defaultValue="products">
        <TabsList className="grid grid-cols-4 w-full sm:w-auto sm:inline-grid">
          <TabsTrigger value="products">{t('stock.tabs.products')}</TabsTrigger>
          <TabsTrigger value="levels">{division === 'trading' ? t('stock.tabs.gradesBatches') : t('stock.tabs.locations')}</TabsTrigger>
          <TabsTrigger value="moves">{t('stock.tabs.movements')}</TabsTrigger>
          <TabsTrigger value="counts">{t('stock.tabs.counts')}</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="mt-3">
          <DataView rows={products.isLoading ? undefined : productRows} loading={products.isLoading} error={products.error} onRetry={() => products.refetch()}
            rowKey={p => p.product_id}
            empty={{ icon: Boxes, title: t('stock.empty'), text: t('stock.emptyText') }}
            card={{ primary: p => p.name, secondary: p => [p.sku, p.brand, p.pack_size].filter(Boolean).join(' · '), aside: p => pill(p) }}
            columns={[
              { key: 'name', header: t('common.product'), hideOnCard: true, cell: p => <div><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.sku}</p></div> },
              ...(division === 'industrial' ? [{ key: 'brand', header: t('stock.brandPack'), hideOnCard: true, cell: (p: ProductStock) => `${p.brand ?? ''} ${p.pack_size ?? ''}` }] : []),
              { key: 'cat', header: t('common.category'), hideOnCard: true, cell: p => p.category },
              { key: 'qty', header: t('stock.onHand'), align: 'right', cell: p => <div><span className="font-semibold">{formatQty(qtyOf(p), p.base_unit)}</span>
                {kgHint(qtyOf(p), p.base_unit) && <p className="text-xs text-muted-foreground">{kgHint(qtyOf(p), p.base_unit)}</p>}</div> },
              { key: 'reorder', header: t('stock.reorderLevel'), align: 'right', cell: p => formatQty(p.reorder_level, p.base_unit) },
              ...(showValue ? [{ key: 'value', header: t('common.value'), align: 'right' as const, cell: (p: ProductStock) => formatMoney(qtyOf(p) * Number(p.cost_price)) }] : []),
              { key: 'st', header: t('common.status'), hideOnCard: true, cell: p => pill(p) },
            ]} />
        </TabsContent>

        <TabsContent value="levels" className="mt-3">
          <DataView rows={levels.isLoading ? undefined : levelRows} loading={levels.isLoading} error={levels.error} onRetry={() => levels.refetch()}
            rowKey={l => `${l.location_id}-${l.product_id}-${l.grade}-${l.batch_no}`}
            empty={{ icon: Boxes, title: t('stock.empty') }}
            card={{ primary: l => byId.get(l.product_id)?.name ?? '—', secondary: l => locName(l.location_id),
              aside: l => <span className="font-semibold tabular-nums">{formatQty(l.qty, byId.get(l.product_id)?.base_unit)}</span> }}
            columns={[
              { key: 'p', header: t('common.product'), hideOnCard: true, cell: l => <span className="font-medium">{byId.get(l.product_id)?.name}</span> },
              { key: 'l', header: t('common.location'), hideOnCard: true, cell: l => locName(l.location_id) },
              { key: 'g', header: t('common.grade'), cell: l => l.grade ?? '—' },
              { key: 'b', header: t('common.batch'), cell: l => l.batch_no ?? '—' },
              { key: 'q', header: t('stock.onHand'), align: 'right', hideOnCard: true, cell: l => <div>{formatQty(l.qty, byId.get(l.product_id)?.base_unit)}
                {kgHint(Number(l.qty), byId.get(l.product_id)?.base_unit ?? '') && <p className="text-xs text-muted-foreground">{kgHint(Number(l.qty), byId.get(l.product_id)?.base_unit ?? '')}</p>}</div> },
              ...(showValue ? [{ key: 'v', header: t('common.value'), align: 'right' as const, cell: (l: Level) => formatMoney(l.value) }] : []),
            ]} />
        </TabsContent>

        <TabsContent value="moves" className="mt-3">
          <DataView rows={moves.data?.filter(m => match(byId.get(m.product_id)) || !byId.get(m.product_id))} loading={moves.isLoading} error={moves.error} onRetry={() => moves.refetch()}
            rowKey={m => m.id}
            empty={{ icon: History, title: t('stock.noMovements') }}
            card={{ primary: m => byId.get(m.product_id)?.name ?? '—', secondary: m => `${t(`status.move_${m.movement_type}` as MessageKey)} · ${locName(m.location_id)} · ${formatDateTime(m.occurred_at)}`,
              aside: m => <span className={Number(m.qty) < 0 ? 'text-destructive font-semibold tabular-nums' : 'text-green-700 dark:text-green-400 font-semibold tabular-nums'}>
                {Number(m.qty) > 0 ? '+' : ''}{formatQty(m.qty, byId.get(m.product_id)?.base_unit)}</span> }}
            columns={[
              { key: 'w', header: t('common.when'), hideOnCard: true, cell: m => formatDateTime(m.occurred_at) },
              { key: 'p', header: t('common.product'), hideOnCard: true, cell: m => byId.get(m.product_id)?.name ?? '—' },
              { key: 't', header: t('common.type'), hideOnCard: true, cell: m => t(`status.move_${m.movement_type}` as MessageKey) },
              { key: 'l', header: t('common.location'), hideOnCard: true, cell: m => locName(m.location_id) },
              { key: 'r', header: t('common.reference'), cell: m => m.note ?? m.batch_no ?? '—' },
              { key: 'q', header: t('common.qty'), align: 'right', hideOnCard: true, cell: m => <span className={Number(m.qty) < 0 ? 'text-destructive' : ''}>{Number(m.qty) > 0 ? '+' : ''}{formatQty(m.qty)}</span> },
            ]} />
        </TabsContent>

        <TabsContent value="counts" className="mt-3"><CountsTab divisionId={divisionId} /></TabsContent>
      </Tabs>

      <TransferDialog open={transfer} onOpenChange={setTransfer} divisionId={divisionId} defaultFrom={loc !== 'all' ? loc : undefined} />
      <WriteoffDialog open={writeoff} onOpenChange={setWriteoff} divisionId={divisionId} />
      {adding && <ProductDialog product={null} divisionId={divisionId} onClose={() => setAdding(false)} />}
    </div>
  );
}

export const HardwareStock = () => <StockPage division="hardware" />;
export const TradingStock = () => <StockPage division="trading" />;
export const IndustrialStock = () => <StockPage division="industrial" />;
