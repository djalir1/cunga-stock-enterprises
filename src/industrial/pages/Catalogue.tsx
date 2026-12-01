import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Droplets } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { priceOf, useDivision, useProducts, useStockAt } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { EmptyState } from '@/shared/components/EmptyState';
import { ErrorState, ListSkeleton } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { formatMoney, formatQty } from '@/shared/lib/format';

/** Cooking oil by brand × pack size: prices per level, carton size and stock */
export default function Catalogue() {
  const t = useT();
  const { settings, can } = useAuth();
  const { divisionId } = useDivision('industrial');
  const products = useProducts(divisionId, '', { limit: 300 });
  const stock = useStockAt(divisionId);
  const levels = settings?.price_levels ?? [];
  const brands = useMemo(() => {
    const m = new Map<string, NonNullable<typeof products.data>>();
    for (const p of products.data ?? []) m.set(p.brand ?? p.category, [...(m.get(p.brand ?? p.category) ?? []), p]);
    // pack sizes in order: 1 L, 3 L, 5 L, 20 L, bulk
    const size = (s: string | null) => { const n = parseFloat(s ?? ''); return Number.isNaN(n) ? 9999 : n; };
    return [...m.entries()].map(([b, ps]) => [b, ps.sort((a, c) => size(a.pack_size) - size(c.pack_size))] as const);
  }, [products.data]);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.catalogue')} description={t('industrial.catalogue.subtitle')} />
      {products.error ? <ErrorState error={products.error} onRetry={() => products.refetch()} />
        : products.isLoading ? <Card><CardContent className="p-0"><ListSkeleton /></CardContent></Card>
        : brands.length === 0 ? <Card><CardContent><EmptyState icon={Droplets} title={t('industrial.catalogue.empty')} /></CardContent></Card>
        : brands.map(([brand, ps]) => (
          <Card key={brand}>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Droplets className="w-4 h-4 text-primary" aria-hidden />{brand}</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {ps.map(p => {
                const qty = stock.data?.byProduct.get(p.id) ?? 0;
                const carton = (p.product_units ?? []).find(u => u.unit_code === 'carton' || u.unit_code === 'l');
                const body = (
                  <div className="rounded-xl border border-border p-3 h-full hover:border-primary transition-colors">
                    <p className="text-lg font-bold">{p.pack_size ?? p.name}</p>
                    {carton && <p className="text-xs text-muted-foreground">{carton.label}</p>}
                    <dl className="mt-2 space-y-0.5 text-sm">
                      {levels.map(l => (
                        <div key={l.code} className="flex justify-between gap-2"><dt className="text-muted-foreground truncate">{l.name}</dt><dd className="tabular-nums font-medium">{formatMoney(priceOf(p, l.code))}</dd></div>
                      ))}
                    </dl>
                    <div className="mt-2">
                      {qty <= 0 ? <Pill tone="problem">{t('industrial.catalogue.out')}</Pill>
                        : qty <= p.reorder_level ? <Pill tone="watch">{formatQty(qty, p.base_unit)}</Pill>
                        : <Pill tone="good">{formatQty(qty, p.base_unit)}</Pill>}
                    </div>
                  </div>
                );
                return can('products.manage')
                  ? <Link key={p.id} to={`/products?id=${p.id}`} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link>
                  : <div key={p.id}>{body}</div>;
              })}
            </CardContent>
          </Card>
        ))}
    </div>
  );
}
