-- Tables of every module (shared money tables, Hardware, Commodity Trading, Construction & Real Estate,
-- Industrial Products) with RLS. Multi-step writes (sales, receipts, transfers, approvals…) go through RPCs
-- (next migration); simple records (projects, workers, deliveries…) are written directly under RLS.

-- Document number on insert when the client leaves it empty
create or replace function private.set_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.number is null or new.number = '' then new.number := private.next_number(tg_argv[0]); end if;
  return new;
end $$;

-- ═════════════════════ Shared money tables ═════════════════════
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  location_id uuid not null references public.locations(id),
  customer_id uuid references public.customers(id),
  kind text not null default 'pos' check (kind in ('pos', 'order')),
  status text not null default 'completed' check (status in ('pending_approval', 'completed', 'cancelled', 'rejected')),
  sale_date timestamptz not null default now(),
  due_date date,
  price_level text not null default 'retail',
  subtotal numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  vat_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid_amount numeric(14,2) not null default 0,
  balance numeric(14,2) generated always as (total - paid_amount) stored,
  cost_total numeric(14,2) not null default 0,
  ebm_receipt_no text,
  is_export boolean not null default false,
  destination text,
  delivery_status text not null default 'none' check (delivery_status in ('none', 'pending', 'delivered')),
  pending_payments jsonb,
  approval_reasons jsonb,
  notes text,
  client_ref text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.sales (division_id, sale_date);
create index on public.sales (customer_id) where status = 'completed';

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  unit_code text not null references public.units(code),
  factor numeric(14,3) not null default 1,
  qty numeric(14,3) not null check (qty > 0),
  base_qty numeric(14,3) generated always as (qty * factor) stored,
  unit_price numeric(14,2) not null,
  vat_rate numeric(5,2) not null default 0,
  line_total numeric(14,2) not null,
  unit_cost numeric(14,2) not null default 0,
  grade text,
  batch_no text,
  created_at timestamptz not null default now()
);
create index on public.sale_lines (sale_id);
create index on public.sale_lines (product_id);

-- ═════════════════════ Hardware: purchasing, receipts, bills, transfers, counts ═════════════════════
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  supplier_id uuid not null references public.suppliers(id),
  location_id uuid not null references public.locations(id),
  status text not null default 'approved' check (status in ('pending_approval', 'approved', 'partially_received', 'received', 'cancelled', 'rejected')),
  order_date date not null default current_date,
  expected_date date,
  currency text not null default 'RWF',
  fx_rate numeric(14,4) not null default 1 check (fx_rate > 0),
  total numeric(14,2) not null default 0,
  total_rwf numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.purchase_orders (division_id, status);

create table public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  received_qty numeric(14,3) not null default 0,
  grade text,
  created_at timestamptz not null default now()
);
create index on public.purchase_order_lines (po_id);

create table public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  po_id uuid references public.purchase_orders(id),
  location_id uuid not null references public.locations(id),
  supplier_id uuid references public.suppliers(id),
  received_at timestamptz not null default now(),
  supplier_invoice_no text,
  total_rwf numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.goods_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.goods_receipts(id) on delete cascade,
  po_line_id uuid references public.purchase_order_lines(id),
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  unit_cost_rwf numeric(14,2) not null default 0,
  grade text,
  batch_no text
);

