import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudOff, Minus, Plus, Printer, ScanBarcode, Search, ShoppingCart, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, priceOf, rpc, useDivision, useLocations, type CustomerRow, type ProductRow } from '@/shared/hooks/useData';
import { useCachedQuery } from '@/shared/hooks/useCachedQuery';
import { dropQueued, enqueueSale, flushQueue, useOnline, usePosQueue } from '@/shared/lib/offline';
import { errorText } from '@/shared/lib/errors';
import { formatMoney, formatQty } from '@/shared/lib/format';
import { PageHeader } from '@/shared/components/PageHeader';
import { EmptyState } from '@/shared/components/EmptyState';
import { CustomerPicker, usePaymentMethods } from '@/shared/forms/Pickers';
import { MoneyInput } from '@/shared/forms/MoneyInput';
import { SelectField } from '@/shared/forms/Fields';
import { CameraScanner } from '@/shared/scan/CameraScanner';
import { useScanListener } from '@/shared/scan/useScanListener';
import { scanFeedback } from '@/shared/scan/feedback';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { cn } from '@/shared/lib/utils';

interface CartLine { product: ProductRow; unit: string; factor: number; qty: number; price: number }
interface PayLine { method: string; amount: string }
const SHOP_KEY = 'cse-pos-shop';

/**
 * Point of sale for the Hardware shops: search or scan, cart with units and price levels, customer, discount,
 * split payments and credit. Works offline: products are cached and sales are queued until the connection is back.
 */
