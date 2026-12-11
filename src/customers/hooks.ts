import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { must } from '@/shared/hooks/useData';

export interface BalanceRow {
  customer_id: string; division_id: string; customer_name: string; kind: string; phone: string | null; credit_limit: number;
  balance: number; overdue: number; oldest_overdue_date: string | null; age_0_30: number; age_31_60: number; age_61_90: number; age_90_plus: number;
}

/** What customers owe, per division (customer_balances view; RLS limits it to the divisions you see) */
export function useBalances(divisionId?: string) {
  return useQuery({
    queryKey: ['customers', 'balances', divisionId ?? 'all'],
    queryFn: async () => {
      let q = supabase.from('customer_balances').select('*');
      if (divisionId) q = q.eq('division_id', divisionId);
      return must(await q) as BalanceRow[];
    },
  });
}

/** Rows of customer_balances summed per customer (a few dozen rows; done once on the client for display) */
export function byCustomer(rows: BalanceRow[]) {
  const m = new Map<string, BalanceRow>();
  for (const r of rows) {
    const cur = m.get(r.customer_id);
    if (!cur) { m.set(r.customer_id, { ...r, balance: Number(r.balance), overdue: Number(r.overdue), age_0_30: Number(r.age_0_30), age_31_60: Number(r.age_31_60), age_61_90: Number(r.age_61_90), age_90_plus: Number(r.age_90_plus) }); continue; }
    cur.balance += Number(r.balance); cur.overdue += Number(r.overdue);
    cur.age_0_30 += Number(r.age_0_30); cur.age_31_60 += Number(r.age_31_60); cur.age_61_90 += Number(r.age_61_90); cur.age_90_plus += Number(r.age_90_plus);
    if (r.oldest_overdue_date && (!cur.oldest_overdue_date || r.oldest_overdue_date < cur.oldest_overdue_date)) cur.oldest_overdue_date = r.oldest_overdue_date;
  }
  return m;
}

/** Which divisions each customer buys from (customer_divisions). Empty until the table exists, so the lists keep working. */
export function useCustomerDivisions() {
  return useQuery({
    queryKey: ['customers', 'divisions'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('customer_divisions').select('customer_id, division_id');
      const map = new Map<string, string[]>();
      if (error) return map;
      for (const r of data as { customer_id: string; division_id: string }[]) map.set(r.customer_id, [...(map.get(r.customer_id) ?? []), r.division_id]);
      return map;
    },
  });
}