-- ═════════════════════ Commodity Trading: shipments, milling ═════════════════════
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  supplier_id uuid references public.suppliers(id),
  origin_country text not null,
  port text,
  container_no text,
  status text not null default 'ordered' check (status in ('ordered', 'shipped', 'at_port', 'clearing', 'in_warehouse', 'cancelled')),
  order_date date not null default current_date,
  shipped_date date,
  expected_arrival date,
  arrived_date date,
  warehouse_id uuid references public.locations(id),
  currency text not null default 'USD',
  fx_rate numeric(14,4) not null default 1 check (fx_rate > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.shipments (division_id, status);

create table public.shipment_lines (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  product_id uuid not null references public.products(id),
  grade text,
  batch_no text,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,4) not null check (unit_price >= 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.shipment_lines (shipment_id);

create table public.shipment_costs (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  cost_type text not null check (cost_type in ('freight', 'customs', 'clearing', 'inland_transport', 'insurance', 'storage', 'other')),
  amount numeric(14,2) not null check (amount >= 0),
  note text,
  incurred_on date not null default current_date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.shipment_costs (shipment_id);

create table public.milling_runs (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  location_id uuid not null references public.locations(id),
  run_date date not null default current_date,
  input_product_id uuid not null references public.products(id),
  input_qty numeric(14,3) not null check (input_qty > 0),
  input_grade text,
  input_batch text,
  input_cost numeric(14,2) not null default 0,
  output_qty numeric(14,3) not null default 0,
  main_output_qty numeric(14,3) not null default 0,
  loss_qty numeric(14,3) not null default 0,
  yield_pct numeric(6,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.milling_outputs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.milling_runs(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  is_main boolean not null default false,
  unit_cost numeric(14,2) not null default 0,
  batch_no text
);

-- ═════════════════════ Construction & Real Estate ═════════════════════
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  name text not null,
  client_id uuid references public.customers(id),
  site_location_id uuid references public.locations(id),
  address text,
  start_date date,
  end_date date,
  budget numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('planning', 'active', 'on_hold', 'completed', 'cancelled')),
  progress_pct numeric(5,2) not null default 0 check (progress_pct between 0 and 100),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.project_phases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  budget numeric(14,2) not null default 0,
  progress_pct numeric(5,2) not null default 0 check (progress_pct between 0 and 100),
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.project_phases (project_id);

create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  phase_id uuid references public.project_phases(id) on delete set null,
  progress_pct numeric(5,2) check (progress_pct between 0 and 100),
  note text not null,
  photo_path text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.project_updates (project_id, created_at desc);

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  from_location_id uuid not null references public.locations(id),
  to_location_id uuid not null references public.locations(id),
  to_division_id uuid references public.divisions(id),
  project_id uuid references public.projects(id),
  material_request_id uuid,
  transfer_date timestamptz not null default now(),
  value numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (from_location_id <> to_location_id)
);
create index on public.stock_transfers (project_id);

create table public.stock_transfer_lines (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,2) not null default 0,
  grade text,
  batch_no text
);

create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  location_id uuid not null references public.locations(id),
  status text not null default 'open' check (status in ('open', 'pending_approval', 'approved', 'rejected', 'cancelled')),
  count_date date not null default current_date,
  notes text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.stock_counts(id) on delete cascade,
  product_id uuid not null references public.products(id),
  grade text,
  batch_no text,
  expected_qty numeric(14,3) not null default 0,
  counted_qty numeric(14,3) check (counted_qty >= 0),
  variance numeric(14,3) generated always as (coalesce(counted_qty, expected_qty) - expected_qty) stored,
  unit_cost numeric(14,2) not null default 0
);
create index on public.stock_count_lines (count_id);

create table public.material_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  project_id uuid not null references public.projects(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'issued', 'purchased', 'cancelled')),
  source text not null default 'hardware' check (source in ('hardware', 'external')),
  needed_by date,
  notes text,
  decided_by uuid,
  decided_at timestamptz,
  decision_comment text,
  transfer_id uuid references public.stock_transfers(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.stock_transfers add constraint stock_transfers_mr_fk foreign key (material_request_id) references public.material_requests(id);

create table public.material_request_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.material_requests(id) on delete cascade,
  product_id uuid references public.products(id),
  description text,
  qty numeric(14,3) not null check (qty > 0),
  unit text not null default 'pc',
  est_unit_cost numeric(14,2) not null default 0,
  check (product_id is not null or description is not null)
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  project_id uuid references public.projects(id),
  parent_id uuid references public.properties(id),
  name text not null,
  kind text not null default 'unit' check (kind in ('building', 'plot', 'house', 'apartment', 'shop', 'office', 'unit')),
  address text,
  size_sqm numeric(10,2),
  bedrooms int,
  status text not null default 'available' check (status in ('available', 'reserved', 'sold', 'rented')),
  sale_price numeric(14,2),
  monthly_rent numeric(14,2),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  property_id uuid not null references public.properties(id),
  customer_id uuid not null references public.customers(id),
  kind text not null check (kind in ('sale', 'rental')),
  start_date date not null,
  end_date date,
  total_amount numeric(14,2) not null default 0,
  deposit numeric(14,2) not null default 0,
  installments int not null default 0,
  monthly_rent numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  document_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.contract_schedule (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete cascade,
  division_id uuid not null references public.divisions(id),
  customer_id uuid not null references public.customers(id),
  due_date date not null,
  label text not null,
  kind text not null check (kind in ('deposit', 'installment', 'rent')),
  amount numeric(14,2) not null check (amount >= 0),
  paid_amount numeric(14,2) not null default 0,
  balance numeric(14,2) generated always as (amount - paid_amount) stored,
  created_at timestamptz not null default now()
);
create index on public.contract_schedule (customer_id, due_date);
create index on public.contract_schedule (contract_id);

create table public.workers (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  project_id uuid references public.projects(id),
  name text not null,
  phone text,
  national_id text,
  kind text not null default 'worker' check (kind in ('worker', 'subcontractor')),
  trade text,
  pay_basis text not null default 'daily' check (pay_basis in ('daily', 'weekly', 'task')),
  rate numeric(14,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  worker_id uuid not null references public.workers(id),
  project_id uuid not null references public.projects(id),
  work_date date not null default current_date,
  status text not null default 'present' check (status in ('present', 'half_day', 'absent')),
  units numeric(6,2) not null default 1,
  rate numeric(14,2) not null default 0,
  amount numeric(14,2) generated always as (units * rate) stored,
  paid boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (worker_id, project_id, work_date)
);
create index on public.attendance (project_id, work_date);

-- ═════════════════════ Supplier bills, payments, expenses, cash, approvals ═════════════════════
create table public.supplier_bills (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  supplier_id uuid not null references public.suppliers(id),
  po_id uuid references public.purchase_orders(id),
  receipt_id uuid references public.goods_receipts(id),
  shipment_id uuid references public.shipments(id),
  supplier_invoice_no text,
  bill_date date not null default current_date,
  due_date date,
  amount numeric(14,2) not null check (amount >= 0),
  paid_amount numeric(14,2) not null default 0,
  balance numeric(14,2) generated always as (amount - paid_amount) stored,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.supplier_bills (supplier_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  location_id uuid references public.locations(id),
  direction text not null check (direction in ('in', 'out')),
  method text not null check (method in ('cash', 'mtn_momo', 'airtel_money', 'bank', 'cheque')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'RWF',
  original_amount numeric(14,2),
  customer_id uuid references public.customers(id),
  supplier_id uuid references public.suppliers(id),
  worker_id uuid references public.workers(id),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.payments (division_id, paid_at);
create index on public.payments (customer_id);

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  sale_id uuid references public.sales(id),
  schedule_id uuid references public.contract_schedule(id),
  bill_id uuid references public.supplier_bills(id),
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (num_nonnulls(sale_id, schedule_id, bill_id) = 1)
);
create index on public.payment_allocations (sale_id);
create index on public.payment_allocations (schedule_id);
create index on public.payment_allocations (bill_id);

-- Allocations keep the documents' paid amounts right
create or replace function private.apply_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sale_id is not null then update public.sales set paid_amount = paid_amount + new.amount where id = new.sale_id; end if;
  if new.schedule_id is not null then update public.contract_schedule set paid_amount = paid_amount + new.amount where id = new.schedule_id; end if;
  if new.bill_id is not null then update public.supplier_bills set paid_amount = paid_amount + new.amount where id = new.bill_id; end if;
  return new;
end $$;
create trigger trg_apply_allocation after insert on public.payment_allocations for each row execute function private.apply_allocation();

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  location_id uuid references public.locations(id),
  project_id uuid references public.projects(id),
  category text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash', 'mtn_momo', 'airtel_money', 'bank', 'cheque')),
  paid_to text,
  expense_date date not null default current_date,
  receipt_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.expenses (division_id, expense_date);
create index on public.expenses (project_id);

create table public.cash_counts (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id),
  location_id uuid not null references public.locations(id),
  count_date date not null default current_date,
  expected numeric(14,2) not null default 0,
  counted numeric(14,2) not null check (counted >= 0),
  difference numeric(14,2) generated always as (counted - expected) stored,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (location_id, count_date)
);

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  division_id uuid references public.divisions(id),
  type text not null check (type in ('purchase', 'discount', 'credit_sale', 'price_change', 'stock_adjustment', 'writeoff')),
  title text not null,
  amount numeric(14,2),
  details jsonb not null default '{}',
  ref_type text,
  ref_id uuid,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by uuid default auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.approval_requests (status, created_at desc);

-- ═════════════════════ Deliveries (Industrial Products, Commodity Trading) ═════════════════════
create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  division_id uuid not null references public.divisions(id),
  sale_id uuid references public.sales(id),
  customer_id uuid references public.customers(id),
  vehicle text,
  driver text,
  driver_phone text,
  route text,
  destination text,
  status text not null default 'pending' check (status in ('pending', 'out', 'delivered', 'failed')),
  scheduled_date date not null default current_date,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  received_by_name text,
  proof_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.deliveries (division_id, status);

-- Delivered → the sale's delivery status follows
create or replace function private.delivery_to_sale() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sale_id is not null then
    update public.sales set delivery_status = case when new.status = 'delivered' then 'delivered' else 'pending' end
     where id = new.sale_id;
  end if;
  if new.status = 'delivered' and new.delivered_at is null then new.delivered_at := now(); end if;
  if new.status = 'out' and new.dispatched_at is null then new.dispatched_at := now(); end if;
  return new;
end $$;
create trigger trg_delivery_to_sale before insert or update of status on public.deliveries for each row execute function private.delivery_to_sale();

-- Progress logged on site → phase and project progress follow
create or replace function private.apply_project_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.progress_pct is not null then
    if new.phase_id is not null then
      update public.project_phases set progress_pct = new.progress_pct where id = new.phase_id;
      -- project progress = phases weighted by budget (or plain average when no budgets)
      update public.projects p set progress_pct = coalesce((
        select round(case when sum(budget) > 0 then sum(progress_pct * budget) / sum(budget) else avg(progress_pct) end, 2)
        from public.project_phases where project_id = new.project_id), p.progress_pct)
      where p.id = new.project_id;
    else
      update public.projects set progress_pct = new.progress_pct where id = new.project_id;
    end if;
  end if;
  return new;
end $$;
create trigger trg_apply_project_update after insert on public.project_updates for each row execute function private.apply_project_update();

-- ═════════════════════ Numbering + tracking triggers ═════════════════════
create trigger trg_number before insert on public.sales for each row execute function private.set_number('sale');
create trigger trg_number before insert on public.purchase_orders for each row execute function private.set_number('purchase_order');
create trigger trg_number before insert on public.goods_receipts for each row execute function private.set_number('goods_receipt');
create trigger trg_number before insert on public.supplier_bills for each row execute function private.set_number('supplier_bill');
create trigger trg_number before insert on public.stock_transfers for each row execute function private.set_number('transfer');
create trigger trg_number before insert on public.stock_counts for each row execute function private.set_number('stock_count');
create trigger trg_number before insert on public.shipments for each row execute function private.set_number('shipment');
create trigger trg_number before insert on public.milling_runs for each row execute function private.set_number('milling');
create trigger trg_number before insert on public.projects for each row execute function private.set_number('project');
create trigger trg_number before insert on public.material_requests for each row execute function private.set_number('material_request');
create trigger trg_number before insert on public.contracts for each row execute function private.set_number('contract');
create trigger trg_number before insert on public.payments for each row execute function private.set_number('payment');
create trigger trg_number before insert on public.expenses for each row execute function private.set_number('expense');
create trigger trg_number before insert on public.deliveries for each row execute function private.set_number('delivery');

select private.track(t) from unnest(array[
  'sales', 'purchase_orders', 'goods_receipts', 'shipments', 'shipment_lines', 'shipment_costs', 'milling_runs',
  'projects', 'project_phases', 'project_updates', 'stock_transfers', 'stock_counts', 'stock_count_lines', 'material_requests',
  'properties', 'contracts', 'workers', 'attendance', 'supplier_bills', 'payments', 'expenses', 'cash_counts',
  'approval_requests', 'deliveries']) t;

-- ═════════════════════ RLS ═════════════════════
do $$ declare t text; begin
  foreach t in array array['sales', 'sale_lines', 'purchase_orders', 'purchase_order_lines', 'goods_receipts', 'goods_receipt_lines',
    'shipments', 'shipment_lines', 'shipment_costs', 'milling_runs', 'milling_outputs', 'projects', 'project_phases', 'project_updates',
    'stock_transfers', 'stock_transfer_lines', 'stock_counts', 'stock_count_lines', 'material_requests', 'material_request_lines',
    'properties', 'contracts', 'contract_schedule', 'workers', 'attendance', 'supplier_bills', 'payments', 'payment_allocations',
    'expenses', 'cash_counts', 'approval_requests', 'deliveries']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

-- Sales: anyone with access to the division reads; writes only through RPCs
create policy sales_read on public.sales for select to authenticated using ((select private.has_division_access(division_id)));
create policy sale_lines_read on public.sale_lines for select to authenticated using (exists (select 1 from public.sales s where s.id = sale_id));

-- Purchasing / receipts / bills
create policy po_read on public.purchase_orders for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('purchases.manage')) or (select private.has_perm('stock.receive')) or (select private.has_perm('finance.view'))));
create policy po_lines_read on public.purchase_order_lines for select to authenticated using (exists (select 1 from public.purchase_orders o where o.id = po_id));
create policy grn_read on public.goods_receipts for select to authenticated using ((select private.has_division_access(division_id)) and (select private.has_perm('stock.view')));
create policy grn_lines_read on public.goods_receipt_lines for select to authenticated using (exists (select 1 from public.goods_receipts g where g.id = receipt_id));
create policy bills_read on public.supplier_bills for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('finance.view')) or (select private.has_perm('purchases.manage'))));
create policy bills_insert on public.supplier_bills for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('purchases.manage')));