export default function Pos() {
  const { t, tc } = useI18n();
  const { settings } = useAuth();
  const { divisionId } = useDivision('hardware');
  const qc = useQueryClient();
  const online = useOnline();
  const queue = usePosQueue();
  const methods = usePaymentMethods();
  const { data: shops = [] } = useLocations(divisionId, ['shop', 'warehouse']);
  const [shop, setShop] = useState(() => { try { return localStorage.getItem(SHOP_KEY) ?? ''; } catch { return ''; } });
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<CustomerRow | null>(null);
  const [discount, setDiscount] = useState('');
  const [pays, setPays] = useState<PayLine[]>([{ method: 'cash', amount: '' }]);
  const [ebm, setEbm] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lastSale, setLastSale] = useState<string | null>(null);
  const [showCart, setShowCart] = useState(false);

  useEffect(() => { if (!shop && shops.length) setShop(shops.find(s => s.type === 'shop')?.id ?? shops[0].id); }, [shops, shop]);
  useEffect(() => { try { if (shop) localStorage.setItem(SHOP_KEY, shop); } catch { /* private mode */ } }, [shop]);

  // The whole catalogue + stock at this shop, cached on the device so the till works offline
  const catalogue = useCachedQuery(['pos', 'catalogue', divisionId, shop], async () => {
    const [prods, stock] = await Promise.all([
      supabase.from('products').select('*, product_prices(price_level, price), product_units(id, unit_code, label, factor, barcode)')
        .eq('division_id', divisionId!).eq('is_active', true).order('name').limit(1000),
      supabase.from('stock_levels').select('product_id, qty').eq('location_id', shop),
    ]);
    const onHand: Record<string, number> = {};
    for (const r of must(stock) as { product_id: string; qty: number }[]) onHand[r.product_id] = (onHand[r.product_id] ?? 0) + Number(r.qty);
    return { products: must(prods) as ProductRow[], onHand };
  }, { enabled: !!divisionId && !!shop, staleTime: 60_000 });
  const products = useMemo(() => catalogue.data?.products ?? [], [catalogue.data]);
  const onHand = catalogue.data?.onHand ?? {};
  const level = customer?.price_level ?? 'retail';

  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = s ? products.filter(p => p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || p.barcode === search.trim()) : products;
    return list.slice(0, 60);
  }, [products, search]);

  const add = useCallback((p: ProductRow, unit = p.base_unit, factor = 1) => {
    const base = priceOf(p, level);
    if (base === null) { toast.error(t('hardware.pos.noPrice', { name: p.name })); return; }
    setCart(c => {
      const i = c.findIndex(l => l.product.id === p.id && l.factor === factor);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { product: p, unit, factor, qty: 1, price: base * factor }];
    });
  }, [level, t]);

  // Prices follow the customer's price level
  useEffect(() => {
    setCart(c => c.map(l => ({ ...l, price: (priceOf(l.product, level) ?? l.price / l.factor) * l.factor })));
  }, [level]);

  const onScan = useCallback((code: string) => {
    const p = products.find(x => x.barcode === code || x.sku === code);
    const pu = !p ? products.flatMap(x => (x.product_units ?? []).map(u => ({ x, u }))).find(z => z.u.barcode === code) : null;
    if (p) { add(p); scanFeedback(true); return; }
    if (pu) { add(pu.x, pu.u.unit_code, Number(pu.u.factor)); scanFeedback(true); return; }
    scanFeedback(false);
    toast.error(t('scan.notFound', { code }));
  }, [products, add, t]);
  useScanListener(onScan, !scanning);

  const subtotal = cart.reduce((s, l) => s + l.qty * l.price, 0);
  const disc = Math.min(Number(discount || 0), subtotal);
  const total = subtotal - disc;
  const paid = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
  const credit = Math.max(0, total - paid);
  const change = Math.max(0, paid - total);
  const discPct = subtotal > 0 ? (disc / subtotal) * 100 : 0;
  const needsApproval = discPct > (settings?.discount_approval_pct ?? 5);

  const reset = () => { setCart([]); setCustomer(null); setDiscount(''); setPays([{ method: 'cash', amount: '' }]); setEbm(''); setShowCart(false); };

  const send = useCallback(async (payload: Record<string, unknown>) => { await rpc('create_sale', { p: payload }); }, []);
  const flush = useCallback(async () => {
    const r = await flushQueue(send);
    if (r.sent) { toast.success(tc('hardware.pos.queueSent', r.sent)); qc.invalidateQueries({ queryKey: ['pos'] }); }
  }, [send, tc, qc]);
  useEffect(() => { if (online && queue.length) flush(); }, [online, queue.length, flush]);

  const complete = async () => {
    if (!cart.length) return;
    if (credit > 0 && !customer) { toast.error(t('hardware.pos.creditNeedsCustomer')); return; }
    // Cash beyond the total is change, not a payment
    let left = total;
    const payments = pays.filter(p => Number(p.amount) > 0).map(p => { const a = Math.min(Number(p.amount), left); left -= a; return { method: p.method, amount: a }; })
      .filter(p => p.amount > 0);
    const payload = {
      division_id: divisionId, location_id: shop, customer_id: customer?.id ?? null, kind: 'pos', price_level: level,
      discount_amount: disc, ebm_receipt_no: ebm || null, client_ref: crypto.randomUUID(), payments,
      lines: cart.map(l => ({ product_id: l.product.id, unit_code: l.unit, factor: l.factor, qty: l.qty, unit_price: l.price })),
    };
    if (!navigator.onLine) { enqueueSale(payload); toast.success(t('hardware.pos.savedOffline')); reset(); return; }
    setBusy(true);
    try {
      const r = await rpc<{ id: string; number: string; status: string }>('create_sale', { p: payload });
      if (r.status === 'pending_approval') toast.info(t('hardware.pos.sentForApproval', { number: r.number }));
      else { toast.success(t('hardware.pos.done', { number: r.number })); setLastSale(r.id); }
      reset();
      qc.invalidateQueries({ queryKey: ['pos'] });
      qc.invalidateQueries({ queryKey: ['dash'] });
    } catch (e) {
      if (/fetch|network/i.test(String((e as Error)?.message))) { enqueueSale(payload); toast.success(t('hardware.pos.savedOffline')); reset(); }
      else toast.error(errorText(e, t));
    } finally { setBusy(false); }
  };

  const cartPanel = (
    <div className="space-y-4">
      <CustomerPicker label={t('common.customer')} value={customer} onChange={setCustomer} allowWalkIn />
      {customer && <p className="text-xs text-muted-foreground -mt-2">{t('hardware.pos.priceLevel', { level: settings?.price_levels.find(l => l.code === level)?.name ?? level })}</p>}
      {cart.length === 0 ? <EmptyState icon={ShoppingCart} title={t('hardware.pos.emptyCart')} text={t('hardware.pos.emptyCartText')} className="py-6" /> : (
        <ul className="divide-y divide-border">
          {cart.map((l, i) => {
            const units = [{ unit_code: l.product.base_unit, factor: 1, label: l.product.base_unit }, ...(l.product.product_units ?? []).map(u => ({ unit_code: u.unit_code, factor: Number(u.factor), label: u.label ?? u.unit_code }))];
            return (
              <li key={`${l.product.id}-${l.factor}`} className="py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium leading-tight">{l.product.name}</p>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={t('common.removeLine')} onClick={() => setCart(c => c.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></Button>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex items-center rounded-lg border border-border">
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={t('hardware.pos.less')} onClick={() => setCart(c => c.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}><Minus className="w-4 h-4" /></Button>
                    <Input type="number" inputMode="decimal" min={0} value={l.qty} aria-label={t('common.qty')} className="h-10 w-16 border-0 text-center tabular-nums"
                      onChange={e => setCart(c => c.map((x, j) => (j === i ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x)))} />
                    <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={t('hardware.pos.more')} onClick={() => setCart(c => c.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x)))}><Plus className="w-4 h-4" /></Button>
                  </div>
                  {units.length > 1 && (
                    <select aria-label={t('common.unit')} className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
                      value={String(l.factor)} onChange={e => {
                        const u = units.find(x => String(x.factor) === e.target.value)!;
                        setCart(c => c.map((x, j) => (j === i ? { ...x, unit: u.unit_code, factor: u.factor, price: (priceOf(x.product, level) ?? 0) * u.factor } : x)));
                      }}>
                      {units.map(u => <option key={u.factor} value={u.factor}>{u.label}</option>)}
                    </select>
                  )}
                  <span className="ml-auto text-sm font-semibold tabular-nums">{formatMoney(l.qty * l.price)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex justify-between text-sm"><span>{t('common.subtotal')}</span><span className="tabular-nums">{formatMoney(subtotal)}</span></div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="pos-disc" className="text-sm">{t('hardware.pos.discount')}</Label>
          <MoneyInput id="pos-disc" value={discount} onChange={setDiscount} className="h-10 w-40" aria-describedby={needsApproval ? 'pos-disc-warn' : undefined} />
        </div>
        {needsApproval && <p id="pos-disc-warn" role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">{t('hardware.pos.discountApproval', { pct: settings?.discount_approval_pct ?? 5 })}</p>}
        <div className="flex justify-between text-lg font-bold"><span>{t('common.total')}</span><span className="tabular-nums">{formatMoney(total)}</span></div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('hardware.pos.payments')}</p>
        {pays.map((p, i) => (
          <div key={i} className="flex gap-2 items-end">
            <SelectField label={<span className="sr-only">{t('common.method')}</span>} className="flex-1" value={p.method} options={methods}
              onChange={v => setPays(ps => ps.map((x, j) => (j === i ? { ...x, method: v } : x)))} />
            <MoneyInput value={p.amount} onChange={v => setPays(ps => ps.map((x, j) => (j === i ? { ...x, amount: v } : x)))} className="h-11 w-36" aria-label={t('common.amount')} />
            {pays.length > 1 && <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.removeLine')} onClick={() => setPays(ps => ps.filter((_, j) => j !== i))}><X className="w-4 h-4" /></Button>}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setPays(ps => ps.map((x, j) => (j === 0 ? { ...x, amount: String(Math.max(0, total - ps.slice(1).reduce((s, y) => s + Number(y.amount || 0), 0))) } : x)))}>{t('hardware.pos.exact')}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setPays(ps => [...ps, { method: 'mtn_momo', amount: '' }])}>{t('hardware.pos.split')}</Button>
        </div>
        {change > 0 && <p className="text-sm font-semibold text-success">{t('hardware.pos.change', { amount: formatMoney(change) })}</p>}
        {credit > 0 && cart.length > 0 && (
          <p className={cn('text-sm font-medium', customer ? 'text-amber-700 dark:text-amber-300' : 'text-destructive')} role={customer ? undefined : 'alert'}>
            {customer ? t('hardware.pos.onAccount', { amount: formatMoney(credit), name: customer.name }) : t('hardware.pos.creditNeedsCustomer')}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pos-ebm" className="text-sm">{t('hardware.pos.ebm')}</Label>
        <Input id="pos-ebm" value={ebm} onChange={e => setEbm(e.target.value)} className="h-11" placeholder={t('common.optional')} />
      </div>
      <Button className="w-full h-14 text-base" disabled={!cart.length || busy || (credit > 0 && !customer)} onClick={complete}>
        {online ? t('hardware.pos.complete', { total: formatMoney(total) }) : t('hardware.pos.completeOffline')}
      </Button>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-20 lg:pb-0">
      <PageHeader title={t('nav.pages.pos')} description={t('hardware.pos.subtitle')}
        actions={
          <div className="flex gap-2 items-end">
            <SelectField label={<span className="sr-only">{t('hardware.pos.shop')}</span>} className="w-56" value={shop} onChange={setShop}
              options={shops.map(s => ({ value: s.id, label: s.name }))} />
            {lastSale && <Button variant="outline" className="h-11" asChild><Link to={`/print/receipt/${lastSale}`}><Printer className="w-4 h-4 mr-2" aria-hidden />{t('hardware.pos.printLast')}</Link></Button>}
          </div>
        } />

      {queue.length > 0 && (
        <Card className="border-warning/40">
          <CardContent className="p-4 space-y-2">
            <p className="font-medium flex items-center gap-2"><CloudOff className="w-4 h-4 text-warning" aria-hidden />{tc('hardware.pos.queued', queue.length)}</p>
            {queue.filter(q => q.error).map(q => (
              <div key={q.client_ref} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-destructive">{errorText({ message: q.error }, t)}</span>
                <Button size="sm" variant="ghost" onClick={() => dropQueued(q.client_ref)}>{t('hardware.pos.discard')}</Button>
              </div>
            ))}
            {online && <Button size="sm" variant="outline" onClick={flush}>{t('banners.sendNow')}</Button>}
          </CardContent>
        </Card>
      )}

      <div className="grid lg:grid-cols-[1fr_400px] gap-4 items-start">
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('hardware.pos.search')} aria-label={t('hardware.pos.search')} className="h-12 pl-9 text-base"
                onKeyDown={e => { if (e.key === 'Enter' && shown.length === 1) { add(shown[0]); setSearch(''); } }} />
            </div>
            <Button variant="outline" className="h-12" onClick={() => setScanning(true)} aria-label={t('scan.button')}><ScanBarcode className="w-5 h-5" /><span className="hidden sm:inline ml-2">{t('scan.button')}</span></Button>
          </div>
          {catalogue.isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
          ) : shown.length === 0 ? <Card><CardContent><EmptyState icon={Search} title={t('common.noResults')} /></CardContent></Card> : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
              {shown.map(p => {
                const qty = onHand[p.id] ?? 0;
                const price = priceOf(p, level);
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => add(p)} disabled={qty <= 0}
                      className="w-full h-full min-h-24 text-left rounded-xl border border-border bg-card p-3 hover:border-primary hover:shadow-md transition outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed">
                      <p className="text-sm font-medium leading-tight line-clamp-2">{p.name}</p>
                      <p className="text-sm font-bold mt-1 tabular-nums">{price !== null ? formatMoney(price) : '—'}</p>
                      <p className={cn('text-xs mt-0.5', qty <= 0 ? 'text-destructive' : qty <= p.reorder_level ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
                        {qty <= 0 ? t('hardware.pos.outOfStock') : t('hardware.pos.left', { qty: formatQty(qty, p.base_unit) })}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Desktop: cart beside the products. Phones: a bar at the bottom opens it. */}
        <Card className="hidden lg:block sticky top-20"><CardContent className="p-4">{cartPanel}</CardContent></Card>
      </div>

      <div className="lg:hidden fixed inset-x-0 bottom-16 z-30 px-3 pb-2">
        <Button className="w-full h-14 text-base shadow-lg justify-between" onClick={() => setShowCart(true)}>
          <span className="flex items-center gap-2"><ShoppingCart className="w-5 h-5" aria-hidden />{tc('common.itemsCount', cart.length)}</span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </Button>
      </div>
      {showCart && (
        <div className="lg:hidden fixed inset-0 z-50 bg-background overflow-y-auto" role="dialog" aria-modal="true" aria-label={t('hardware.pos.cart')}>
          <div className="sticky top-0 flex items-center justify-between border-b border-border bg-card px-4 h-14">
            <p className="font-semibold">{t('hardware.pos.cart')}</p>
            <Button variant="ghost" size="icon" onClick={() => setShowCart(false)} aria-label={t('common.close')}><X className="w-5 h-5" /></Button>
          </div>
          <div className="p-4 pb-10">{cartPanel}</div>
        </div>
      )}
      <CameraScanner open={scanning} onOpenChange={setScanning} onScan={onScan} continuous title={t('scan.cameraTitle')} />
    </div>
  );
}
