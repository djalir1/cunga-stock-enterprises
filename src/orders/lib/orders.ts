import type { ProductRow } from '@/shared/hooks/useData';

export interface OrderRow {
  id: string; number: string; division_id: string; location_id: string; customer_id: string | null; kind: string; status: string;
  sale_date: string; due_date: string | null; total: number; paid_amount: number; balance: number; delivery_status: string;
  is_export: boolean; destination: string | null; ebm_receipt_no: string | null;
  customers: { name: string; phone: string | null; address: string | null } | null;
  locations: { name: string } | null;
}

export const ORDER_SELECT = 'id, number, division_id, location_id, customer_id, kind, status, sale_date, due_date, total, paid_amount, balance, '
  + 'delivery_status, is_export, destination, ebm_receipt_no, customers(name, phone, address), locations(name)';

export interface UnitOption { key: string; unit_code: string; factor: number; label: string }

/** The base unit plus every selling unit of a product (carton of 12, bag 50 kg, tonne…) */
export function unitOptions(p: ProductRow): UnitOption[] {
  const base: UnitOption = { key: `${p.base_unit}:1`, unit_code: p.base_unit, factor: 1, label: p.base_unit };
  const more = (p.product_units ?? []).map(u => ({
    key: `${u.unit_code}:${Number(u.factor)}`, unit_code: u.unit_code, factor: Number(u.factor), label: u.label ?? `${u.unit_code} × ${Number(u.factor)}`,
  }));
  return [base, ...more.filter(m => m.key !== base.key)];
}

/** Payment state of an order from its total and balance */
export function paymentState(o: Pick<OrderRow, 'total' | 'balance'>): 'paid' | 'partly_paid' | 'unpaid' {
  if (Number(o.balance) <= 0) return 'paid';
  if (Number(o.balance) < Number(o.total)) return 'partly_paid';
  return 'unpaid';
}