-- Shipments (status, dates, lines and costs are edited directly by shipment managers)
create policy shipments_read on public.shipments for select to authenticated using ((select private.has_division_access(division_id)));
create policy shipments_insert on public.shipments for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('shipments.manage')));
create policy shipments_update on public.shipments for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('shipments.manage')) and status <> 'in_warehouse')
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('shipments.manage')) and status <> 'in_warehouse');
create policy shipment_lines_read on public.shipment_lines for select to authenticated using (exists (select 1 from public.shipments s where s.id = shipment_id));
create policy shipment_lines_write on public.shipment_lines for all to authenticated
  using ((select private.has_perm('shipments.manage')) and exists (select 1 from public.shipments s where s.id = shipment_id and s.status <> 'in_warehouse'))
  with check ((select private.has_perm('shipments.manage')) and exists (select 1 from public.shipments s where s.id = shipment_id and s.status <> 'in_warehouse'));
create policy shipment_costs_read on public.shipment_costs for select to authenticated using (exists (select 1 from public.shipments s where s.id = shipment_id));
create policy shipment_costs_write on public.shipment_costs for all to authenticated
  using ((select private.has_perm('shipments.manage')) and exists (select 1 from public.shipments s where s.id = shipment_id))
  with check ((select private.has_perm('shipments.manage')) and exists (select 1 from public.shipments s where s.id = shipment_id));

