-- Customers & suppliers (one shared list for the group), products with units and price levels,
-- and the stock ledger. Stock on hand is always the sum of movements; the ledger is never edited.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'individual' check (kind in ('individual', 'contractor', 'shop', 'supermarket', 'hotel', 'distributor', 'institution', 'exporter', 'other')),
  phone text,
  email text,
  tin text,
  address text,
  price_level text not null default 'retail',
  credit_limit numeric(14,2) not null default 0,
  payment_terms_days int not null default 30,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.customers (lower(name));

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'local' check (kind in ('local', 'farmer', 'cooperative', 'trader', 'importer', 'manufacturer', 'foreign', 'service', 'other')),
  country text not null default 'Rwanda',
  currency text not null default 'RWF',
  phone text,
  email text,
  tin text,
  address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.suppliers (lower(name));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  sku text not null unique,
  barcode text unique,
  name text not null,
  category text not null default 'General',
  brand text,
  pack_size text,
  base_unit text not null default 'pc' references public.units(code),
  cost_price numeric(14,2) not null default 0,
  vat_applicable boolean not null default true,
  reorder_level numeric(14,3) not null default 0,
  track_grades boolean not null default false,
  track_batches boolean not null default false,
  image_path text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.products (division_id, is_active);
create index on public.products (lower(name));

-- Selling units with their size in base units (e.g. Bag 50 kg = 50 kg; Box of 100 = 100 pc)
create table public.product_units (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  unit_code text not null references public.units(code),
  label text,
  factor numeric(14,3) not null check (factor > 0),
  barcode text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (product_id, unit_code, factor)
);

-- Price per base unit per price level (retail / wholesale / contractor …)
create table public.product_prices (
  product_id uuid not null references public.products(id) on delete cascade,
  price_level text not null,
  price numeric(14,2) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (product_id, price_level)
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  location_id uuid not null references public.locations(id),
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty <> 0),
  unit_cost numeric(14,2) not null default 0,
  movement_type text not null check (movement_type in ('opening', 'receipt', 'sale', 'sale_return', 'transfer_in', 'transfer_out',
    'issue_to_project', 'adjustment', 'writeoff', 'milling_input', 'milling_output')),
  grade text,
  batch_no text,
  ref_type text,
  ref_id uuid,
  note text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.stock_movements (product_id, location_id);
create index on public.stock_movements (division_id, occurred_at);
create index on public.stock_movements (ref_type, ref_id);

-- The ledger is immutable: mistakes are corrected with a new movement
create or replace function private.ledger_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'stock.ledger_immutable' using errcode = 'P0001';
end $$;
create trigger trg_ledger_immutable before update or delete on public.stock_movements
  for each row execute function private.ledger_immutable();

-- Stock on hand per product, location, grade and batch (respects RLS of the caller)
create view public.stock_levels with (security_invoker = true) as
select m.division_id, m.location_id, m.product_id, m.grade, m.batch_no,
       sum(m.qty)::numeric(14,3) as qty,
       round(sum(m.qty) * max(p.cost_price), 2)::numeric(14,2) as value,
       max(m.occurred_at) as last_movement_at
from public.stock_movements m
join public.products p on p.id = m.product_id
group by m.division_id, m.location_id, m.product_id, m.grade, m.batch_no
having sum(m.qty) <> 0;

-- Per product (all locations): on hand, reorder level, low / out flags
create view public.product_stock with (security_invoker = true) as
select p.id as product_id, p.division_id, p.sku, p.name, p.category, p.brand, p.pack_size, p.base_unit, p.reorder_level, p.cost_price,
       coalesce(s.qty, 0)::numeric(14,3) as on_hand,
       round(coalesce(s.qty, 0) * p.cost_price, 2)::numeric(14,2) as value,
       (coalesce(s.qty, 0) <= 0) as is_out,
       (coalesce(s.qty, 0) > 0 and coalesce(s.qty, 0) <= p.reorder_level) as is_low
from public.products p
left join (select product_id, sum(qty) as qty from public.stock_movements group by product_id) s on s.product_id = p.id
where p.is_active;

