import { companyTimezone } from '@/shared/lib/format';

/** The instant a company-local day starts (ISO, UTC), for filtering timestamps by local days */
export function dayStart(day: string): string {
  const guess = new Date(`${day}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: companyTimezone(), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(guess);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return new Date(guess.getTime() - (shown - guess.getTime())).toISOString();
}

/** The instant the day after `day` starts (exclusive upper bound) */
export function dayEnd(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return dayStart(d.toISOString().slice(0, 10));
}

export const PAGE_SIZE = 25;

export interface PaymentRow {
  id: string; number: string; division_id: string; location_id: string | null; direction: 'in' | 'out'; method: string; amount: number;
  currency: string; reference: string | null; note: string | null; paid_at: string;
  customer: { name: string } | null; supplier: { name: string } | null; worker: { name: string } | null;
}

export interface ExpenseRow {
  id: string; number: string; division_id: string; location_id: string | null; project_id: string | null; category: string; description: string;
  amount: number; method: string; paid_to: string | null; expense_date: string; receipt_path: string | null;
  project: { name: string } | null; location: { name: string } | null;
}

export interface CashCountRow {
  id: string; division_id: string; location_id: string; count_date: string; expected: number; counted: number; difference: number; note: string | null;
  location: { name: string } | null; counter: { full_name: string } | null;
}

export interface BalanceRow {
  customer_id: string; division_id: string; customer_name: string; kind: string; phone: string | null; credit_limit: number;
  balance: number; overdue: number; oldest_overdue_date: string | null; age_0_30: number; age_31_60: number; age_61_90: number; age_90_plus: number;
}

export interface SupplierBalanceRow {
  supplier_id: string; division_id: string; supplier_name: string; country: string;
  balance: number; overdue: number; age_0_30: number; age_31_60: number; age_61_90: number; age_90_plus: number;
}

export interface BillRow {
  id: string; number: string; division_id: string; supplier_id: string; supplier_invoice_no: string | null; bill_date: string; due_date: string | null;
  amount: number; paid_amount: number; balance: number; notes: string | null; supplier: { name: string } | null;
}

/** Sum rows per key (customer balances come per customer and division) */
export function groupBy<T, K extends string>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  rows.forEach(r => { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); });
  return m;
}

export const num = (v: unknown) => Number(v ?? 0);
