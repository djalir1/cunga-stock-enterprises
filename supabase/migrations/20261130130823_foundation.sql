-- Cunga Stock Enterprise — foundation: roles & permissions, profiles, divisions, settings, units, locations,
-- document numbering, activity log, notifications, and the helper functions every RLS policy uses.
-- Definers live in schema `private` (not exposed by the API) with search_path = ''; the API calls public wrappers.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ───────────────────────── Generic triggers ─────────────────────────
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────── Roles & permissions ─────────────────────────
create table public.roles (
  key text primary key,
  name text not null,
  description text not null default '',
  sees_all_divisions boolean not null default false,
  sort_order int not null default 0
);

create table public.permissions (
  key text primary key,
  description text not null default ''
);

create table public.role_permissions (
  role_key text not null references public.roles(key) on delete cascade,
  permission_key text not null references public.permissions(key) on delete cascade,
  primary key (role_key, permission_key)
);

insert into public.roles (key, name, description, sees_all_divisions, sort_order) values
  ('owner', 'Owner', 'Sees and does everything; approves; manages users and settings', true, 1),
  ('accountant', 'Accountant', 'All divisions, finance: payments, expenses, receivables, payables, reports', true, 2),
  ('manager', 'Division manager', 'Runs their own division(s); submits things for approval', false, 3),
  ('storekeeper', 'Storekeeper', 'Receives goods, transfers, stock counts in their division', false, 4),
  ('cashier', 'Cashier / Sales', 'Makes sales, takes payments, prints receipts', false, 5),
  ('site_supervisor', 'Site supervisor', 'Requests materials, logs progress, labour and site expenses on assigned sites', false, 6);

insert into public.permissions (key, description) values
  ('dashboard.group', 'See the company overview (all divisions)'),
  ('approvals.view', 'See approval requests'),
  ('approvals.decide', 'Approve or reject requests'),
  ('users.manage', 'Invite, change and deactivate users'),
  ('settings.edit', 'Change company settings, thresholds and rules'),
  ('reports.view', 'Open reports'),
  ('reports.export', 'Export reports to PDF / Excel'),
  ('activity.view', 'Read the activity log'),
  ('finance.view', 'See payments, expenses, receivables and payables'),
  ('payments.record', 'Record payments in and out'),
  ('expenses.record', 'Record expenses'),
  ('cash.count', 'Record end-of-day cash counts'),
  ('customers.manage', 'Add and edit customers'),
  ('suppliers.manage', 'Add and edit suppliers'),
  ('products.manage', 'Add and edit products, units and locations'),
  ('prices.change', 'Change selling prices (needs owner approval unless owner)'),
  ('sales.create', 'Make sales and orders'),
  ('stock.view', 'See stock'),
  ('stock.receive', 'Receive goods'),
  ('stock.transfer', 'Transfer stock between locations'),
  ('stock.count', 'Count stock'),
  ('stock.adjust', 'Request stock adjustments and write-offs'),
  ('purchases.manage', 'Create purchase orders and supplier bills'),
  ('shipments.manage', 'Manage import shipments and landed costs'),
  ('milling.record', 'Record milling runs'),
  ('projects.view', 'See construction projects'),
  ('projects.manage', 'Create and update projects and phases'),
  ('materials.request', 'Request materials for a site'),
  ('materials.approve', 'Approve and issue material requests'),
  ('labour.manage', 'Manage workers and attendance'),
  ('properties.manage', 'Manage properties and units'),
  ('contracts.manage', 'Manage sale and rental contracts'),
  ('deliveries.manage', 'Plan and confirm deliveries');