create policy milling_read on public.milling_runs for select to authenticated using ((select private.has_division_access(division_id)));
create policy milling_outputs_read on public.milling_outputs for select to authenticated using (exists (select 1 from public.milling_runs r where r.id = run_id));

-- Construction: site supervisors only see their sites' projects
create policy projects_read on public.projects for select to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('projects.view')) and (select private.site_ok(site_location_id)));
create policy projects_insert on public.projects for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('projects.manage')));
create policy projects_update on public.projects for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('projects.manage')));
create policy phases_read on public.project_phases for select to authenticated using (exists (select 1 from public.projects p where p.id = project_id));
create policy phases_write on public.project_phases for all to authenticated
  using ((select private.has_perm('projects.manage')) and exists (select 1 from public.projects p where p.id = project_id))
  with check ((select private.has_perm('projects.manage')) and exists (select 1 from public.projects p where p.id = project_id));
create policy updates_read on public.project_updates for select to authenticated using (exists (select 1 from public.projects p where p.id = project_id));
create policy updates_insert on public.project_updates for insert to authenticated
  with check (((select private.has_perm('projects.manage')) or (select private.has_perm('materials.request')))
              and exists (select 1 from public.projects p where p.id = project_id));

create policy transfers_read on public.stock_transfers for select to authenticated
  using ((select private.has_division_access(division_id)) or (select private.has_division_access(to_division_id))
         or (project_id is not null and exists (select 1 from public.projects p where p.id = project_id)));
