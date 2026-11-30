import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { errorText } from '@/shared/lib/errors';
import type { DivisionCode } from '@/shared/lib/types';

/** Calls an RPC and throws its error (so React Query / try-catch see it) */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Throws a Supabase error, returns the data */
export function must<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/** The division of a page (by code) and its id */
export function useDivision(code: DivisionCode) {
  const { divisionByCode } = useAuth();
  const division = divisionByCode(code);
  return { division, divisionId: division?.id };
}

/**
 * A write with the usual feedback: success toast, plain-language error toast, and refresh of the given lists.
 * Usage: const save = useAction(fn, { success: t('common.saved'), invalidate: [['customers']] }); save.mutate(args)
 */
export function useAction<A, R = unknown>(fn: (args: A) => Promise<R>, opts: {
  success?: string | ((r: R) => string);
  invalidate?: QueryKey[];
  onSuccess?: (r: R, args: A) => void;
} = {}) {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, args) => {
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      (opts.invalidate ?? []).forEach(k => qc.invalidateQueries({ queryKey: k }));
      qc.invalidateQueries({ queryKey: ['dash'] });
      opts.onSuccess?.(r, args);
    },
    onError: err => { toast.error(errorText(err, t)); },
  });
}

export interface LocationRow { id: string; division_id: string | null; code: string; name: string; type: 'office' | 'shop' | 'warehouse' | 'site' | 'plant'; address: string | null; is_active: boolean }

export function useLocations(divisionId?: string | null, types?: LocationRow['type'][]) {
  return useQuery({
    queryKey: ['locations', divisionId ?? 'all', types?.join(',') ?? ''],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      let q = supabase.from('locations').select('*').eq('is_active', true).order('name');
      if (divisionId) q = q.eq('division_id', divisionId);
      if (types?.length) q = q.in('type', types);
      return must(await q) as LocationRow[];
    },
  });
}

export interface CustomerRow {
  id: string; name: string; kind: string; phone: string | null; email: string | null; tin: string | null; address: string | null;
  price_level: string; credit_limit: number; payment_terms_days: number; notes: string | null; is_active: boolean;
}

export function useCustomers(search = '', kinds?: string[]) {
  return useQuery({
    queryKey: ['customers', 'list', search, kinds?.join(',') ?? ''],
    staleTime: 60_000,
    queryFn: async () => {
      let q = supabase.from('customers').select('*').eq('is_active', true).order('name').limit(50);
      if (search.trim()) q = q.or(`name.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%`);
      if (kinds?.length) q = q.in('kind', kinds);
      return must(await q) as CustomerRow[];
    },
  });
}

export interface SupplierRow { id: string; name: string; kind: string; country: string; currency: string; phone: string | null; email: string | null; tin: string | null; address: string | null; notes: string | null; is_active: boolean }

export function useSuppliers() {
  return useQuery({
    queryKey: ['suppliers', 'all'],
    staleTime: 5 * 60_000,
    queryFn: async () => must(await supabase.from('suppliers').select('*').eq('is_active', true).order('name')) as SupplierRow[],
  });
}

export interface ProductRow {
  id: string; division_id: string; sku: string; barcode: string | null; name: string; category: string; brand: string | null;
  pack_size: string | null; base_unit: string; cost_price: number; vat_applicable: boolean; reorder_level: number;
  track_grades: boolean; track_batches: boolean; image_path: string | null; description: string | null; is_active: boolean;
  product_prices?: { price_level: string; price: number }[];
  product_units?: { id: string; unit_code: string; label: string | null; factor: number; barcode: string | null }[];
}

/** Products of a division with prices and selling units (search by name, SKU or barcode) */
export function useProducts(divisionId: string | undefined, search = '', opts: { limit?: number; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['products', divisionId, search, opts.limit ?? 50],
    enabled: !!divisionId && (opts.enabled ?? true),
    staleTime: 60_000,
    queryFn: async () => {
      let q = supabase.from('products').select('*, product_prices(price_level, price), product_units(id, unit_code, label, factor, barcode)')
        .eq('division_id', divisionId!).eq('is_active', true).order('name').limit(opts.limit ?? 50);
      const s = search.trim();
      if (s) q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%,barcode.eq.${s}`);
      return must(await q) as ProductRow[];
    },
  });
}

/** On hand per product at one location (or every location of the division) */
export function useStockAt(divisionId: string | undefined, locationId?: string | null) {
  return useQuery({
    queryKey: ['stock-levels', divisionId, locationId ?? 'all'],
    enabled: !!divisionId,
    staleTime: 30_000,
    queryFn: async () => {
      let q = supabase.from('stock_levels').select('product_id, location_id, grade, batch_no, qty, value').eq('division_id', divisionId!);
      if (locationId) q = q.eq('location_id', locationId);
      const rows = must(await q) as { product_id: string; location_id: string; grade: string | null; batch_no: string | null; qty: number; value: number }[];
      const byProduct = new Map<string, number>();
      rows.forEach(r => byProduct.set(r.product_id, (byProduct.get(r.product_id) ?? 0) + Number(r.qty)));
      return { rows, byProduct };
    },
  });
}

/** Price of a product at a level (per base unit), falling back to retail */
export function priceOf(p: Pick<ProductRow, 'product_prices'>, level: string): number | null {
  const prices = p.product_prices ?? [];
  return prices.find(x => x.price_level === level)?.price ?? prices.find(x => x.price_level === 'retail')?.price ?? null;
}
