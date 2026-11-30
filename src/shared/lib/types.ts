import type { Permission, RoleKey } from './permissions';

export type DivisionCode = 'construction' | 'hardware' | 'trading' | 'industrial';
export const DIVISION_CODES: DivisionCode[] = ['construction', 'hardware', 'trading', 'industrial'];

/** What the signed-in user may do (public.my_access()) */
export interface Access {
  user_id: string;
  email: string;
  full_name: string;
  role: RoleKey;
  is_active: boolean;
  language: string;
  /** Owner and accountant see every division */
  sees_all: boolean;
  permissions: Permission[];
  division_ids: string[];
  /** Sites assigned to a site supervisor */
  site_ids: string[];
}

export interface Division {
  id: string;
  code: DivisionCode;
  name: string;
  short_name: string;
  description: string;
  icon: string;
  sort_order: number;
}

export interface NamedCode { code: string; name: string }

export interface CompanySettings {
  company_name: string;
  short_name: string;
  tin: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  logo_path: string | null;
  currency: string;
  timezone: string;
  purchase_approval_threshold: number;
  discount_approval_pct: number;
  require_price_change_approval: boolean;
  require_writeoff_approval: boolean;
  require_credit_limit_approval: boolean;
  vat_rate: number;
  prices_include_vat: boolean;
  price_levels: NamedCode[];
  bag_sizes: number[];
  payment_methods: NamedCode[];
  expense_categories: string[];
  health_rules: Record<string, number>;
  default_payment_terms_days: number;
  low_cash_difference_tolerance: number;
}

export type HealthStatus = 'good' | 'watch' | 'problem';