create policy transfer_lines_read on public.stock_transfer_lines for select to authenticated using (exists (select 1 from public.stock_transfers t where t.id = transfer_id));

create policy counts_read on public.stock_counts for select to authenticated using ((select private.has_division_access(division_id)) and (select private.has_perm('stock.view')));
create policy count_lines_read on public.stock_count_lines for select to authenticated using (exists (select 1 from public.stock_counts c where c.id = count_id));
create policy count_lines_update on public.stock_count_lines for update to authenticated
  using ((select private.has_perm('stock.count')) and exists (select 1 from public.stock_counts c where c.id = count_id and c.status = 'open'))
  with check ((select private.has_perm('stock.count')) and exists (select 1 from public.stock_counts c where c.id = count_id and c.status = 'open'));

create policy mr_read on public.material_requests for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id)
         or ((select private.has_perm('materials.approve')) and (select private.has_division_access((select private.division_id('hardware'))))));
create policy mr_lines_read on public.material_request_lines for select to authenticated using (exists (select 1 from public.material_requests r where r.id = request_id));

create policy properties_read on public.properties for select to authenticated using ((select private.has_division_access(division_id)));
create policy properties_insert on public.properties for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('properties.manage')));
create policy properties_update on public.properties for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('properties.manage')));

create policy contracts_read on public.contracts for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('contracts.manage')) or (select private.has_perm('finance.view'))));
create policy contracts_update on public.contracts for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('contracts.manage')));
create policy schedule_read on public.contract_schedule for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('contracts.manage')) or (select private.has_perm('finance.view'))));