-- One movement, with checks. Every module posts stock through this (never inserts directly).
create or replace function private.post_movement(
  p_division uuid, p_location uuid, p_product uuid, p_qty numeric, p_type text, p_unit_cost numeric default null,
  p_grade text default null, p_batch text default null, p_ref_type text default null, p_ref_id uuid default null,
  p_note text default null, p_at timestamptz default now(), p_allow_negative boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_cost numeric; v_on_hand numeric; v_product record; v_loc record;
begin
  select * into v_product from public.products where id = p_product;
  if v_product.id is null then perform private.fail('product.not_found'); end if;
  select * into v_loc from public.locations where id = p_location;
  if v_loc.id is null then perform private.fail('location.not_found'); end if;
  if p_qty = 0 then perform private.fail('stock.zero_qty'); end if;

  -- serialise postings per product so two tills can't sell the same last bag
  perform pg_advisory_xact_lock(hashtext(p_product::text));

  if p_qty < 0 and not p_allow_negative then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements
     where product_id = p_product and location_id = p_location
       and grade is not distinct from p_grade and (p_batch is null or batch_no is not distinct from p_batch);
    if v_on_hand + p_qty < 0 then
      raise exception 'stock.insufficient' using errcode = 'P0001',
        detail = format('%s: %s on hand, %s needed', v_product.name, v_on_hand, -p_qty);
    end if;
  end if;

  v_cost := coalesce(p_unit_cost, v_product.cost_price);

  -- incoming stock with a cost updates the moving average cost
  if p_qty > 0 and p_unit_cost is not null and p_type in ('opening', 'receipt', 'milling_output') then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements where product_id = p_product;
    update public.products
       set cost_price = case when v_on_hand <= 0 then p_unit_cost
                             else round((v_on_hand * cost_price + p_qty * p_unit_cost) / (v_on_hand + p_qty), 2) end
     where id = p_product;
  end if;

  insert into public.stock_movements (division_id, location_id, product_id, qty, unit_cost, movement_type, grade, batch_no,
                                      ref_type, ref_id, note, occurred_at)
  values (p_division, p_location, p_product, p_qty, v_cost, p_type, p_grade, p_batch, p_ref_type, p_ref_id, p_note, p_at)
  returning id into v_id;

  -- low stock alert to the division's stock people (once, when it crosses the reorder level)
  if p_qty < 0 and v_product.reorder_level > 0 then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements where product_id = p_product;
    if v_on_hand <= v_product.reorder_level and v_on_hand - p_qty > v_product.reorder_level then
      perform private.notify_perm('stock.receive', v_product.division_id, 'low_stock',
        case when v_on_hand <= 0 then 'Out of stock: ' else 'Low stock: ' end || v_product.name,
        format('%s %s left (reorder at %s)', trim(to_char(v_on_hand, 'FM999G999G990D###')), v_product.base_unit, v_product.reorder_level),
        '/stock?product=' || p_product);
    end if;
  end if;
  return v_id;
end $$;

select private.track(t) from unnest(array['customers', 'suppliers', 'products', 'product_units', 'product_prices']) t;
create trigger trg_activity after insert on public.stock_movements for each row execute function private.log_activity();

alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.product_units enable row level security;
alter table public.product_prices enable row level security;
alter table public.stock_movements enable row level security;

-- Shared lists: every active user reads them; the right permission writes
create policy customers_read on public.customers for select to authenticated using ((select private.is_active_user()));
create policy customers_insert on public.customers for insert to authenticated with check ((select private.has_perm('customers.manage')));
create policy customers_update on public.customers for update to authenticated using ((select private.has_perm('customers.manage')));
create policy suppliers_read on public.suppliers for select to authenticated using ((select private.is_active_user()));
create policy suppliers_insert on public.suppliers for insert to authenticated with check ((select private.has_perm('suppliers.manage')));
create policy suppliers_update on public.suppliers for update to authenticated using ((select private.has_perm('suppliers.manage')));

-- Products belong to a division. Site supervisors / material requesters may read the Hardware catalogue.
create policy products_read on public.products for select to authenticated
  using ((select private.has_division_access(division_id))
         or ((select private.has_perm('materials.request')) and division_id = (select private.division_id('hardware'))));
create policy products_insert on public.products for insert to authenticated
  with check ((select private.has_perm('products.manage')) and (select private.has_division_access(division_id)));
-- cost_price is maintained by stock postings; price changes go through request_price_change
create policy products_update on public.products for update to authenticated
  using ((select private.has_perm('products.manage')) and (select private.has_division_access(division_id)));

create policy product_units_read on public.product_units for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy product_units_write on public.product_units for all to authenticated
  using ((select private.has_perm('products.manage')) and exists (select 1 from public.products p where p.id = product_id and (select private.has_division_access(p.division_id))))
  with check ((select private.has_perm('products.manage')) and exists (select 1 from public.products p where p.id = product_id and (select private.has_division_access(p.division_id))));

create policy product_prices_read on public.product_prices for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
-- First price of a new product may be set directly; changes go through the approval flow (RPC)
create policy product_prices_insert on public.product_prices for insert to authenticated
  with check ((select private.has_perm('products.manage')) and exists (select 1 from public.products p where p.id = product_id and (select private.has_division_access(p.division_id))));

create policy stock_movements_read on public.stock_movements for select to authenticated
  using ((select private.has_perm('stock.view')) and (select private.has_division_access(division_id)));
-- no insert / update / delete policies: only definer RPCs post stock

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
