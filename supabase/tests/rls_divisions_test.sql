-- RLS and permissions test: each role sees only what it should, even through the API (role "authenticated" + JWT).
-- One transaction, always rolled back. Needs the demo data (supabase/seed.sql). Ends with "ALL n CHECKS PASSED".
begin;

create or replace function pg_temp.as_user(p_email text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.profiles where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.check(p_ok boolean, p_name text) returns int language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'CHECK FAILED: %', p_name; end if;
  return 1;
end $$;

do $$
declare n int := 0; v int; v2 int; r jsonb; hw uuid; tr uuid; ip uuid; cs uuid; failed boolean;
begin
  select id into hw from public.divisions where code = 'hardware';
  select id into tr from public.divisions where code = 'trading';
  select id into ip from public.divisions where code = 'industrial';
  select id into cs from public.divisions where code = 'construction';

  -- Division manager (Hardware): own division only
  perform pg_temp.as_user('hardware@demo.cungastock.rw');
  select count(*) into v from public.sales where division_id <> hw;            n := n + pg_temp.check(v = 0, 'hardware manager sees other divisions'' sales');
  select count(*) into v from public.sales;                                    n := n + pg_temp.check(v > 0, 'hardware manager sees own sales');
  select count(*) into v from public.projects;                                 n := n + pg_temp.check(v = 0, 'hardware manager sees projects');
  select count(*) into v from public.stock_movements where division_id <> hw;  n := n + pg_temp.check(v = 0, 'hardware manager sees other stock');
  select count(*) into v from public.payments where division_id <> hw;         n := n + pg_temp.check(v = 0, 'hardware manager sees other payments');
  select count(*) into v from public.activity_log;                             n := n + pg_temp.check(v = 0, 'hardware manager reads activity log');
  failed := false;
  begin insert into public.products (division_id, sku, name) values (tr, 'TEST-X', 'x'); exception when others then failed := true; end;
  n := n + pg_temp.check(failed, 'hardware manager adds a product to Trading');
  failed := false;
  begin perform public.decide_approval((select id from public.approval_requests limit 1), true, null); exception when others then failed := true; end;
  n := n + pg_temp.check(failed, 'hardware manager decides an approval');

  -- Construction manager
  perform pg_temp.as_user('construction@demo.cungastock.rw');
  select count(*) into v from public.sales where division_id <> cs;            n := n + pg_temp.check(v = 0, 'construction manager sees other sales');
  select count(*) into v from public.projects;                                 n := n + pg_temp.check(v = 3, 'construction manager sees 3 projects');

  -- Site supervisor: only the 2 assigned sites
  perform pg_temp.as_user('site@demo.cungastock.rw');
  select count(*) into v from public.projects;                                 n := n + pg_temp.check(v = 2, 'site supervisor sees exactly 2 projects');
  select count(*) into v from public.projects where name like 'Nyamata%';      n := n + pg_temp.check(v = 0, 'site supervisor sees Nyamata');
  select count(*) into v from public.sales;                                    n := n + pg_temp.check(v = 0, 'site supervisor sees sales');
  select count(*) into v from public.products where division_id = hw;          n := n + pg_temp.check(v > 0, 'site supervisor can pick Hardware materials');

  -- Storekeeper: Hardware + Trading, not Industrial
  perform pg_temp.as_user('store@demo.cungastock.rw');
  select count(*) into v from public.stock_movements where division_id = ip;   n := n + pg_temp.check(v = 0, 'storekeeper sees Industrial stock');
  select count(*) into v from public.stock_movements where division_id = tr;   n := n + pg_temp.check(v > 0, 'storekeeper sees Trading stock');

  -- Cashier: sells in Hardware; a big discount waits for the owner
  perform pg_temp.as_user('cashier@demo.cungastock.rw');
  select count(*) into v from public.sales where division_id <> hw;            n := n + pg_temp.check(v = 0, 'cashier sees other sales');
  r := public.create_sale(jsonb_build_object('division_id', hw, 'location_id', (select id from public.locations where code = 'HW-SHOP-GSZ'),
         'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where sku = 'HW-0036'), 'qty', 2))
       , 'discount_amount', 10000, 'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 30000))));
  n := n + pg_temp.check(r->>'status' = 'pending_approval', 'discount above 5% waits for approval');
  failed := false;
  begin perform public.admin_create_user(jsonb_build_object('email', 'x@y.rw', 'password', '12345678')); exception when others then failed := true; end;
  n := n + pg_temp.check(failed, 'cashier creates users');

  -- Accountant: every division, no user management
  perform pg_temp.as_user('accountant@demo.cungastock.rw');
  select count(distinct division_id) into v from public.sales;                 n := n + pg_temp.check(v = 3, 'accountant sees sales of all selling divisions');
  failed := false;
  begin perform public.admin_create_user(jsonb_build_object('email', 'x@y.rw', 'password', '12345678')); exception when others then failed := true; end;
  n := n + pg_temp.check(failed, 'accountant creates users');

  -- Owner approves the cashier's discount: the sale completes and stock moves
  perform pg_temp.as_user('owner@demo.cungastock.rw');
  select count(*) into v from public.approval_requests where status = 'pending';  n := n + pg_temp.check(v >= 7, 'owner sees every pending approval');
  select coalesce(sum(qty), 0) into v from public.stock_movements where product_id = (select id from public.products where sku = 'HW-0036');
  perform public.decide_approval((r->>'approval_id')::uuid, true, null);
  select coalesce(sum(qty), 0) into v2 from public.stock_movements where product_id = (select id from public.products where sku = 'HW-0036');
  n := n + pg_temp.check(v2 = v - 2, 'approved sale takes the stock');
  n := n + pg_temp.check((select status from public.sales where id = (r->>'id')::uuid) = 'completed', 'approved sale is completed');

  -- The ledger cannot be edited, by anyone
  reset role;
  failed := false;
  begin update public.stock_movements set qty = qty where id = (select id from public.stock_movements limit 1); exception when others then failed := true; end;
  n := n + pg_temp.check(failed, 'stock ledger is editable');

  -- Not signed in: nothing
  execute 'set local role anon';
  failed := false;
  begin select count(*) into v from public.sales; exception when others then failed := true; end;
  n := n + pg_temp.check(failed or v = 0, 'anonymous visitor reads sales');
  reset role;

  raise notice 'ALL % CHECKS PASSED', n;
  perform set_config('test.result', format('ALL %s CHECKS PASSED', n), true);
end $$;

select current_setting('test.result') as result;
rollback;