create policy workers_read on public.workers for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('labour.manage')) or (select private.has_perm('finance.view')))
         and (project_id is null or exists (select 1 from public.projects p where p.id = project_id)));
create policy workers_insert on public.workers for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('labour.manage')));
create policy workers_update on public.workers for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('labour.manage')));
create policy attendance_read on public.attendance for select to authenticated
  using ((select private.has_division_access(division_id)) and exists (select 1 from public.projects p where p.id = project_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check ((select private.has_perm('labour.manage')) and (select private.has_division_access(division_id))
              and exists (select 1 from public.projects p where p.id = project_id));
create policy attendance_update on public.attendance for update to authenticated
  using ((select private.has_perm('labour.manage')) and (select private.has_division_access(division_id)) and not paid);

create policy payments_read on public.payments for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('finance.view')) or (select private.has_perm('payments.record'))));
create policy allocations_read on public.payment_allocations for select to authenticated using (exists (select 1 from public.payments p where p.id = payment_id));

create policy expenses_read on public.expenses for select to authenticated
  using ((select private.has_division_access(division_id))
         and ((select private.has_perm('finance.view')) or created_by = auth.uid()
              or (project_id is not null and exists (select 1 from public.projects p where p.id = project_id))));
create policy expenses_insert on public.expenses for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('expenses.record'))
              and (project_id is null or exists (select 1 from public.projects p where p.id = project_id)));
create policy expenses_update on public.expenses for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('finance.view')) and (select private.has_perm('expenses.record')));

create policy cash_counts_read on public.cash_counts for select to authenticated
  using ((select private.has_division_access(division_id)) and ((select private.has_perm('cash.count')) or (select private.has_perm('finance.view'))));
create policy cash_counts_insert on public.cash_counts for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('cash.count')));

create policy approvals_read on public.approval_requests for select to authenticated
  using (requested_by = auth.uid() or ((select private.has_perm('approvals.view')) and (select private.has_division_access(division_id))));

create policy deliveries_read on public.deliveries for select to authenticated using ((select private.has_division_access(division_id)));
create policy deliveries_insert on public.deliveries for insert to authenticated
  with check ((select private.has_division_access(division_id)) and (select private.has_perm('deliveries.manage')));
create policy deliveries_update on public.deliveries for update to authenticated
  using ((select private.has_division_access(division_id)) and (select private.has_perm('deliveries.manage')));

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
