import { rpc } from '@/shared/hooks/useData';
import { useCachedQuery } from '@/shared/hooks/useCachedQuery';
import type { Period } from '@/shared/components/PeriodSwitch';
import type { DivisionCode, HealthStatus } from '@/shared/lib/types';

export interface Kpis {
  from: string; to: string;
  sales: number; prev_sales: number; cash: number; prev_cash: number;
  receivables: number; prev_receivables: number; stock_value: number; prev_stock_value: number;
  gross_margin_pct: number | null;
  series: { d: string; sales: number; cash: number; receivables: number; stock: number }[];
}

export interface DivisionCard {
  id: string; code: DivisionCode; name: string; short_name: string; icon: string;
  sales: number; prev_sales: number; change_pct: number | null; gross_margin_pct: number | null;
  receivables: number; overdue: number; low_stock: number; out_of_stock: number; stock_value: number;
  projects_over_budget: number; projects_at_risk: number; shipments_delayed: number; pending_approvals: number;
  status: HealthStatus; reasons: { k: string; v: number }[];
  extra: Record<string, number>;
}

export interface AttentionApproval { id: string; type: string; title: string; amount: number | null; created_at: string; division: string | null; division_code: DivisionCode | null; requested_by: string | null }
export interface Attention {
  approvals: AttentionApproval[];
  approvals_count: number;
  overdue: { customer_id: string; name: string; phone: string | null; overdue: number; oldest: string | null }[];
  overdue_total: number;
  low_stock: { product_id: string; name: string; on_hand: number; unit: string; reorder_level: number; is_out: boolean; division_id: string }[];
  low_stock_count: number;
  projects: { project_id: string; name: string; health: 'over_budget' | 'at_risk'; budget: number; actual_cost: number; progress_pct: number; spent_pct: number | null; end_date: string | null }[];
  shipments: { id: string; number: string; origin: string; status: string; expected_arrival: string; days_late: number }[];
  cash_differences: { id: string; location: string; date: string; expected: number; counted: number; difference: number }[];
  deliveries: { id: string; number: string; status: string; scheduled_date: string; destination: string | null }[];
  material_requests: { id: string; number: string; project: string; created_at: string; source: string }[];
}

export interface GroupView {
  bucket: 'day' | 'week';
  sales_by_division: { b: string; code: DivisionCode; total: number }[];
  margin_by_division: { code: DivisionCode; sales: number; margin_pct: number | null }[];
  cash_position: { code: DivisionCode; name: string; cash: number; momo: number; bank: number }[];
  top_customers: { id: string; name: string; total: number }[];
  top_products: { id: string; name: string; division: string; total: number; qty: number; unit: string }[];
  top_debtors: { id: string; name: string; balance: number; overdue: number }[];
}

export const useKpis = (p: Period, divisionId?: string | null) =>
  useCachedQuery(['dash', 'kpis', p.from, p.to, divisionId ?? 'all'],
    () => rpc<Kpis>('dash_kpis', { p_from: p.from, p_to: p.to, p_division: divisionId ?? null }));

export const useAttention = (divisionId?: string | null) =>
  useCachedQuery(['dash', 'attention', divisionId ?? 'all'], () => rpc<Attention>('dash_attention', { p_division: divisionId ?? null }), { staleTime: 30_000 });

export const useDivisionCards = (p: Period) =>
  useCachedQuery(['dash', 'divisions', p.from, p.to], () => rpc<DivisionCard[]>('dash_divisions', { p_from: p.from, p_to: p.to }));

export const useGroupView = (p: Period, enabled = true) =>
  useCachedQuery(['dash', 'group', p.from, p.to], () => rpc<GroupView>('dash_group', { p_from: p.from, p_to: p.to }), { enabled });
