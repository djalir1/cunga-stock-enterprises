-- Storage for receipt photos, delivery proofs, contracts (private) and the company logo / product photos (public).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('proofs', 'proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('documents', 'documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('branding', 'branding', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('products', 'products', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Private buckets: active users upload and read (files are referenced from rows that RLS already filters;
-- paths are random UUIDs). The logo bucket is writable by settings editors only.
create policy files_read on storage.objects for select to authenticated
  using (bucket_id in ('receipts', 'proofs', 'documents') and (select private.is_active_user()));
create policy files_upload on storage.objects for insert to authenticated
  with check (bucket_id in ('receipts', 'proofs', 'documents') and (select private.is_active_user()));
create policy branding_write on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and (select private.has_perm('settings.edit')));
create policy branding_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and (select private.has_perm('settings.edit')));
create policy product_photos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and (select private.has_perm('products.manage')));

-- Demo data reset (used by supabase/seed.sql). Removes business data and the demo accounts only
-- (@demo.cungastock.rw); real accounts keep their profile. Never called by the app.
create or replace function private.reset_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then perform private.fail('auth.not_allowed'); end if; -- SQL editor / seed only
  alter table public.stock_movements disable trigger trg_ledger_immutable;
  truncate public.payment_allocations, public.payments, public.sale_lines, public.sales, public.deliveries,
           public.goods_receipt_lines, public.goods_receipts, public.supplier_bills, public.purchase_order_lines, public.purchase_orders,
           public.stock_transfer_lines, public.material_request_lines, public.stock_transfers, public.material_requests,
           public.stock_count_lines, public.stock_counts, public.milling_outputs, public.milling_runs,
           public.shipment_costs, public.shipment_lines, public.shipments, public.attendance, public.workers,
           public.contract_schedule, public.contracts, public.properties, public.project_updates, public.project_phases,
           public.expenses, public.cash_counts, public.approval_requests, public.notifications, public.stock_movements,
           public.product_prices, public.product_units, public.products, public.customers, public.suppliers, public.activity_log;
  alter table public.stock_movements enable trigger trg_ledger_immutable;
  delete from public.projects;
  delete from public.user_sites;
  delete from public.locations;
  delete from auth.users where email like '%@demo.cungastock.rw';
  update public.document_sequences set next_no = 1;
end $$;
revoke execute on function private.reset_demo_data() from public, anon, authenticated;
