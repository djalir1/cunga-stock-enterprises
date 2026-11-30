/**
 * Permission keys (public.permissions). The UI checks keys with can(), never role names; the database checks
 * the same keys again in RLS and RPCs (private.has_perm). Add a key in a migration and here together.
 */
export const PERMISSIONS = [
  'dashboard.group', 'approvals.view', 'approvals.decide', 'users.manage', 'settings.edit', 'reports.view', 'reports.export',
  'activity.view', 'finance.view', 'payments.record', 'expenses.record', 'cash.count', 'customers.manage', 'suppliers.manage',
  'products.manage', 'prices.change', 'sales.create', 'stock.view', 'stock.receive', 'stock.transfer', 'stock.count',
  'stock.adjust', 'purchases.manage', 'shipments.manage', 'milling.record', 'projects.view', 'projects.manage',
  'materials.request', 'materials.approve', 'labour.manage', 'properties.manage', 'contracts.manage', 'deliveries.manage',
] as const;
export type Permission = typeof PERMISSIONS[number];
export type Can = (key: Permission) => boolean;

export const ROLE_KEYS = ['owner', 'accountant', 'manager', 'storekeeper', 'cashier', 'site_supervisor'] as const;
export type RoleKey = typeof ROLE_KEYS[number];