-- Owner: everything
insert into public.role_permissions select 'owner', key from public.permissions;
insert into public.role_permissions (role_key, permission_key)
select r, p from (values
  -- accountant: finance across all divisions, no user management, no approvals
  ('accountant', 'dashboard.group'), ('accountant', 'approvals.view'), ('accountant', 'reports.view'),
  ('accountant', 'reports.export'), ('accountant', 'activity.view'), ('accountant', 'finance.view'),
  ('accountant', 'payments.record'), ('accountant', 'expenses.record'), ('accountant', 'cash.count'),
  ('accountant', 'customers.manage'), ('accountant', 'suppliers.manage'), ('accountant', 'stock.view'),
  ('accountant', 'purchases.manage'), ('accountant', 'projects.view'), ('accountant', 'contracts.manage'),
  -- division manager
  ('manager', 'approvals.view'), ('manager', 'reports.view'), ('manager', 'reports.export'), ('manager', 'finance.view'),
  ('manager', 'payments.record'), ('manager', 'expenses.record'), ('manager', 'cash.count'), ('manager', 'customers.manage'),
  ('manager', 'suppliers.manage'), ('manager', 'products.manage'), ('manager', 'prices.change'), ('manager', 'sales.create'),
  ('manager', 'stock.view'), ('manager', 'stock.receive'), ('manager', 'stock.transfer'), ('manager', 'stock.count'),
  ('manager', 'stock.adjust'), ('manager', 'purchases.manage'), ('manager', 'shipments.manage'), ('manager', 'milling.record'),
  ('manager', 'projects.view'), ('manager', 'projects.manage'), ('manager', 'materials.request'),
  ('manager', 'materials.approve'), ('manager', 'labour.manage'), ('manager', 'properties.manage'),
  ('manager', 'contracts.manage'), ('manager', 'deliveries.manage'),
  -- storekeeper
  ('storekeeper', 'stock.view'), ('storekeeper', 'stock.receive'), ('storekeeper', 'stock.transfer'),
  ('storekeeper', 'stock.count'), ('storekeeper', 'stock.adjust'), ('storekeeper', 'milling.record'),
  ('storekeeper', 'deliveries.manage'), ('storekeeper', 'materials.approve'),
  -- cashier / sales
  ('cashier', 'sales.create'), ('cashier', 'payments.record'), ('cashier', 'customers.manage'),
  ('cashier', 'stock.view'), ('cashier', 'cash.count'),
  -- site supervisor
  ('site_supervisor', 'projects.view'), ('site_supervisor', 'materials.request'), ('site_supervisor', 'labour.manage'),
  ('site_supervisor', 'expenses.record')
) v(r, p);

-- ───────────────────────── Divisions ─────────────────────────
create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]+$'),
  name text not null,
  short_name text not null,
  description text not null default '',
  icon text not null default 'building',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

insert into public.divisions (code, name, short_name, description, icon, sort_order) values
  ('construction', 'Construction & Real Estate', 'Construction', 'Projects, sites, properties, contracts and labour', 'hard-hat', 1),
  ('hardware', 'Hardware Supply', 'Hardware', 'Shops, warehouse, purchasing and contractor accounts', 'wrench', 2),
  ('trading', 'Commodity Trading', 'Trading', 'Beans, maize & Kawunga flour, rice import / export', 'wheat', 3),
  ('industrial', 'Industrial Products', 'Cooking oil', 'Edible cooking oil: catalogue, orders, distributors, deliveries', 'droplets', 4);

-- ───────────────────────── People ─────────────────────────
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text,
  role text not null default 'cashier' references public.roles(key),
  is_active boolean not null default true,
  language text not null default 'en' check (language in ('en', 'rw', 'fr')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.user_divisions (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  division_id uuid not null references public.divisions(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (user_id, division_id)
);
create index on public.user_divisions (division_id);

-- ───────────────────────── Helper functions (used by every policy) ─────────────────────────
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.user_id = auth.uid() and p.is_active
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'owner' from public.profiles p where p.user_id = auth.uid() and p.is_active), false)
$$;

create or replace function private.sees_all() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.sees_all_divisions from public.profiles p join public.roles r on r.key = p.role
                   where p.user_id = auth.uid() and p.is_active), false)
$$;

create or replace function private.has_perm(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.role_permissions rp on rp.role_key = p.role
    where p.user_id = auth.uid() and p.is_active and rp.permission_key = p_key)
$$;

-- Null division = group-level record (e.g. head office): every active user may see it
create or replace function private.has_division_access(p_division uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then false
    when not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active) then false
    when p_division is null then true
    when private.sees_all() then true
    else exists (select 1 from public.user_divisions ud where ud.user_id = auth.uid() and ud.division_id = p_division)
  end
$$;

create or replace function private.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active)
$$;

