-- Start clean for real testing: delete every business record but keep the accounts and the set-up.
-- Kept: sign-in accounts, profiles, roles and permissions, which divisions/sites each person sees, the 4 divisions,
-- company settings, units, locations (shops, warehouses, sites). Document numbers restart at 1.
-- Run from the SQL editor only:  select private.clear_business_data();
create or replace function private.clear_business_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then perform private.fail('auth.not_allowed'); end if; -- SQL editor only, never from the app
  alter table public.stock_movements disable trigger trg_ledger_immutable;
  truncate public.payment_allocations, public.payments, public.sale_lines, public.sales, public.deliveries,
           public.goods_receipt_lines, public.goods_receipts, public.supplier_bills, public.purchase_order_lines, public.purchase_orders,
           public.stock_transfer_lines, public.material_request_lines, public.stock_transfers, public.material_requests,
           public.stock_count_lines, public.stock_counts, public.milling_outputs, public.milling_runs,
           public.shipment_costs, public.shipment_lines, public.shipments, public.attendance, public.workers,
           public.contract_schedule, public.contracts, public.properties, public.project_updates, public.project_phases, public.projects,
           public.expenses, public.cash_counts, public.approval_requests, public.notifications, public.stock_movements,
           public.product_prices, public.product_units, public.products, public.customer_divisions, public.customers, public.suppliers,
           public.activity_log;
  alter table public.stock_movements enable trigger trg_ledger_immutable;
  update public.document_sequences set next_no = 1;
end $$;
revoke execute on function private.clear_business_data() from public, anon, authenticated;