create or replace function private.division_id(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.divisions where code = p_code
$$;

-- Raise a stable error key the app translates
create or replace function private.fail(p_key text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_key using errcode = 'P0001';
end $$;

create or replace function private.require_perm(p_key text, p_division uuid default null) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('auth.not_signed_in'); end if;
  if not private.has_perm(p_key) then perform private.fail('auth.not_allowed'); end if;
  if p_division is not null and not private.has_division_access(p_division) then perform private.fail('auth.division_not_allowed'); end if;
end $$;

-- Public names the brief asks for (callable from SQL editor / API, invoker)
create or replace function public.auth_role() returns text language sql stable security invoker set search_path = '' as $$ select private.my_role() $$;
create or replace function public.has_division_access(p_division uuid) returns boolean language sql stable security invoker set search_path = '' as $$ select private.has_division_access(p_division) $$;

-- ───────────────────────── Sites assigned to site supervisors ─────────────────────────
-- (locations is created below; user_sites references it)

-- ───────────────────────── Company settings (one row) ─────────────────────────
create table public.company_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'Multivariate Business Company Ltd',
  short_name text not null default 'MVBC',
  tin text,
  address text not null default 'Gasabo, Gisozi, Kigali, Rwanda',
  phone text,
  email text,
  logo_path text,
  currency text not null default 'RWF',
  timezone text not null default 'Africa/Kigali',
  -- Approval rules (owner approval needed above these)
  purchase_approval_threshold numeric(14,2) not null default 1000000,
  discount_approval_pct numeric(5,2) not null default 5,
  require_price_change_approval boolean not null default true,
  require_writeoff_approval boolean not null default true,
  require_credit_limit_approval boolean not null default true,
  -- Tax
  vat_rate numeric(5,2) not null default 18,
  prices_include_vat boolean not null default true,
  -- Lists
  price_levels jsonb not null default '[{"code":"retail","name":"Retail"},{"code":"wholesale","name":"Wholesale"},{"code":"contractor","name":"Contractor / Special"}]',
  bag_sizes jsonb not null default '[25, 50]',
  payment_methods jsonb not null default '[{"code":"cash","name":"Cash"},{"code":"mtn_momo","name":"MTN MoMo"},{"code":"airtel_money","name":"Airtel Money"},{"code":"bank","name":"Bank transfer"},{"code":"cheque","name":"Cheque"},{"code":"credit","name":"Credit (on account)"}]',
  expense_categories jsonb not null default '["Transport","Fuel","Salaries & wages","Rent","Utilities","Repairs","Food & allowances","Communication","Taxes & fees","Office","Other"]',
  -- Division health ("Good / Watch / Problem") thresholds
  health_rules jsonb not null default '{"sales_drop_watch_pct":10,"sales_drop_problem_pct":30,"overdue_watch_amount":1000000,"overdue_problem_amount":10000000,"stockouts_watch":1,"stockouts_problem":5,"budget_overrun_watch_pct":0,"budget_overrun_problem_pct":10}',
  default_payment_terms_days int not null default 30,
  low_cash_difference_tolerance numeric(14,2) not null default 1000,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
insert into public.company_settings (id) values (1);

-- ───────────────────────── Units ─────────────────────────
create table public.units (
  code text primary key check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  kind text not null default 'count' check (kind in ('count', 'weight', 'length', 'volume', 'pack')),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
insert into public.units (code, name, kind, sort_order) values
  ('pc', 'Piece', 'count', 1), ('box', 'Box', 'pack', 2), ('carton', 'Carton', 'pack', 3), ('bag', 'Bag', 'pack', 4),
  ('m', 'Metre', 'length', 5), ('roll', 'Roll', 'pack', 6), ('sheet', 'Sheet', 'count', 7), ('kg', 'Kilogram', 'weight', 8),
  ('t', 'Tonne', 'weight', 9), ('l', 'Litre', 'volume', 10), ('set', 'Set', 'count', 11), ('pair', 'Pair', 'count', 12),
  ('tin', 'Tin', 'pack', 13), ('jerrycan', 'Jerrycan', 'pack', 14), ('bottle', 'Bottle', 'pack', 15);

-- ───────────────────────── Locations ─────────────────────────
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  division_id uuid references public.divisions(id),
  code text not null unique,
  name text not null,
  type text not null check (type in ('office', 'shop', 'warehouse', 'site', 'plant')),
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index on public.locations (division_id);

create table public.user_sites (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (user_id, location_id)
);

-- Site supervisors only see the sites assigned to them (everyone else: true)
create or replace function private.site_ok(p_location uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when private.my_role() <> 'site_supervisor' then true
    when p_location is null then false
    else exists (select 1 from public.user_sites us where us.user_id = auth.uid() and us.location_id = p_location)
  end
$$;

-- ───────────────────────── Document numbering ─────────────────────────
create table public.document_sequences (
  doc_type text primary key,
  prefix text not null,
  next_no int not null default 1,
  updated_at timestamptz not null default now()
);
insert into public.document_sequences (doc_type, prefix) values
  ('sale', 'INV'), ('receipt', 'RCT'), ('purchase_order', 'PO'), ('goods_receipt', 'GRN'), ('supplier_bill', 'BILL'),
  ('transfer', 'TRF'), ('stock_count', 'CNT'), ('shipment', 'SHP'), ('milling', 'MIL'), ('material_request', 'MR'),
  ('contract', 'CTR'), ('delivery', 'DEL'), ('payment', 'PAY'), ('expense', 'EXP'), ('project', 'PRJ');

create or replace function private.next_number(p_type text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_prefix text; v_no int;
begin
  update public.document_sequences set next_no = next_no + 1, updated_at = now()
   where doc_type = p_type returning prefix, next_no - 1 into v_prefix, v_no;
  if v_prefix is null then perform private.fail('numbering.unknown_type'); end if;
  return v_prefix || '-' || lpad(v_no::text, 5, '0');
end $$;

-- ───────────────────────── Activity log (who did what, when, before/after) ─────────────────────────
create table public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  action text not null,
  table_name text not null,
  record_id text,
  division_id uuid,
  summary text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index on public.activity_log (created_at desc);
create index on public.activity_log (table_name, record_id);
create index on public.activity_log (user_id);

create or replace function private.log_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new jsonb; v_id text; v_div uuid;
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then return new; end if;
  v_id := coalesce(v_new->>'id', v_old->>'id', v_new->>'user_id', v_old->>'user_id');
  v_div := nullif(coalesce(v_new->>'division_id', v_old->>'division_id'), '')::uuid;
  insert into public.activity_log (user_id, action, table_name, record_id, division_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id, v_div, v_old, v_new);
  return coalesce(new, old);
end $$;

-- Semantic entries ("Approved PO-00012", "Signed in")
create or replace function private.log(p_action text, p_table text, p_id text, p_division uuid, p_summary text, p_after jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_log (user_id, action, table_name, record_id, division_id, summary, after)
  values (auth.uid(), p_action, p_table, p_id, p_division, p_summary, p_after);
$$;

-- Attach updated_at + activity triggers to a table
create or replace function private.track(p_table text) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_table and column_name = 'updated_at') then
    execute format('create trigger trg_touch before update on public.%I for each row execute function private.touch_updated_at()', p_table);
  end if;
  execute format('create trigger trg_activity after insert or update or delete on public.%I for each row execute function private.log_activity()', p_table);
end $$;

select private.track(t) from unnest(array['divisions', 'profiles', 'user_divisions', 'company_settings', 'units', 'locations', 'user_sites', 'role_permissions']) t;

-- ───────────────────────── Notifications ─────────────────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  division_id uuid references public.divisions(id),
  kind text not null default 'info',
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- Channel-agnostic: today in-app rows; SMS / WhatsApp / email senders can read the same rows later
create or replace function private.notify_user(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_division uuid default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link, division_id)
  select p_user, p_kind, p_title, coalesce(p_body, ''), p_link, p_division
  where exists (select 1 from public.profiles where user_id = p_user and is_active);
$$;

-- Everyone holding a permission who can see the division (e.g. owners for approvals)
create or replace function private.notify_perm(p_perm text, p_division uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link, division_id)
  select distinct p.user_id, p_kind, p_title, coalesce(p_body, ''), p_link, p_division
  from public.profiles p
  join public.role_permissions rp on rp.role_key = p.role and rp.permission_key = p_perm
  join public.roles r on r.key = p.role
  where p.is_active and p.user_id is distinct from auth.uid()
    and (p_division is null or r.sees_all_divisions
         or exists (select 1 from public.user_divisions ud where ud.user_id = p.user_id and ud.division_id = p_division));
$$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.divisions enable row level security;
alter table public.profiles enable row level security;
alter table public.user_divisions enable row level security;
alter table public.user_sites enable row level security;
alter table public.company_settings enable row level security;
alter table public.units enable row level security;
alter table public.locations enable row level security;
alter table public.document_sequences enable row level security;
alter table public.activity_log enable row level security;
alter table public.notifications enable row level security;

create policy roles_read on public.roles for select to authenticated using (true);
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);
create policy role_permissions_write on public.role_permissions for all to authenticated
  using ((select private.has_perm('users.manage'))) with check ((select private.has_perm('users.manage')) and role_key <> 'owner');

create policy divisions_read on public.divisions for select to authenticated using ((select private.is_active_user()));
create policy divisions_write on public.divisions for update to authenticated using ((select private.has_perm('settings.edit')));

create policy profiles_read on public.profiles for select to authenticated
  using (user_id = auth.uid() or (select private.has_perm('users.manage')) or (select private.is_active_user()));
create policy profiles_admin on public.profiles for update to authenticated using ((select private.has_perm('users.manage')));
create policy profiles_self on public.profiles for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and role = (select p.role from public.profiles p where p.user_id = auth.uid())
              and is_active = (select p.is_active from public.profiles p where p.user_id = auth.uid()));

create policy user_divisions_read on public.user_divisions for select to authenticated
  using (user_id = auth.uid() or (select private.has_perm('users.manage')));
create policy user_divisions_write on public.user_divisions for all to authenticated
  using ((select private.has_perm('users.manage'))) with check ((select private.has_perm('users.manage')));
create policy user_sites_read on public.user_sites for select to authenticated
  using (user_id = auth.uid() or (select private.has_perm('users.manage')) or (select private.has_perm('projects.manage')));
create policy user_sites_write on public.user_sites for all to authenticated
  using ((select private.has_perm('users.manage'))) with check ((select private.has_perm('users.manage')));

create policy settings_read on public.company_settings for select to authenticated using ((select private.is_active_user()));
create policy settings_write on public.company_settings for update to authenticated using ((select private.has_perm('settings.edit')));

create policy units_read on public.units for select to authenticated using (true);
create policy units_write on public.units for all to authenticated
  using ((select private.has_perm('settings.edit'))) with check ((select private.has_perm('settings.edit')));

create policy locations_read on public.locations for select to authenticated
  using ((select private.has_division_access(division_id)) or ((select private.has_perm('materials.request')) and type = 'site'));
create policy locations_insert on public.locations for insert to authenticated
  with check ((select private.has_perm('products.manage')) and (select private.has_division_access(division_id)));
create policy locations_update on public.locations for update to authenticated
  using ((select private.has_perm('products.manage')) and (select private.has_division_access(division_id)));

create policy sequences_read on public.document_sequences for select to authenticated using ((select private.is_active_user()));
create policy sequences_write on public.document_sequences for update to authenticated using ((select private.has_perm('settings.edit')));

create policy activity_read on public.activity_log for select to authenticated
  using ((select private.has_perm('activity.view')) and (select private.has_division_access(division_id)));

create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── Who am I ─────────────────────────
create or replace function private.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p.user_id is null then null else jsonb_build_object(
    'user_id', p.user_id, 'email', p.email, 'full_name', p.full_name, 'role', p.role, 'is_active', p.is_active,
    'language', p.language, 'sees_all', r.sees_all_divisions,
    'permissions', coalesce((select jsonb_agg(rp.permission_key order by rp.permission_key) from public.role_permissions rp where rp.role_key = p.role and p.is_active), '[]'),
    'division_ids', case when r.sees_all_divisions then (select coalesce(jsonb_agg(d.id order by d.sort_order), '[]') from public.divisions d where d.is_active)
                         else (select coalesce(jsonb_agg(ud.division_id), '[]') from public.user_divisions ud where ud.user_id = p.user_id) end,
    'site_ids', (select coalesce(jsonb_agg(us.location_id), '[]') from public.user_sites us where us.user_id = p.user_id)
  ) end
  from (select auth.uid() as uid) me
  left join public.profiles p on p.user_id = me.uid
  left join public.roles r on r.key = p.role
$$;
create or replace function public.my_access() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.my_access() $$;

create or replace function private.touch_presence() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_seen_at = now()
  where user_id = auth.uid() and (last_seen_at is null or last_seen_at < now() - interval '5 minutes');
$$;
create or replace function public.touch_presence() returns void language sql security invoker set search_path = '' as $$ select private.touch_presence() $$;

-- A new auth user (signed up by the owner through admin_create_user, or by the seed) gets a profile
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, email, full_name, role, created_by)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data->>'role', 'cashier'), new.id)
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Grants: private helpers are callable by signed-in users only
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke execute on function public.auth_role(), public.has_division_access(uuid), public.my_access(), public.touch_presence() from public, anon;
grant execute on function public.auth_role(), public.has_division_access(uuid), public.my_access(), public.touch_presence() to authenticated;
