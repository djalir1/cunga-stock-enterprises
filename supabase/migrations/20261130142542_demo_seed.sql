-- Demo data for the 9 demo accounts (password Demo@2026), 90 days of realistic activity across the 4 divisions.
-- Run with supabase/seed.sql:  select private.reset_demo_data();  then the seed_demo_* functions in order.
-- The functions act as a demo user (JWT claim) so the real business functions, permission checks and "who did it"
-- columns work exactly as in the app. SQL editor / seed only: never callable from the API.

create or replace function private.demo_as(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select user_id into v_id from public.profiles where email = p_email;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  return v_id;
end $$;

create or replace function private.demo_ts(p_days_ago int, p_hour numeric default null) returns timestamptz
language sql volatile set search_path = '' as $$
  -- never in the future (sales "today" stop at the current time)
  select least(now() - interval '5 minutes', (((now() at time zone 'Africa/Kigali')::date - p_days_ago) + time '07:30'
          + coalesce(p_hour, random() * 10) * interval '1 hour') at time zone 'Africa/Kigali')
$$;

create or replace function private.demo_day(p_days_ago int) returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Kigali')::date - p_days_ago $$;

create or replace function private.demo_loc(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.locations where code = p_code $$;

create or replace function private.demo_cust(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.customers where name = p_name $$;

create or replace function private.demo_sup(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.suppliers where name = p_name $$;

create or replace function private.demo_prod(p_sku text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from public.products where sku = p_sku $$;

-- A completed sale with its lines (quantities capped to the stock there), paid in part or in full
create or replace function private.demo_sale(p_div uuid, p_loc uuid, p_cust uuid, p_kind text, p_at timestamptz, p_lines jsonb,
  p_paid_ratio numeric, p_method text, p_export text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_l jsonb; v_p public.products; v_level text := 'retail'; v_terms int := 0; v_qty numeric; v_avail numeric;
  v_factor numeric; v_price numeric; v_ok jsonb := '[]'; v_sub numeric := 0; v_vat numeric; v_paid numeric; v_grade text;
begin
  if p_cust is not null then select price_level, payment_terms_days into v_level, v_terms from public.customers where id = p_cust; end if;
  for v_l in select * from jsonb_array_elements(p_lines) loop
    select * into v_p from public.products where id = (v_l->>'product_id')::uuid;
    continue when v_p.id is null;
    v_factor := coalesce((v_l->>'factor')::numeric, 1);
    v_grade := nullif(v_l->>'grade', '');
    select coalesce(sum(qty), 0) into v_avail from public.stock_movements
     where product_id = v_p.id and location_id = p_loc and grade is not distinct from v_grade;
    v_qty := least((v_l->>'qty')::numeric, floor(v_avail / v_factor));
    continue when v_qty <= 0;
    select price into v_price from public.product_prices where product_id = v_p.id and price_level = v_level;
    if v_price is null then select price into v_price from public.product_prices where product_id = v_p.id and price_level = 'retail'; end if;
    continue when v_price is null;
    v_ok := v_ok || jsonb_build_object('p', v_p.id, 'u', coalesce(v_l->>'unit_code', v_p.base_unit), 'f', v_factor, 'q', v_qty,
      'price', round(v_price * v_factor, 2), 'vat', case when v_p.vat_applicable then 18 else 0 end, 'cost', v_p.cost_price, 'g', v_grade);
    v_sub := v_sub + round(v_qty * v_price * v_factor, 2);
  end loop;
  if jsonb_array_length(v_ok) = 0 then return null; end if;

  insert into public.sales (division_id, location_id, customer_id, kind, status, sale_date, due_date, price_level, is_export, destination)
  values (p_div, p_loc, p_cust, p_kind, 'pending_approval', p_at, (p_at at time zone 'Africa/Kigali')::date + coalesce(v_terms, 0),
          v_level, p_export is not null, p_export)
  returning id into v_id;
  insert into public.sale_lines (sale_id, product_id, unit_code, factor, qty, unit_price, vat_rate, line_total, unit_cost, grade)
  select v_id, (x->>'p')::uuid, x->>'u', (x->>'f')::numeric, (x->>'q')::numeric, (x->>'price')::numeric, (x->>'vat')::numeric,
         round((x->>'q')::numeric * (x->>'price')::numeric, 2), (x->>'cost')::numeric, x->>'g'
    from jsonb_array_elements(v_ok) x;
  select coalesce(sum(round(line_total * vat_rate / (100 + vat_rate), 2)), 0) into v_vat from public.sale_lines where sale_id = v_id and vat_rate > 0;
  update public.sales set subtotal = v_sub, vat_amount = v_vat, total = v_sub where id = v_id;
  v_paid := case when p_cust is null then v_sub else least(v_sub, round(v_sub * p_paid_ratio, -2)) end;
  perform private.complete_sale(v_id,
    case when v_paid > 0 then jsonb_build_array(jsonb_build_object('method', p_method, 'amount', v_paid)) else '[]'::jsonb end, p_at);
  return v_id;
end $$;

-- A random payment method (cash first, then MoMo)
create or replace function private.demo_method() returns text
language sql volatile set search_path = '' as $$
  select case when r < 0.5 then 'cash' when r < 0.78 then 'mtn_momo' when r < 0.9 then 'airtel_money' when r < 0.97 then 'bank' else 'cheque' end
  from (select random() as r) x
$$;

-- ═════════════════════ Base: accounts, locations, parties, catalogue, opening stock ═════════════════════
create or replace function private.seed_demo_base() returns void
language plpgsql security definer set search_path = '' as $$
declare u record; v_id uuid; v_hw uuid := private.division_id('hardware'); v_tr uuid := private.division_id('trading');
  v_cs uuid := private.division_id('construction'); v_ip uuid := private.division_id('industrial'); v_n int := 0; p record; v_pid uuid;
begin
  if auth.uid() is not null then perform private.fail('auth.not_allowed'); end if;
  perform setseed(0.2026);

  update public.company_settings set company_name = 'Multivariate Business Company Ltd', short_name = 'MVBC', tin = '108 765 432',
    address = 'Gasabo, Gisozi, Kigali, Rwanda', phone = '+250 788 286 743', email = 'info@mvbc.rw' where id = 1;

  -- Demo accounts
  for u in select * from (values
    ('owner@demo.cungastock.rw', 'Jean Bosco Nkurunziza', 'owner', '{}'::text[], '+250788100100'),
    ('accountant@demo.cungastock.rw', 'Aline Uwase', 'accountant', '{}'::text[], '+250788100101'),
    ('construction@demo.cungastock.rw', 'Eric Habimana', 'manager', '{construction}'::text[], '+250788100102'),
    ('hardware@demo.cungastock.rw', 'Claudine Mukamana', 'manager', '{hardware}'::text[], '+250788100103'),
    ('trading@demo.cungastock.rw', 'Olivier Niyonzima', 'manager', '{trading}'::text[], '+250788100104'),
    ('oil@demo.cungastock.rw', 'Diane Ingabire', 'manager', '{industrial}'::text[], '+250788100105'),
    ('cashier@demo.cungastock.rw', 'Fabrice Iradukunda', 'cashier', '{hardware}'::text[], '+250788100106'),
    ('store@demo.cungastock.rw', 'Theogene Bizimana', 'storekeeper', '{hardware,trading}'::text[], '+250788100107'),
    ('site@demo.cungastock.rw', 'Samuel Ndayisenga', 'site_supervisor', '{construction}'::text[], '+250788100108')
  ) x(email, name, role, divs, phone) loop
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                            created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', u.email,
            extensions.crypt('Demo@2026', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
            jsonb_build_object('full_name', u.name, 'role', u.role), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now());
    update public.profiles set role = u.role, full_name = u.name, phone = u.phone where user_id = v_id;
    insert into public.user_divisions (user_id, division_id) select v_id, d.id from public.divisions d where d.code = any(u.divs);
  end loop;

  -- Locations around Kigali + the Kayonza maize plant
  insert into public.locations (division_id, code, name, type, address) values
    (null, 'HQ-GSZ', 'Head office Gisozi', 'office', 'Gisozi, Gasabo, Kigali'),
    (v_hw, 'HW-SHOP-GSZ', 'Hardware shop Gisozi', 'shop', 'Gisozi sector, near the market'),
    (v_hw, 'HW-SHOP-KMR', 'Hardware shop Kimironko', 'shop', 'Kimironko, KG 11 Ave'),
    (v_hw, 'HW-WH-GKD', 'Hardware warehouse Gikondo', 'warehouse', 'Gikondo industrial area'),
    (v_tr, 'TR-WH-MSK', 'Commodity warehouse Masaka', 'warehouse', 'Masaka, Kicukiro'),
    (v_tr, 'TR-PLANT-KYZ', 'Kayonza maize plant', 'plant', 'Kayonza district, Eastern Province'),
    (v_ip, 'IP-DEPOT-SEZ', 'Oil depot Special Economic Zone', 'warehouse', 'Kigali SEZ, Masoro'),
    (v_cs, 'CS-SITE-KBG', 'Site Kibagabaga', 'site', 'Kibagabaga, Gasabo'),
    (v_cs, 'CS-SITE-RBR', 'Site Rebero', 'site', 'Rebero, Kicukiro'),
    (v_cs, 'CS-SITE-NYM', 'Site Nyamata', 'site', 'Nyamata, Bugesera');
  insert into public.user_sites (user_id, location_id)
  select p.user_id, l.id from public.profiles p, public.locations l
   where p.email = 'site@demo.cungastock.rw' and l.code in ('CS-SITE-KBG', 'CS-SITE-RBR');

  -- Suppliers
  insert into public.suppliers (name, kind, country, currency, phone, email, address) values
    ('Kigali Steel Mills Ltd', 'manufacturer', 'Rwanda', 'RWF', '+250788312450', 'sales@kigalisteel.rw', 'Masoro, Kigali SEZ'),
    ('Great Lakes Cement Distributors', 'local', 'Rwanda', 'RWF', '+250783455120', 'orders@glcement.rw', 'Gikondo'),
    ('East Africa Paints Ltd', 'manufacturer', 'Kenya', 'USD', '+254722310455', 'export@eapaints.co.ke', 'Nairobi'),
    ('Tiles & Sanitary World', 'importer', 'Rwanda', 'RWF', '+250788640981', 'info@tilesworld.rw', 'Nyabugogo'),
    ('Umucyo Electrical Supplies', 'local', 'Rwanda', 'RWF', '+250722118809', null, 'Nyarugenge'),
    ('Kayonza Maize Growers Cooperative', 'cooperative', 'Rwanda', 'RWF', '+250787551204', null, 'Kayonza'),
    ('Abahuzamugambi Farmers Coop (Gatsibo)', 'cooperative', 'Rwanda', 'RWF', '+250789004312', null, 'Gatsibo'),
    ('Nyagatare Beans Traders', 'trader', 'Rwanda', 'RWF', '+250733205617', null, 'Nyagatare'),
    ('Lahore Rice Exporters (Pvt) Ltd', 'foreign', 'Pakistan', 'USD', '+924235760012', 'export@lahorerice.pk', 'Lahore, Pakistan'),
    ('Mekong Rice Trading Co.', 'foreign', 'Vietnam', 'USD', '+842838221970', 'sales@mekongrice.vn', 'Ho Chi Minh City, Vietnam'),
    ('Mombasa Edible Oils Ltd', 'manufacturer', 'Kenya', 'USD', '+254733610208', 'orders@mombasaoils.co.ke', 'Mombasa, Kenya'),
    ('Rusumo Clearing & Forwarding', 'service', 'Rwanda', 'RWF', '+250788771290', 'ops@rusumoclearing.rw', 'Kigali');

  -- Customers (one shared list)
  insert into public.customers (name, kind, phone, email, price_level, credit_limit, payment_terms_days, address) values
    ('Umubano Construction Ltd', 'contractor', '+250788421105', 'accounts@umubano.rw', 'contractor', 8000000, 30, 'Remera'),
    ('Kigali Builders & Partners', 'contractor', '+250788530771', 'finance@kigalibuilders.rw', 'contractor', 12000000, 30, 'Kacyiru'),
    ('Ineza Engineering', 'contractor', '+250783114902', null, 'contractor', 5000000, 30, 'Kicukiro'),
    ('Horizon Roads Rwanda', 'contractor', '+250722870044', 'ap@horizonroads.rw', 'contractor', 15000000, 45, 'Gikondo'),
    ('Gisozi Hardware Point', 'shop', '+250788900311', null, 'wholesale', 3000000, 14, 'Gisozi'),
    ('Nyabugogo Building Supplies', 'shop', '+250785662310', null, 'wholesale', 4000000, 14, 'Nyabugogo'),
    ('Kanombe Fundi Shop', 'shop', '+250729110285', null, 'wholesale', 1500000, 14, 'Kanombe'),
    ('Jean Paul Mugabo', 'individual', '+250788234567', null, 'retail', 500000, 7, 'Kibagabaga'),
    ('Kimironko Fresh Mart', 'supermarket', '+250788771045', 'buying@freshmart.rw', 'wholesale', 6000000, 30, 'Kimironko'),
    ('Nyamirambo Family Supermarket', 'supermarket', '+250786330918', null, 'wholesale', 4000000, 30, 'Nyamirambo'),
    ('Kivu Hills Hotel', 'hotel', '+250788665201', 'stores@kivuhills.rw', 'wholesale', 3000000, 30, 'Rubavu'),
    ('Akagera Lodge & Restaurant', 'hotel', '+250784410672', null, 'wholesale', 2000000, 30, 'Kayonza'),
    ('Huye Oil Distributors', 'distributor', '+250788120456', 'orders@huyeoil.rw', 'contractor', 15000000, 30, 'Huye'),
    ('Musanze Foods Distribution', 'distributor', '+250788540318', null, 'contractor', 12000000, 30, 'Musanze'),
    ('Rusizi Wholesale Traders', 'distributor', '+250787650229', null, 'contractor', 8000000, 21, 'Rusizi'),
    ('Rwamagana Grocers Union', 'distributor', '+250789345671', null, 'contractor', 6000000, 21, 'Rwamagana'),
    ('Kigali Grain Wholesalers', 'shop', '+250788221930', null, 'wholesale', 10000000, 21, 'Nyabugogo'),
    ('Goma Grain Buyers SARL', 'exporter', '+243997120443', 'achats@gomagrain.cd', 'contractor', 20000000, 30, 'Goma, DRC'),
    ('Bujumbura Food Imports', 'exporter', '+25779330211', null, 'contractor', 15000000, 30, 'Bujumbura, Burundi'),
    ('Ecole Secondaire de Kayonza', 'institution', '+250788903355', null, 'wholesale', 4000000, 30, 'Kayonza'),
    ('Rwanda Defence Canteen Kanombe', 'institution', '+250788902210', null, 'wholesale', 10000000, 45, 'Kanombe'),
    ('Marie Claire Uwimana', 'individual', '+250788411903', null, 'retail', 0, 0, 'Kibagabaga'),
    ('Dr. Patrick Rwigema', 'individual', '+250788650114', null, 'retail', 0, 0, 'Rebero'),
    ('Alice Mutoni', 'individual', '+250788310776', null, 'retail', 0, 0, 'Kicukiro'),
    ('Emmanuel Nsengiyumva', 'individual', '+250788775320', null, 'retail', 0, 0, 'Remera'),
    ('Agnes Mukeshimana', 'individual', '+250783201145', null, 'retail', 0, 0, 'Nyamata'),
    ('Kibagabaga Pharmacy Ltd', 'shop', '+250788560221', null, 'retail', 0, 0, 'Kibagabaga'),
    ('Bugesera Agro-Dealers', 'shop', '+250788119987', null, 'retail', 0, 0, 'Nyamata'),
    ('Tech Hub Rwanda Ltd', 'other', '+250788442390', 'office@techhub.rw', 'retail', 0, 0, 'Kacyiru'),
    ('Isimbi Cafe & Bakery', 'other', '+250785210908', null, 'retail', 0, 0, 'Nyamata');

  -- Hardware catalogue (~150 items): category, name, base unit, cost
  for p in select * from (values
    ('Cement', 'Cement 32.5R 50 kg', 'bag', 10500), ('Cement', 'Cement 42.5N 50 kg', 'bag', 11800), ('Cement', 'White cement 25 kg', 'bag', 14000),
    ('Cement', 'Ready-mix mortar 25 kg', 'bag', 8500), ('Cement', 'Tile adhesive 20 kg', 'bag', 9500), ('Cement', 'Tile grout 5 kg', 'bag', 4200),
    ('Steel', 'Iron bar Y8 (12 m)', 'pc', 4500), ('Steel', 'Iron bar Y10 (12 m)', 'pc', 6800), ('Steel', 'Iron bar Y12 (12 m)', 'pc', 9800),
    ('Steel', 'Iron bar Y14 (12 m)', 'pc', 13500), ('Steel', 'Iron bar Y16 (12 m)', 'pc', 17500), ('Steel', 'Iron bar Y20 (12 m)', 'pc', 27500),
    ('Steel', 'Binding wire 25 kg', 'roll', 38000), ('Steel', 'BRC mesh A142', 'sheet', 52000), ('Steel', 'Steel tube 25x25 (6 m)', 'pc', 11500),
    ('Steel', 'Steel tube 40x40 (6 m)', 'pc', 17800), ('Steel', 'Angle line 40x40 (6 m)', 'pc', 15600), ('Steel', 'Flat bar 25 mm (6 m)', 'pc', 6900),
    ('Roofing', 'Iron sheet G28 plain 3 m', 'sheet', 12500), ('Roofing', 'Iron sheet G28 blue 3 m', 'sheet', 14200), ('Roofing', 'Iron sheet G28 red 3 m', 'sheet', 14200),
    ('Roofing', 'Iron sheet G28 green 3 m', 'sheet', 14200), ('Roofing', 'Iron sheet G30 plain 3 m', 'sheet', 10800), ('Roofing', 'Iron sheet G30 blue 3 m', 'sheet', 12300),
    ('Roofing', 'Iron sheet G30 red 3 m', 'sheet', 12300), ('Roofing', 'Iron sheet G30 green 3 m', 'sheet', 12300), ('Roofing', 'Iron sheet G32 plain 3 m', 'sheet', 9200),
    ('Roofing', 'Iron sheet G32 blue 3 m', 'sheet', 10400), ('Roofing', 'Iron sheet G32 red 3 m', 'sheet', 10400), ('Roofing', 'Iron sheet G32 green 3 m', 'sheet', 10400),
    ('Roofing', 'Ridge cap 2 m', 'pc', 6200), ('Roofing', 'Roofing nails', 'kg', 2600), ('Roofing', 'Gutter PVC 3 m', 'pc', 9800), ('Roofing', 'Downpipe PVC 3 m', 'pc', 7400),
    ('Paint', 'Emulsion paint white 1 L', 'pc', 3800), ('Paint', 'Emulsion paint white 4 L', 'pc', 13500), ('Paint', 'Emulsion paint white 20 L', 'pc', 58000),
    ('Paint', 'Gloss paint 1 L', 'pc', 5200), ('Paint', 'Gloss paint 4 L', 'pc', 18900), ('Paint', 'Gloss paint 20 L', 'pc', 82000),
    ('Paint', 'Undercoat 1 L', 'pc', 3400), ('Paint', 'Undercoat 4 L', 'pc', 12100), ('Paint', 'Undercoat 20 L', 'pc', 52000),
    ('Paint', 'Wood varnish 1 L', 'pc', 6100), ('Paint', 'Wood varnish 4 L', 'pc', 21800), ('Paint', 'Anti-rust primer 4 L', 'pc', 16500),
    ('Paint', 'Road marking paint 20 L', 'pc', 96000), ('Paint', 'Paint brush 4"', 'pc', 1800), ('Paint', 'Paint roller 9"', 'pc', 3500),
    ('Tiles', 'Floor tiles 40x40 (box 1.6 m²)', 'box', 11800), ('Tiles', 'Floor tiles 60x60 (box 1.44 m²)', 'box', 16400), ('Tiles', 'Wall tiles 25x40 (box 1.5 m²)', 'box', 10900),
    ('Tiles', 'Porcelain tiles 60x60 (box)', 'box', 24500), ('Tiles', 'Outdoor tiles 30x30 (box)', 'box', 9900), ('Tiles', 'Tile spacers 3 mm (pack)', 'pc', 900),
    ('Plumbing', 'PVC pipe 1/2" (6 m)', 'pc', 2900), ('Plumbing', 'PVC pipe 3/4" (6 m)', 'pc', 3700), ('Plumbing', 'PVC pipe 1" (6 m)', 'pc', 5100),
    ('Plumbing', 'PVC pipe 2" (6 m)', 'pc', 8900), ('Plumbing', 'PVC pipe 3" (6 m)', 'pc', 14500), ('Plumbing', 'PVC pipe 4" (6 m)', 'pc', 19800),
    ('Plumbing', 'PPR pipe 20 mm (4 m)', 'pc', 3300), ('Plumbing', 'PPR pipe 25 mm (4 m)', 'pc', 4600), ('Plumbing', 'PPR pipe 32 mm (4 m)', 'pc', 6800),
    ('Plumbing', 'Elbow 1/2"', 'pc', 350), ('Plumbing', 'Elbow 3/4"', 'pc', 450), ('Plumbing', 'Elbow 1"', 'pc', 700),
    ('Plumbing', 'Tee 1/2"', 'pc', 400), ('Plumbing', 'Tee 3/4"', 'pc', 550), ('Plumbing', 'Tee 1"', 'pc', 850),
    ('Plumbing', 'Kitchen tap', 'pc', 9500), ('Plumbing', 'Garden tap', 'pc', 3200), ('Plumbing', 'Basin mixer', 'pc', 18500),
    ('Plumbing', 'Water tank 500 L', 'pc', 92000), ('Plumbing', 'Water tank 1000 L', 'pc', 158000), ('Plumbing', 'Water tank 2000 L', 'pc', 295000),
    ('Plumbing', 'Water tank 5000 L', 'pc', 690000), ('Plumbing', 'Toilet set (close coupled)', 'set', 78000), ('Plumbing', 'Wash basin with pedestal', 'set', 42000),
    ('Plumbing', 'Shower set', 'set', 26500), ('Plumbing', 'PVC solvent cement 500 ml', 'pc', 4100), ('Plumbing', 'Thread seal tape', 'pc', 300),
    ('Electrical', 'Cable 1.5 mm² (100 m)', 'roll', 32000), ('Electrical', 'Cable 2.5 mm² (100 m)', 'roll', 49000), ('Electrical', 'Cable 4 mm² (100 m)', 'roll', 76000),
    ('Electrical', 'Cable 6 mm² (100 m)', 'roll', 112000), ('Electrical', 'Switch 1-gang', 'pc', 1500), ('Electrical', 'Switch 2-gang', 'pc', 2200),
    ('Electrical', 'Socket single', 'pc', 2100), ('Electrical', 'Socket double', 'pc', 3300), ('Electrical', 'LED bulb 9 W', 'pc', 1600),
    ('Electrical', 'LED bulb 15 W', 'pc', 2400), ('Electrical', 'Circuit breaker 16 A', 'pc', 4200), ('Electrical', 'Circuit breaker 32 A', 'pc', 4900),
    ('Electrical', 'Distribution box 8-way', 'pc', 24500), ('Electrical', 'Conduit pipe 20 mm (3 m)', 'pc', 900), ('Electrical', 'Conduit pipe 25 mm (3 m)', 'pc', 1200),
    ('Tools', 'Claw hammer', 'pc', 5200), ('Tools', 'Sledge hammer 4 kg', 'pc', 14500), ('Tools', 'Spade', 'pc', 4800), ('Tools', 'Pickaxe', 'pc', 7300),
    ('Tools', 'Wheelbarrow', 'pc', 48000), ('Tools', 'Bricklaying trowel', 'pc', 2900), ('Tools', 'Plastering float', 'pc', 3600), ('Tools', 'Spirit level 60 cm', 'pc', 6800),
    ('Tools', 'Tape measure 5 m', 'pc', 2700), ('Tools', 'Tape measure 30 m', 'pc', 9500), ('Tools', 'Hacksaw', 'pc', 4100), ('Tools', 'Hand saw', 'pc', 5600),
    ('Tools', 'Electric drill 13 mm', 'pc', 46000), ('Tools', 'Angle grinder 115 mm', 'pc', 52000), ('Tools', 'Cutting disc 115 mm', 'pc', 900),
    ('Tools', 'Ladder 3 m aluminium', 'pc', 58000), ('Safety', 'Safety helmet', 'pc', 3800), ('Safety', 'Safety boots', 'pair', 16500),
    ('Safety', 'Work gloves', 'pair', 1400), ('Safety', 'Dust masks (box of 50)', 'box', 7200), ('Safety', 'Reflective vest', 'pc', 2600),
    ('Fasteners', 'Nails 1"', 'kg', 2300), ('Fasteners', 'Nails 2"', 'kg', 2100), ('Fasteners', 'Nails 3"', 'kg', 2000), ('Fasteners', 'Nails 4"', 'kg', 2000),
    ('Fasteners', 'Nails 6"', 'kg', 2100), ('Fasteners', 'Wood screws 1.5" (box 200)', 'box', 3900), ('Fasteners', 'Gypsum screws 25 mm (box 1000)', 'box', 8800),
    ('Fasteners', 'Roofing screws (box 100)', 'box', 7600), ('Fasteners', 'Bolt & nut M10', 'pc', 250), ('Fasteners', 'Bolt & nut M12', 'pc', 380),
    ('Timber & boards', 'Plywood 12 mm', 'sheet', 27500), ('Timber & boards', 'Plywood 18 mm', 'sheet', 38500), ('Timber & boards', 'MDF board 16 mm', 'sheet', 31000),
    ('Timber & boards', 'Timber 2x4 (4 m)', 'pc', 4600), ('Timber & boards', 'Timber 2x3 (4 m)', 'pc', 3700), ('Timber & boards', 'Timber post 4x4 (4 m)', 'pc', 9200),
    ('Timber & boards', 'Gypsum board 12 mm', 'sheet', 9800), ('Timber & boards', 'PVC ceiling board (5.95 m)', 'pc', 7200),
    ('Doors & windows', 'Steel door 90x210', 'pc', 168000), ('Doors & windows', 'Flush door 80x210', 'pc', 54000), ('Doors & windows', 'Window frame steel 120x120', 'pc', 62000),
    ('Doors & windows', 'Clear glass 4 mm', 'm', 14500), ('Doors & windows', 'Door lock set', 'set', 12800), ('Doors & windows', 'Padlock 50 mm', 'pc', 3900),
    ('Aggregates', 'River sand', 't', 18000), ('Aggregates', 'Gravel 3/4"', 't', 24000), ('Aggregates', 'Quarry stones', 't', 15000),
    ('Aggregates', 'Hollow block 15 cm', 'pc', 650), ('Aggregates', 'Hollow block 20 cm', 'pc', 780), ('Aggregates', 'Burnt clay bricks', 'pc', 120),
    ('Fencing', 'Chain link fence 1.8 m (20 m roll)', 'roll', 64000), ('Fencing', 'Barbed wire (500 m roll)', 'roll', 41000),
    ('Waterproofing', 'DPC roll 30 cm', 'roll', 14800), ('Waterproofing', 'Waterproof membrane (10 m²)', 'roll', 46000), ('Waterproofing', 'Silicone sealant tube', 'pc', 3100)
  ) x(cat, name, unit, cost) loop
    v_n := v_n + 1;
    insert into public.products (division_id, sku, barcode, name, category, base_unit, cost_price, vat_applicable, reorder_level)
    values (v_hw, 'HW-' || lpad(v_n::text, 4, '0'), '6170' || lpad((100000 + v_n * 37)::text, 8, '0'), p.name, p.cat, p.unit, p.cost, true, 0)
    returning id into v_pid;
    insert into public.product_prices (product_id, price_level, price) values
      (v_pid, 'retail', round(p.cost * 1.25, -1)), (v_pid, 'wholesale', round(p.cost * 1.16, -1)), (v_pid, 'contractor', round(p.cost * 1.12, -1));
  end loop;
  -- Cement also sells by tonne (20 bags)
  insert into public.product_units (product_id, unit_code, label, factor)
  select id, 't', 'Tonne (20 bags)', 20 from public.products where sku in ('HW-0001', 'HW-0002');

  -- Commodities (kg; rice by grade)
  for p in select * from (values
    ('TR-RICE-PK', 'Rice Pakistan IRRI-6 (long grain)', 'Rice', 1050, 1500, 1380, 1320, true),
    ('TR-RICE-VN', 'Rice Vietnam Jasmine', 'Rice', 1180, 1700, 1560, 1480, true),
    ('TR-BEAN-RED', 'Red beans (Kinyamunyu)', 'Beans', 760, 1050, 960, 920, false),
    ('TR-BEAN-YEL', 'Yellow beans (Mutiki)', 'Beans', 860, 1200, 1100, 1050, false),
    ('TR-BEAN-SUG', 'Sugar beans', 'Beans', 820, 1150, 1050, 1000, false),
    ('TR-MAIZE', 'Maize grain (dry)', 'Maize', 390, 520, 480, 460, false),
    ('TR-KAWUNGA', 'Kawunga maize flour', 'Maize flour', 560, 850, 780, 740, false),
    ('TR-BRAN', 'Maize bran (animal feed)', 'By-products', 230, 300, 270, 260, false)
  ) x(sku, name, cat, cost, retail, wholesale, contractor, graded) loop
    insert into public.products (division_id, sku, name, category, base_unit, cost_price, vat_applicable, reorder_level, track_grades, track_batches)
    values (v_tr, p.sku, p.name, p.cat, 'kg', p.cost, false, 0, p.graded, p.graded) returning id into v_pid;
    insert into public.product_prices (product_id, price_level, price) values (v_pid, 'retail', p.retail), (v_pid, 'wholesale', p.wholesale), (v_pid, 'contractor', p.contractor);
    insert into public.product_units (product_id, unit_code, label, factor) values (v_pid, 'bag', 'Bag 25 kg', 25), (v_pid, 'bag', 'Bag 50 kg', 50), (v_pid, 't', 'Tonne', 1000);
  end loop;

  -- Cooking oil: 3 brands × pack sizes, sold by piece or carton; plus bulk by the litre
  v_n := 0;
  for p in select * from (values
    ('Zahabu Sunflower Oil', 1, 12, 2450), ('Zahabu Sunflower Oil', 3, 6, 7050), ('Zahabu Sunflower Oil', 5, 4, 11500), ('Zahabu Sunflower Oil', 20, 1, 44500),
    ('Ubuki Vegetable Oil', 1, 12, 2150), ('Ubuki Vegetable Oil', 3, 6, 6200), ('Ubuki Vegetable Oil', 5, 4, 10100), ('Ubuki Vegetable Oil', 20, 1, 39500),
    ('Golden Palm Cooking Oil', 1, 12, 1950), ('Golden Palm Cooking Oil', 3, 6, 5600), ('Golden Palm Cooking Oil', 5, 4, 9200), ('Golden Palm Cooking Oil', 20, 1, 35800)
  ) x(brand, litres, per_carton, cost) loop
    v_n := v_n + 1;
    insert into public.products (division_id, sku, barcode, name, category, brand, pack_size, base_unit, cost_price, vat_applicable, reorder_level)
    values (v_ip, 'IP-' || lpad(v_n::text, 3, '0'), '6170900' || lpad(v_n::text, 5, '0'), p.brand || ' ' || p.litres || ' L', 'Cooking oil', p.brand,
            p.litres || ' L', case when p.litres = 20 then 'jerrycan' else 'bottle' end, p.cost, true, 0)
    returning id into v_pid;
    insert into public.product_prices (product_id, price_level, price) values
      (v_pid, 'retail', round(p.cost * 1.22, -1)), (v_pid, 'wholesale', round(p.cost * 1.13, -1)), (v_pid, 'contractor', round(p.cost * 1.09, -1));
    if p.per_carton > 1 then
      insert into public.product_units (product_id, unit_code, label, factor) values (v_pid, 'carton', 'Carton of ' || p.per_carton, p.per_carton);
    end if;
  end loop;
  insert into public.products (division_id, sku, name, category, brand, pack_size, base_unit, cost_price, vat_applicable, reorder_level)
  values (v_ip, 'IP-BULK', 'Vegetable oil bulk', 'Cooking oil', 'Bulk', 'Bulk', 'l', 1720, true, 0) returning id into v_pid;
  insert into public.product_prices (product_id, price_level, price) values (v_pid, 'retail', 2100), (v_pid, 'wholesale', 1950), (v_pid, 'contractor', 1880);
  insert into public.product_units (product_id, unit_code, label, factor) values (v_pid, 'l', 'Drum 200 L', 200);
end $$;

-- ═════════════════════ Hardware: opening stock, purchases, transfers, 90 days of POS ═════════════════════
create or replace function private.seed_demo_hardware() returns void
language plpgsql security definer set search_path = '' as $$
declare v_div uuid := private.division_id('hardware'); v_wh uuid := private.demo_loc('HW-WH-GKD');
  v_s1 uuid := private.demo_loc('HW-SHOP-GSZ'); v_s2 uuid := private.demo_loc('HW-SHOP-KMR'); p record; d int; i int; n int;
  v_lines jsonb; v_cust uuid; v_shop uuid; v_res jsonb; v_po record; v_custs uuid[]; v_maxq numeric;
begin
  perform setseed(0.11);
  perform private.demo_as('store@demo.cungastock.rw');
  -- Opening stock 90 days ago: warehouse + both shops, roughly 2–3 months of sales
  for p in select * from public.products where division_id = v_div loop
    v_maxq := case when p.cost_price < 1000 then 900 when p.cost_price < 5000 then 260 when p.cost_price < 20000 then 120 when p.cost_price < 100000 then 30 else 8 end;
    perform private.post_movement(v_div, v_wh, p.id, round(v_maxq * (1.2 + random())), 'opening', p.cost_price, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
    perform private.post_movement(v_div, v_s1, p.id, round(v_maxq * (0.5 + random() * 0.5)), 'opening', p.cost_price, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
    perform private.post_movement(v_div, v_s2, p.id, round(v_maxq * (0.4 + random() * 0.5)), 'opening', p.cost_price, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  end loop;

  select array_agg(id) into v_custs from public.customers where kind in ('contractor', 'shop', 'individual') and credit_limit > 0;

  for d in reverse 89..0 loop
    -- Fortnightly purchase from a supplier, received at the warehouse (partly when it's the last one)
    if d % 14 = 6 then
      perform private.demo_as('hardware@demo.cungastock.rw');
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.profiles where email = 'owner@demo.cungastock.rw'), 'role', 'authenticated')::text, true);
      v_res := private.save_purchase_order(jsonb_build_object('division_id', v_div, 'location_id', v_wh,
        'supplier_id', case (d / 14) % 3 when 0 then private.demo_sup('Kigali Steel Mills Ltd') when 1 then private.demo_sup('Great Lakes Cement Distributors') else private.demo_sup('Tiles & Sanitary World') end,
        'order_date', private.demo_day(d), 'lines', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', greatest(10, round(400000 / cost_price)), 'unit_cost', cost_price))
          from (select id, cost_price from public.products where division_id = v_div and category = case (d / 14) % 3 when 0 then 'Steel' when 1 then 'Cement' else 'Tiles' end) z)));
      perform private.demo_as('store@demo.cungastock.rw');
      perform private.receive_goods(jsonb_build_object('po_id', v_res->>'id', 'location_id', v_wh, 'received_at', private.demo_ts(greatest(d - 2, 0)),
        'supplier_invoice_no', 'SI-' || (2400 + d), 'lines', (select jsonb_agg(jsonb_build_object('po_line_id', l.id, 'qty', case when d < 10 then floor(l.qty * 0.6) else l.qty end))
          from public.purchase_order_lines l where l.po_id = (v_res->>'id')::uuid)));
    end if;
    -- Weekly restock of both shops from the warehouse
    if d % 7 = 3 then
      perform private.demo_as('store@demo.cungastock.rw');
      for v_shop in select unnest(array[v_s1, v_s2]) loop
        select jsonb_agg(jsonb_build_object('product_id', id, 'qty', q)) into v_lines from (
          select p2.id, greatest(1, round(case when p2.cost_price < 5000 then 40 when p2.cost_price < 20000 then 15 else 3 end * random())) as q
            from public.products p2 where p2.division_id = v_div order by random() limit 25) z;
        perform private.do_transfer(jsonb_build_object('from_location_id', v_wh, 'to_location_id', v_shop, 'lines', v_lines, 'at', private.demo_ts(d, 0.5)), false);
      end loop;
    end if;
    -- Shop sales: fewer on Sunday
    perform private.demo_as('cashier@demo.cungastock.rw');
    n := case when extract(dow from private.demo_day(d)) = 0 then 6 else 12 + floor(random() * 10)::int end;
    for i in 1..n loop
      v_shop := case when random() < 0.58 then v_s1 else v_s2 end;
      v_cust := case when random() < 0.3 then v_custs[1 + floor(random() * array_length(v_custs, 1))::int] end;
      select jsonb_agg(jsonb_build_object('product_id', id, 'qty', q)) into v_lines from (
        select p2.id, greatest(1, ceil(random() * case when p2.cost_price < 1000 then 30 when p2.cost_price < 5000 then 12
                  when p2.cost_price < 20000 then case when v_cust is null then 6 else 25 end else 2 end)) as q
          from public.products p2 where p2.division_id = v_div
         order by -ln(random()) / (1 + 40000.0 / greatest(p2.cost_price, 100)) limit (1 + floor(random() * 4))::int) z;
      perform private.demo_sale(v_div, v_shop, v_cust, 'pos', private.demo_ts(d), v_lines,
        case when v_cust is null then 1 when random() < 0.45 then 1 when random() < 0.5 then 0.5 else 0 end, private.demo_method());
    end loop;
  end loop;

  -- Contractors pay part of what they owe (on account, oldest first)
  perform private.demo_as('accountant@demo.cungastock.rw');
  for v_cust in select distinct customer_id from public.sales where division_id = v_div and balance > 0 and customer_id is not null loop
    for i in 1..3 loop
      perform private.allocate_fifo(private.add_payment('in', v_div, v_s1, case when random() < 0.6 then 'bank' else 'mtn_momo' end,
        greatest(10000, round((select coalesce(sum(balance), 0) from public.sales where customer_id = v_cust and division_id = v_div and status = 'completed'
                                and sale_date < private.demo_ts(20 + i * 15, 0)) * 0.7, -3)),
        v_cust, null, null, 'Transfer ' || (5000 + i), 'On account', private.demo_ts(15 + (3 - i) * 20)))
      from (select 1) z where exists (select 1 from public.sales where customer_id = v_cust and division_id = v_div and balance > 0 and sale_date < private.demo_ts(20 + i * 15, 0));
    end loop;
  end loop;
  -- Pay most supplier bills
  for v_po in select * from public.supplier_bills where division_id = v_div and bill_date < private.demo_day(10) loop
    perform private.add_payment('out', v_div, v_wh, 'bank', v_po.amount, null, v_po.supplier_id, null, 'Bank transfer', null,
      (v_po.bill_date + 20)::timestamptz, null, null, v_po.id);
  end loop;
end $$;

-- ═════════════════════ Commodity Trading: imports, local purchases, milling, wholesale and export ═════════════════════
create or replace function private.seed_demo_trading() returns void
language plpgsql security definer set search_path = '' as $$
declare v_div uuid := private.division_id('trading'); v_wh uuid := private.demo_loc('TR-WH-MSK'); v_pl uuid := private.demo_loc('TR-PLANT-KYZ');
  v_rice_pk uuid := private.demo_prod('TR-RICE-PK'); v_rice_vn uuid := private.demo_prod('TR-RICE-VN'); v_maize uuid := private.demo_prod('TR-MAIZE');
  v_flour uuid := private.demo_prod('TR-KAWUNGA'); v_bran uuid := private.demo_prod('TR-BRAN'); v_s1 uuid; v_s2 uuid; v_s3 uuid;
  d int; i int; v_in numeric; v_cust uuid; v_lines jsonb; v_g text; v_custs uuid[]; v_exp text; v_loc uuid; v_bill record;
begin
  perform setseed(0.33);
  perform private.demo_as('trading@demo.cungastock.rw');
  -- Opening stock of rice and beans at Masaka, maize at the plant
  perform private.post_movement(v_div, v_wh, v_rice_pk, 40000, 'opening', 1020, '1', 'SHP-OPEN-PK', 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, v_rice_pk, 50000, 'opening', 960, '2', 'SHP-OPEN-PK', 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, v_rice_pk, 25000, 'opening', 880, '3', 'SHP-OPEN-PK', 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, v_rice_vn, 15000, 'opening', 1160, '1', 'SHP-OPEN-VN', 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, private.demo_prod('TR-BEAN-RED'), 9000, 'opening', 760, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, private.demo_prod('TR-BEAN-YEL'), 6000, 'opening', 860, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_wh, private.demo_prod('TR-BEAN-SUG'), 4000, 'opening', 820, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_pl, v_maize, 25000, 'opening', 390, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  perform private.post_movement(v_div, v_pl, v_flour, 6000, 'opening', 560, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));

  -- Import 1: Pakistan rice, arrived 52 days ago (in warehouse)
  insert into public.shipments (division_id, supplier_id, origin_country, port, container_no, status, order_date, shipped_date, expected_arrival,
                                warehouse_id, currency, fx_rate, notes)
  values (v_div, private.demo_sup('Lahore Rice Exporters (Pvt) Ltd'), 'Pakistan', 'Dar es Salaam', 'MSKU 448812-3', 'clearing', private.demo_day(120),
          private.demo_day(98), private.demo_day(55), v_wh, 'USD', 1395, '3 x 20 ft containers, 75 t')
  returning id into v_s1;
  insert into public.shipment_lines (shipment_id, product_id, grade, qty, unit_price) values
    (v_s1, v_rice_pk, '1', 30000, 0.56), (v_s1, v_rice_pk, '2', 30000, 0.50), (v_s1, v_rice_pk, '3', 15000, 0.44);
  insert into public.shipment_costs (shipment_id, cost_type, amount, incurred_on, note) values
    (v_s1, 'freight', 9150000, private.demo_day(98), 'Sea freight Karachi → Dar es Salaam'),
    (v_s1, 'customs', 6840000, private.demo_day(57), 'EAC CET + RRA'),
    (v_s1, 'clearing', 1250000, private.demo_day(56), 'Rusumo Clearing & Forwarding'),
    (v_s1, 'inland_transport', 5400000, private.demo_day(55), 'Dar es Salaam → Kigali, 3 trucks'),
    (v_s1, 'insurance', 820000, private.demo_day(98), 'Marine cover'),
    (v_s1, 'storage', 390000, private.demo_day(56), 'Port storage 4 days');
  perform private.demo_as('owner@demo.cungastock.rw');
  perform private.receive_shipment(v_s1, private.demo_ts(52, 2));

  -- Import 2: Vietnam rice — late (expected 9 days ago, still clearing)
  insert into public.shipments (division_id, supplier_id, origin_country, port, container_no, status, order_date, shipped_date, expected_arrival,
                                warehouse_id, currency, fx_rate, notes)
  values (v_div, private.demo_sup('Mekong Rice Trading Co.'), 'Vietnam', 'Mombasa', 'TGHU 773105-0', 'clearing', private.demo_day(70),
          private.demo_day(44), private.demo_day(9), v_wh, 'USD', 1402, 'Delayed at Mombasa: documents re-checked')
  returning id into v_s2;
  insert into public.shipment_lines (shipment_id, product_id, grade, qty, unit_price) values (v_s2, v_rice_vn, '1', 25000, 0.68), (v_s2, v_rice_vn, '2', 25000, 0.61);
  insert into public.shipment_costs (shipment_id, cost_type, amount, incurred_on, note) values
    (v_s2, 'freight', 8720000, private.demo_day(44), 'Ho Chi Minh → Mombasa'), (v_s2, 'insurance', 690000, private.demo_day(44), 'Marine cover'),
    (v_s2, 'storage', 1150000, private.demo_day(3), 'Port storage (delay)');
  -- Import 3: Pakistan rice ordered, ships next week (on time)
  insert into public.shipments (division_id, supplier_id, origin_country, port, status, order_date, expected_arrival, warehouse_id, currency, fx_rate)
  values (v_div, private.demo_sup('Lahore Rice Exporters (Pvt) Ltd'), 'Pakistan', 'Dar es Salaam', 'ordered', private.demo_day(6),
          private.demo_day(-38), v_wh, 'USD', 1405) returning id into v_s3;
  insert into public.shipment_lines (shipment_id, product_id, grade, qty, unit_price) values (v_s3, v_rice_pk, '1', 40000, 0.57), (v_s3, v_rice_pk, '2', 20000, 0.51);

  select array_agg(id) into v_custs from public.customers where kind in ('shop', 'exporter', 'institution', 'supermarket', 'hotel', 'distributor');

  for d in reverse 89..0 loop
    -- Weekly maize from cooperatives to the plant, beans from traders to Masaka (farmers paid cash on the spot)
    if d % 7 = 1 then
      perform private.demo_as('store@demo.cungastock.rw');
      perform private.receive_goods(jsonb_build_object('division_id', v_div, 'location_id', v_pl, 'received_at', private.demo_ts(d, 1),
        'supplier_id', case when d % 14 = 1 then private.demo_sup('Kayonza Maize Growers Cooperative') else private.demo_sup('Abahuzamugambi Farmers Coop (Gatsibo)') end,
        'pay_now_method', case when random() < 0.5 then 'cash' else 'mtn_momo' end,
        'lines', jsonb_build_array(jsonb_build_object('product_id', v_maize, 'qty', 9000 + round(random() * 6000, -2), 'unit_cost', 370 + round(random() * 40)))));
      perform private.receive_goods(jsonb_build_object('division_id', v_div, 'location_id', v_wh, 'received_at', private.demo_ts(d, 2),
        'supplier_id', private.demo_sup('Nyagatare Beans Traders'), 'bill_due_date', private.demo_day(d) + 14,
        'lines', jsonb_build_array(jsonb_build_object('product_id', private.demo_prod('TR-BEAN-RED'), 'qty', 2500 + round(random() * 2000, -2), 'unit_cost', 740 + round(random() * 50)),
                                   jsonb_build_object('product_id', private.demo_prod('TR-BEAN-YEL'), 'qty', 1500 + round(random() * 1000, -2), 'unit_cost', 840 + round(random() * 50)))));
    end if;
    -- Milling every 3rd day at Kayonza: maize in → Kawunga + bran out
    if d % 3 = 0 then
      perform private.demo_as('store@demo.cungastock.rw');
      v_in := least(3000 + round(random() * 3000, -2), (select coalesce(sum(qty), 0) from public.stock_movements where product_id = v_maize and location_id = v_pl));
      if v_in > 500 then
        perform private.record_milling(jsonb_build_object('location_id', v_pl, 'run_date', private.demo_day(d), 'input_product_id', v_maize, 'input_qty', v_in,
          'outputs', jsonb_build_array(jsonb_build_object('product_id', v_flour, 'qty', round(v_in * (0.72 + random() * 0.06)), 'is_main', true),
                                       jsonb_build_object('product_id', v_bran, 'qty', round(v_in * (0.17 + random() * 0.04)), 'is_main', false))), false);
      end if;
    end if;
    -- Wholesale and export sales (bags of 50 kg; flour from the plant, the rest from Masaka)
    perform private.demo_as('trading@demo.cungastock.rw');
    for i in 1..(2 + floor(random() * 4))::int loop
      v_cust := v_custs[1 + floor(random() * array_length(v_custs, 1))::int];
      v_exp := (select case when kind = 'exporter' then address end from public.customers where id = v_cust);
      if random() < 0.35 then
        v_loc := v_pl;
        v_lines := jsonb_build_array(jsonb_build_object('product_id', v_flour, 'qty', 8 + floor(random() * 52), 'unit_code', 'bag', 'factor', 25));
        if random() < 0.3 then v_lines := v_lines || jsonb_build_object('product_id', v_bran, 'qty', 10 + floor(random() * 40), 'unit_code', 'bag', 'factor', 50); end if;
      else
        v_loc := v_wh;
        v_g := case when random() < 0.4 then '1' when random() < 0.7 then '2' else '3' end;
        v_lines := jsonb_build_array(jsonb_build_object('product_id', v_rice_pk, 'grade', v_g, 'qty', 4 + floor(random() * 26), 'unit_code', 'bag', 'factor', 50));
        if random() < 0.5 then v_lines := v_lines || jsonb_build_object('product_id', private.demo_prod(case when random() < 0.6 then 'TR-BEAN-RED' else 'TR-BEAN-YEL' end),
          'qty', 3 + floor(random() * 22), 'unit_code', 'bag', 'factor', 50); end if;
        if random() < 0.2 then v_lines := v_lines || jsonb_build_object('product_id', v_rice_vn, 'grade', '1', 'qty', 5 + floor(random() * 30), 'unit_code', 'bag', 'factor', 25); end if;
      end if;
      perform private.demo_sale(v_div, v_loc, v_cust, 'order', private.demo_ts(d), v_lines,
        case when random() < 0.55 then 1 when random() < 0.5 then 0.5 else 0 end, case when random() < 0.7 then 'bank' else 'mtn_momo' end, v_exp);
    end loop;
  end loop;

  -- Customers settle part of their balances; suppliers paid
  perform private.demo_as('accountant@demo.cungastock.rw');
  for v_cust in select distinct customer_id from public.sales where division_id = v_div and balance > 0 loop
    perform private.allocate_fifo(private.add_payment('in', v_div, v_wh, 'bank',
      round((select sum(balance) from public.sales where customer_id = v_cust and division_id = v_div and status = 'completed' and sale_date < private.demo_ts(25, 0)) * 0.8, -3),
      v_cust, null, null, 'BK ' || substr(v_cust::text, 1, 6), 'On account', private.demo_ts(10)))
    from (select 1) z where coalesce((select sum(balance) from public.sales where customer_id = v_cust and division_id = v_div and status = 'completed' and sale_date < private.demo_ts(25, 0)), 0) > 1000;
  end loop;
  for v_bill in select * from public.supplier_bills where division_id = v_div and balance > 0 and bill_date < private.demo_day(14) loop
    perform private.add_payment('out', v_div, v_wh, 'bank', v_bill.balance, null, v_bill.supplier_id, null, 'Bank transfer', null,
      (v_bill.bill_date + 12)::timestamptz, null, null, v_bill.id);
  end loop;
end $$;

-- ═════════════════════ Industrial Products: cooking oil orders and deliveries ═════════════════════
create or replace function private.seed_demo_industrial() returns void
language plpgsql security definer set search_path = '' as $$
declare v_div uuid := private.division_id('industrial'); v_depot uuid := private.demo_loc('IP-DEPOT-SEZ'); p record; d int; i int;
  v_custs uuid[]; v_cust uuid; v_lines jsonb; v_sale uuid; v_res jsonb; v_bill record; v_cname text; v_addr text;
  v_drivers text[] := array['Innocent Habyarimana', 'Gaspard Nshimiyimana', 'Didier Mugiraneza']; v_trucks text[] := array['RAD 412 C', 'RAE 207 B', 'RAC 889 F'];
begin
  perform setseed(0.44);
  perform private.demo_as('oil@demo.cungastock.rw');
  for p in select * from public.products where division_id = v_div loop
    perform private.post_movement(v_div, v_depot, p.id, case when p.base_unit = 'l' then 30000 when p.pack_size = '20 L' then 500 else 2400 end,
      'opening', p.cost_price, null, null, 'opening', null, 'Opening stock', private.demo_ts(91, 1));
  end loop;
  select array_agg(id) into v_custs from public.customers where kind in ('distributor', 'supermarket', 'hotel', 'institution');

  for d in reverse 89..0 loop
    -- Monthly container from Mombasa (USD), received at the depot
    if d in (75, 45, 15) then
      perform private.demo_as('owner@demo.cungastock.rw');
      v_res := private.save_purchase_order(jsonb_build_object('division_id', v_div, 'location_id', v_depot, 'supplier_id', private.demo_sup('Mombasa Edible Oils Ltd'),
        'currency', 'USD', 'fx_rate', 1398, 'order_date', private.demo_day(d + 12), 'expected_date', private.demo_day(d),
        'lines', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', case when base_unit = 'l' then 20000 when pack_size = '20 L' then 300 else 1500 end,
                    'unit_cost', round(cost_price / 1398 * 0.98, 2))) from public.products where division_id = v_div)));
      perform private.demo_as('oil@demo.cungastock.rw');
      perform private.receive_goods(jsonb_build_object('po_id', v_res->>'id', 'received_at', private.demo_ts(d, 1), 'supplier_invoice_no', 'MEO-' || (7700 + d),
        'lines', (select jsonb_agg(jsonb_build_object('po_line_id', l.id, 'qty', l.qty)) from public.purchase_order_lines l where l.po_id = (v_res->>'id')::uuid)));
    end if;
    -- Orders: distributors buy cartons, supermarkets and hotels mixed packs
    for i in 1..(case when extract(dow from private.demo_day(d)) = 0 then 1 else 4 + floor(random() * 5)::int end) loop
      v_cust := v_custs[1 + floor(random() * array_length(v_custs, 1))::int];
      select jsonb_agg(jsonb_build_object('product_id', z.id, 'qty', z.q, 'unit_code', z.u, 'factor', z.f)) into v_lines from (
        select pr.id, coalesce(pu.unit_code, pr.base_unit) as u, coalesce(pu.factor, 1) as f,
               case when pr.base_unit = 'l' then 200 * (1 + floor(random() * 3)) / coalesce(pu.factor, 1) else 1 + floor(random() * 10) end as q
          from public.products pr left join public.product_units pu on pu.product_id = pr.id
         where pr.division_id = v_div order by random() limit (1 + floor(random() * 3))::int) z;
      v_sale := private.demo_sale(v_div, v_depot, v_cust, 'order', private.demo_ts(d), v_lines,
        case when random() < 0.35 then 1 when random() < 0.4 then 0.5 else 0 end, case when random() < 0.6 then 'bank' else 'mtn_momo' end);
      if v_sale is not null then
        select name, address into v_cname, v_addr from public.customers where id = v_cust;
        insert into public.deliveries (division_id, sale_id, customer_id, vehicle, driver, driver_phone, route, destination, status, scheduled_date,
                                       dispatched_at, delivered_at, received_by_name)
        values (v_div, v_sale, v_cust, v_trucks[1 + (i % 3)], v_drivers[1 + (i % 3)], '+25078800' || (4100 + i), 'Kigali → ' || v_addr, v_cname || ', ' || v_addr,
                case when d > 3 or (d > 1 and random() < 0.7) then 'delivered' when d >= 2 then 'out' else 'pending' end,
                private.demo_day(d) + case when d > 0 then 1 else 0 end,
                case when d > 0 then private.demo_ts(d, 9) end,
                case when d > 3 or (d > 1 and random() < 0.7) then private.demo_ts(greatest(d - 1, 0), 6) end,
                case when d > 3 or (d > 1 and random() < 0.7) then (array['Store keeper', 'Manager on duty', 'Receiving clerk'])[1 + (i % 3)] end);
      end if;
    end loop;
  end loop;
  -- Distributors pay most of what is older than 3 weeks; one stays far behind (overdue)
  perform private.demo_as('accountant@demo.cungastock.rw');
  for v_cust in select distinct customer_id from public.sales where division_id = v_div and balance > 0 and customer_id <> private.demo_cust('Rusizi Wholesale Traders') loop
    perform private.allocate_fifo(private.add_payment('in', v_div, v_depot, 'bank',
      round((select sum(balance) from public.sales where customer_id = v_cust and division_id = v_div and status = 'completed' and sale_date < private.demo_ts(21, 0)) * 0.9, -3),
      v_cust, null, null, 'RTGS ' || substr(v_cust::text, 1, 5), 'On account', private.demo_ts(6)))
    from (select 1) z where coalesce((select sum(balance) from public.sales where customer_id = v_cust and division_id = v_div and status = 'completed' and sale_date < private.demo_ts(21, 0)), 0) > 1000;
  end loop;
  for v_bill in select * from public.supplier_bills where division_id = v_div and balance > 0 and bill_date < private.demo_day(20) loop
    perform private.add_payment('out', v_div, v_depot, 'bank', v_bill.balance, null, v_bill.supplier_id, null, 'SWIFT', null,
      (v_bill.bill_date + 18)::timestamptz, null, null, v_bill.id);
  end loop;
end $$;

-- ═════════════════════ Construction & Real Estate ═════════════════════
create or replace function private.seed_demo_construction() returns void
language plpgsql security definer set search_path = '' as $$
declare v_div uuid := private.division_id('construction'); v_hw_wh uuid := private.demo_loc('HW-WH-GKD');
  v_kbg uuid := private.demo_loc('CS-SITE-KBG'); v_rbr uuid := private.demo_loc('CS-SITE-RBR'); v_nym uuid := private.demo_loc('CS-SITE-NYM');
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_prj uuid; v_ph uuid; d int; i int; w record; v_mr jsonb; v_b1 uuid; v_b2 uuid; v_prop uuid; v_c jsonb;
  v_sch record; v_site uuid;
begin
  perform setseed(0.55);
  perform private.demo_as('construction@demo.cungastock.rw');
  insert into public.projects (division_id, name, client_id, site_location_id, address, start_date, end_date, budget, status, progress_pct, description)
  values (v_div, 'Kibagabaga Apartments – Block A', null, v_kbg, 'Kibagabaga, KG 9 Ave', private.demo_day(210), private.demo_day(-170), 850000000, 'active', 0,
          '24 apartments over 4 floors, for sale and rent') returning id into v_p1;
  insert into public.projects (division_id, name, client_id, site_location_id, address, start_date, end_date, budget, status, progress_pct, description)
  values (v_div, 'Rebero Villas – Phase 1', null, v_rbr, 'Rebero hill, Kicukiro', private.demo_day(160), private.demo_day(-25), 420000000, 'active', 0,
          '6 four-bedroom villas') returning id into v_p2;
  insert into public.projects (division_id, name, client_id, site_location_id, address, start_date, end_date, budget, status, progress_pct, description)
  values (v_div, 'Nyamata Commercial Plaza', private.demo_cust('Kigali Builders & Partners'), v_nym, 'Nyamata town centre, Bugesera', private.demo_day(70),
          private.demo_day(-290), 1200000000, 'active', 0, 'Ground + 3 floors of shops and offices (design & build)') returning id into v_p3;

  -- Phases (name, share of budget, progress)
  insert into public.project_phases (project_id, name, sort_order, budget, progress_pct, start_date, end_date)
  select v_p1, x.n, x.o, 850000000 * x.s, x.pr, private.demo_day(210 - x.o * 60), private.demo_day(150 - x.o * 60) from (values
    ('Foundations', 1, 0.18, 100), ('Structure & slabs', 2, 0.32, 85), ('Walls & roofing', 3, 0.22, 40), ('Finishes', 4, 0.20, 5), ('External works', 5, 0.08, 0)) x(n, o, s, pr);
  insert into public.project_phases (project_id, name, sort_order, budget, progress_pct, start_date, end_date)
  select v_p2, x.n, x.o, 420000000 * x.s, x.pr, private.demo_day(160 - x.o * 35), private.demo_day(120 - x.o * 35) from (values
    ('Foundations', 1, 0.15, 100), ('Structure', 2, 0.35, 100), ('Roofing', 3, 0.20, 90), ('Finishes', 4, 0.22, 45), ('Landscaping', 5, 0.08, 0)) x(n, o, s, pr);
  insert into public.project_phases (project_id, name, sort_order, budget, progress_pct, start_date, end_date)
  select v_p3, x.n, x.o, 1200000000 * x.s, x.pr, private.demo_day(70 - x.o * 10), private.demo_day(-60 * x.o) from (values
    ('Site preparation', 1, 0.05, 100), ('Foundations', 2, 0.20, 35), ('Structure', 3, 0.40, 0), ('Finishes', 4, 0.30, 0), ('External works', 5, 0.05, 0)) x(n, o, s, pr);
  update public.projects p set progress_pct = (select round(sum(progress_pct * budget) / sum(budget), 2) from public.project_phases where project_id = p.id)
   where p.id in (v_p1, v_p2, v_p3);

  -- Costs before the 90-day window (earlier works)
  insert into public.expenses (division_id, project_id, location_id, category, description, amount, method, paid_to, expense_date) values
    (v_div, v_p1, v_kbg, 'Materials', 'Concrete, steel and blocks (earlier works)', 312000000, 'bank', 'Various suppliers', private.demo_day(120)),
    (v_div, v_p1, v_kbg, 'Subcontractors', 'Earthworks and foundations subcontract', 68000000, 'bank', 'Ineza Engineering', private.demo_day(150)),
    (v_div, v_p2, v_rbr, 'Materials', 'Concrete, steel and roofing (earlier works)', 236000000, 'bank', 'Various suppliers', private.demo_day(100)),
    (v_div, v_p2, v_rbr, 'Subcontractors', 'Structural works subcontract', 118000000, 'bank', 'Umubano Construction Ltd', private.demo_day(110)),
    (v_div, v_p2, v_rbr, 'Materials', 'Imported finishes (tiles, sanitary)', 64500000, 'bank', 'Tiles & Sanitary World', private.demo_day(40)),
    (v_div, v_p3, v_nym, 'Subcontractors', 'Site clearing and levelling', 21500000, 'bank', 'Horizon Roads Rwanda', private.demo_day(65)),
    (v_div, v_p3, v_nym, 'Materials', 'Foundation steel and concrete', 64000000, 'bank', 'Various suppliers', private.demo_day(30));

  -- Workers and daily attendance (last 90 days)
  insert into public.workers (division_id, project_id, name, phone, kind, trade, pay_basis, rate)
  select v_div, prj, nm, '+25078' || lpad((7000000 + row_number() over () * 131)::text, 7, '0'), 'worker', tr, 'daily', rt
    from (values
      (v_p1, 'Innocent Ntawukuriryayo', 'Mason', 9000), (v_p1, 'Jean Damascene Hakizimana', 'Mason', 9000), (v_p1, 'Vestine Nyirahabimana', 'Helper', 5000),
      (v_p1, 'Gilbert Twagirumukiza', 'Carpenter', 9500), (v_p1, 'Aimable Ndikumana', 'Steel fixer', 9000), (v_p1, 'Esperance Uwamahoro', 'Helper', 5000),
      (v_p1, 'Celestin Munyaneza', 'Electrician', 11000), (v_p2, 'Felicien Bigirimana', 'Mason', 9000), (v_p2, 'Josiane Mukandayisenga', 'Helper', 5000),
      (v_p2, 'Theoneste Nsabimana', 'Tiler', 10000), (v_p2, 'Pacifique Mutabazi', 'Painter', 8500), (v_p2, 'Claude Niyitegeka', 'Plumber', 10500),
      (v_p3, 'Faustin Uwizeyimana', 'Mason', 9000), (v_p3, 'Speciose Mukarugwiza', 'Helper', 5000), (v_p3, 'Jean Nepomuscene Rutayisire', 'Steel fixer', 9000),
      (v_p3, 'Augustin Habiyambere', 'Helper', 5000)) x(prj, nm, tr, rt);
  insert into public.workers (division_id, project_id, name, phone, kind, trade, pay_basis, rate) values
    (v_div, v_p2, 'Ubwiza Aluminium Works', '+250788660410', 'subcontractor', 'Windows & doors', 'task', 1850000),
    (v_div, v_p1, 'Ingufu Electrical Contractors', '+250788119044', 'subcontractor', 'Electrical installation', 'task', 2400000);
  for w in select * from public.workers where division_id = v_div and pay_basis = 'daily' loop
    insert into public.attendance (division_id, worker_id, project_id, work_date, status, units, rate, paid)
    select v_div, w.id, w.project_id, private.demo_day(dd), case when r < 0.06 then 'absent' when r < 0.12 then 'half_day' else 'present' end,
           case when r < 0.06 then 0 when r < 0.12 then 0.5 else 1 end, w.rate, dd > 6
      from generate_series(1, 89) dd, lateral (select random() + dd * 0 as r) rr
     where extract(dow from private.demo_day(dd)) <> 0;
  end loop;
  insert into public.attendance (division_id, worker_id, project_id, work_date, status, units, rate, paid, note)
  select v_div, id, project_id, private.demo_day(20), 'present', 1, rate, true, 'Task completed and checked' from public.workers where division_id = v_div and pay_basis = 'task';
  -- Weekly labour payments (cash / MoMo) matching paid attendance
  insert into public.payments (division_id, location_id, direction, method, amount, worker_id, reference, note, paid_at)
  select v_div, p.site_location_id, 'out', case when random() < 0.5 then 'cash' else 'mtn_momo' end, sum(a.amount), a.worker_id, 'Weekly pay', 'Labour · ' || p.name,
         (date_trunc('week', a.work_date) + interval '5 days' + interval '16 hours') at time zone 'Africa/Kigali'
    from public.attendance a join public.projects p on p.id = a.project_id
   where a.paid and a.amount > 0 group by a.worker_id, p.site_location_id, p.name, date_trunc('week', a.work_date);

  -- Daily site expenses
  insert into public.expenses (division_id, project_id, location_id, category, description, amount, method, paid_to, expense_date)
  select v_div, prj, site, cat, des, round(amt * (0.6 + random() * 0.8), -2), case when random() < 0.6 then 'cash' else 'mtn_momo' end, null, private.demo_day(dd)
    from generate_series(1, 89, 2) dd,
         (values (v_p1, v_kbg), (v_p2, v_rbr), (v_p3, v_nym)) s(prj, site),
         (values ('Transport', 'Truck hire for materials', 85000), ('Fuel', 'Generator and machines fuel', 42000), ('Food & allowances', 'Lunch for workers', 36000)) c(cat, des, amt)
   where random() < 0.7;

  -- Material requests from the sites, issued from Hardware stock (cost goes to the project)
  for i in 1..12 loop
    v_prj := (array[v_p1, v_p2, v_p1, v_p3, v_p2, v_p1, v_p3, v_p1, v_p2, v_p3, v_p1, v_p2])[i];
    perform private.demo_as(case when v_prj = v_p3 then 'construction@demo.cungastock.rw' else 'site@demo.cungastock.rw' end);
    v_mr := private.create_material_request(jsonb_build_object('project_id', v_prj, 'source', 'hardware', 'needed_by', private.demo_day(88 - i * 7),
      'lines', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', q, 'unit', base_unit)) from (
        select id, base_unit, case when category = 'Cement' then 80 + floor(random() * 120) when category = 'Steel' then 40 + floor(random() * 80)
                                   when category = 'Aggregates' then 200 + floor(random() * 600) else 10 + floor(random() * 30) end as q
          from public.products where division_id = private.division_id('hardware') and category in ('Cement', 'Steel', 'Aggregates', 'Roofing', 'Plumbing')
         order by random() limit 4) z)));
    update public.material_requests set created_at = private.demo_ts(90 - i * 7) where id = (v_mr->>'id')::uuid;
    if i <= 10 then
      perform private.demo_as('construction@demo.cungastock.rw');
      perform private.decide_material_request((v_mr->>'id')::uuid, true, 'OK');
      perform private.demo_as('store@demo.cungastock.rw');
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.profiles where email = 'store@demo.cungastock.rw'), 'role', 'authenticated')::text, true);
      begin
        perform private.issue_material_request((v_mr->>'id')::uuid, v_hw_wh);
        update public.stock_transfers set transfer_date = private.demo_ts(89 - i * 7) where material_request_id = (v_mr->>'id')::uuid;
      exception when others then
        update public.material_requests set status = 'approved' where id = (v_mr->>'id')::uuid;
      end;
    elsif i = 11 then
      perform private.demo_as('construction@demo.cungastock.rw');
      perform private.decide_material_request((v_mr->>'id')::uuid, true, 'Approved — issue this week');
    end if;
  end loop;

  -- Progress log from the sites
  perform private.demo_as('site@demo.cungastock.rw');
  insert into public.project_updates (project_id, phase_id, progress_pct, note, created_at)
  select v_p1, id, progress_pct, 'Second floor slab cast; curing in progress', private.demo_ts(12) from public.project_phases where project_id = v_p1 and name = 'Structure & slabs';
  insert into public.project_updates (project_id, phase_id, progress_pct, note, created_at)
  select v_p2, id, progress_pct, 'Tiling of villas 1–3 done, 4–6 started', private.demo_ts(5) from public.project_phases where project_id = v_p2 and name = 'Finishes';
  insert into public.project_updates (project_id, note, created_at) values
    (v_p1, 'Rain stopped work for half a day; pumps hired', private.demo_ts(3)),
    (v_p2, 'Roof of villa 6 waiting for ridge caps (requested from Hardware)', private.demo_ts(1));

  -- Properties: apartment block with units, villas, plots, plaza shops
  perform private.demo_as('construction@demo.cungastock.rw');
  insert into public.properties (division_id, project_id, name, kind, address, size_sqm, status) values
    (v_div, v_p1, 'Kibagabaga Apartments – Block A', 'building', 'Kibagabaga, KG 9 Ave', 2880, 'available') returning id into v_b1;
  insert into public.properties (division_id, project_id, parent_id, name, kind, size_sqm, bedrooms, status, sale_price, monthly_rent)
  select v_div, v_p1, v_b1, 'Apartment A' || f || lpad(u::text, 2, '0'), 'apartment', case when u <= 2 then 118 else 96 end, case when u <= 2 then 3 else 2 end,
         'available', case when u <= 2 then 98000000 else 78000000 end, case when u <= 2 then 650000 else 520000 end
    from generate_series(1, 3) f, generate_series(1, 4) u;
  insert into public.properties (division_id, project_id, name, kind, address, size_sqm, status) values
    (v_div, v_p2, 'Rebero Villas', 'building', 'Rebero hill, Kicukiro', 1650, 'available') returning id into v_b2;
  insert into public.properties (division_id, project_id, parent_id, name, kind, size_sqm, bedrooms, status, sale_price, monthly_rent)
  select v_div, v_p2, v_b2, 'Villa ' || u, 'house', 275, 4, 'available', 245000000, 1500000 from generate_series(1, 6) u;
  insert into public.properties (division_id, name, kind, address, size_sqm, status, sale_price)
  select v_div, 'Plot Nyamata ' || u, 'plot', 'Nyamata, Bugesera', 600, 'available', 18000000 + u * 1000000 from generate_series(1, 5) u;
  insert into public.properties (division_id, name, kind, address, size_sqm, status, monthly_rent)
  select v_div, 'Gisozi shop ' || u, 'shop', 'Gisozi, next to head office', 45, 'available', 380000 from generate_series(1, 4) u;

  -- Contracts: sales with instalments and rentals (schedules generated by create_contract)
  for i in 1..12 loop
    v_prop := (select id from public.properties where division_id = v_div and name = (array['Apartment A101', 'Apartment A102', 'Apartment A203', 'Apartment A304',
      'Villa 1', 'Villa 2', 'Villa 4', 'Plot Nyamata 1', 'Plot Nyamata 3', 'Gisozi shop 1', 'Gisozi shop 2', 'Apartment A204'])[i]);
    v_c := private.create_contract(jsonb_build_object('property_id', v_prop,
      'customer_id', private.demo_cust((array['Marie Claire Uwimana', 'Emmanuel Nsengiyumva', 'Jean Paul Mugabo', 'Alice Mutoni', 'Dr. Patrick Rwigema',
        'Tech Hub Rwanda Ltd', 'Agnes Mukeshimana', 'Bugesera Agro-Dealers', 'Isimbi Cafe & Bakery', 'Kibagabaga Pharmacy Ltd', 'Isimbi Cafe & Bakery', 'Tech Hub Rwanda Ltd'])[i]),
      'kind', case when i >= 10 or i = 12 then 'rental' else 'sale' end,
      'start_date', private.demo_day((array[200, 170, 140, 110, 180, 150, 60, 120, 75, 185, 150, 90])[i]),
      'end_date', case when i >= 10 then private.demo_day((array[200, 170, 140, 110, 180, 150, 60, 120, 75, 185, 150, 90])[i]) + 365 end,
      'total_amount', (select sale_price from public.properties where id = v_prop),
      'deposit', case when i >= 10 then 2 * (select monthly_rent from public.properties where id = v_prop)
                      else round((select sale_price from public.properties where id = v_prop) * 0.3, -5) end,
      'installments', (array[12, 12, 10, 12, 18, 18, 12, 6, 6, 0, 0, 0])[i],
      'monthly_rent', (select monthly_rent from public.properties where id = v_prop)));
  end loop;
  update public.properties set status = 'reserved' where division_id = v_div and name in ('Apartment A301', 'Apartment A302', 'Villa 5');

  -- Payments on the schedules: everything due is paid except a few late payers (they show as overdue)
  perform private.demo_as('accountant@demo.cungastock.rw');
  for v_sch in select s.*, c.customer_id as cust from public.contract_schedule s join public.contracts c on c.id = s.contract_id
                where s.division_id = v_div and s.due_date <= private.demo_day(0) order by s.due_date loop
    continue when (select name from public.customers where id = v_sch.cust) in ('Alice Mutoni', 'Isimbi Cafe & Bakery') and v_sch.due_date > private.demo_day(70);
    continue when (select name from public.customers where id = v_sch.cust) = 'Tech Hub Rwanda Ltd' and v_sch.due_date > private.demo_day(35);
    continue when v_sch.due_date > private.demo_day(4) and random() < 0.5;
    perform private.add_payment('in', v_div, private.demo_loc('HQ-GSZ'), case when v_sch.amount > 5000000 then 'bank' else 'mtn_momo' end, v_sch.amount,
      v_sch.cust, null, null, v_sch.label, null, (v_sch.due_date + (random() * 5)::int)::timestamptz + interval '10 hours', null, v_sch.id);
  end loop;
end $$;

-- ═════════════════════ Money: opening balances, overheads, cash counts ═════════════════════
create or replace function private.seed_demo_finance() returns void
language plpgsql security definer set search_path = '' as $$
declare d record; m int; v_loc uuid; dd int;
begin
  perform setseed(0.66);
  perform private.demo_as('accountant@demo.cungastock.rw');
  -- Opening bank / cash balances 91 days ago
  for d in select * from public.divisions loop
    perform private.add_payment('in', d.id, null, 'bank', case d.code when 'construction' then 950000000 when 'hardware' then 85000000 when 'trading' then 220000000 else 140000000 end,
      null, null, null, 'Opening balance', 'Opening bank balance', private.demo_ts(91, 0));
    perform private.add_payment('in', d.id, null, 'cash', 2500000, null, null, null, 'Opening balance', 'Opening cash balance', private.demo_ts(91, 0));
  end loop;
  -- Monthly overheads per division
  for d in select * from public.divisions loop
    for m in 0..2 loop
      insert into public.expenses (division_id, location_id, category, description, amount, method, paid_to, expense_date) values
        (d.id, null, 'Salaries & wages', 'Monthly salaries · ' || d.short_name, case d.code when 'hardware' then 6800000 when 'trading' then 5200000 when 'industrial' then 4100000 else 9500000 end, 'bank', 'Staff', private.demo_day(m * 30 + 2)),
        (d.id, null, 'Rent', 'Premises rent', case d.code when 'hardware' then 2400000 when 'trading' then 1800000 when 'industrial' then 1500000 else 900000 end, 'bank', 'Landlord', private.demo_day(m * 30 + 4)),
        (d.id, null, 'Utilities', 'Electricity and water', 450000 + round(random() * 300000, -3), 'mtn_momo', 'REG / WASAC', private.demo_day(m * 30 + 8)),
        (d.id, null, 'Communication', 'Airtime and internet', 120000, 'mtn_momo', 'MTN Rwanda', private.demo_day(m * 30 + 9));
    end loop;
  end loop;
  insert into public.expenses (division_id, location_id, category, description, amount, method, paid_to, expense_date)
  select private.division_id('industrial'), private.demo_loc('IP-DEPOT-SEZ'), 'Fuel', 'Diesel for delivery trucks', 380000 + round(random() * 200000, -3), 'cash', 'Fuel station', private.demo_day(g)
    from generate_series(2, 88, 4) g;
  insert into public.expenses (division_id, location_id, category, description, amount, method, paid_to, expense_date)
  select private.division_id('trading'), private.demo_loc('TR-PLANT-KYZ'), 'Repairs', 'Mill maintenance and spare parts', 650000 + round(random() * 500000, -3), 'mtn_momo', 'Kayonza Engineering', private.demo_day(g)
    from generate_series(5, 85, 20) g;
  insert into public.expenses (division_id, location_id, category, description, amount, method, paid_to, expense_date)
  select private.division_id('hardware'), l.id, 'Transport', 'Delivery to customer site', 25000 + round(random() * 40000, -3), 'cash', 'Moto / pickup', private.demo_day(g)
    from generate_series(1, 89, 3) g, public.locations l where l.code in ('HW-SHOP-GSZ', 'HW-SHOP-KMR') and random() < 0.6;

  -- End-of-day cash counts at the hardware shops (last 14 days); one big difference 2 days ago at Kimironko
  perform private.demo_as('cashier@demo.cungastock.rw');
  for v_loc in select id from public.locations where code in ('HW-SHOP-GSZ', 'HW-SHOP-KMR') loop
    for dd in 1..14 loop
      insert into public.cash_counts (division_id, location_id, count_date, expected, counted, note)
      values (private.division_id('hardware'), v_loc, private.demo_day(dd), private.expected_cash(v_loc, private.demo_day(dd)),
              greatest(0, private.expected_cash(v_loc, private.demo_day(dd)) + case when dd = 2 and v_loc = private.demo_loc('HW-SHOP-KMR') then -48500
                     else (array[0, 0, 0, -500, 500, -200])[1 + floor(random() * 6)::int] end),
              case when dd = 2 and v_loc = private.demo_loc('HW-SHOP-KMR') then 'Short at closing — checking MoMo receipts' end);
    end loop;
  end loop;
end $$;

-- ═════════════════════ Final touches: low stock, pending approvals, notifications ═════════════════════
create or replace function private.seed_demo_finish() returns void
language plpgsql security definer set search_path = '' as $$
declare v_hw uuid := private.division_id('hardware'); v_s2 uuid := private.demo_loc('HW-SHOP-KMR'); p record; v_qty numeric; v_res jsonb; v_cnt uuid;
begin
  perform setseed(0.77);
  -- Reorder levels: most items comfortably above; a handful low; three sold out
  update public.products pr set reorder_level = round(greatest(1, ps.on_hand * (0.15 + random() * 0.2)))
    from public.product_stock ps where ps.product_id = pr.id and pr.division_id in (v_hw, private.division_id('industrial'), private.division_id('trading'));
  update public.products pr set reorder_level = round(ps.on_hand * 1.4) + 5
    from public.product_stock ps where ps.product_id = pr.id and pr.sku in ('HW-0003', 'HW-0019', 'HW-0058', 'HW-0086', 'HW-0101', 'IP-007', 'TR-BEAN-SUG');
  -- Big contractor orders that emptied three items (they show as out of stock)
  perform private.demo_as('hardware@demo.cungastock.rw');
  for p in select pr.id, pr.sku from public.products pr where pr.sku in ('HW-0012', 'HW-0047', 'HW-0130') loop
    update public.products set reorder_level = 10 where id = p.id;
    for v_res in select jsonb_build_object('loc', location_id, 'qty', sum(qty)) from public.stock_movements where product_id = p.id group by location_id having sum(qty) > 0 loop
      perform private.demo_sale(v_hw, (v_res->>'loc')::uuid, private.demo_cust('Horizon Roads Rwanda'), 'pos', private.demo_ts(1),
        jsonb_build_array(jsonb_build_object('product_id', p.id, 'qty', (v_res->>'qty')::numeric)), 1, 'bank');
    end loop;
  end loop;
  -- Umubano Construction: old unpaid invoices and a limit they have reached (their next credit sale needs the owner)
  update public.customers set credit_limit = greatest(1000000, round(private.customer_open_balance(id), -5))
   where id = private.demo_cust('Umubano Construction Ltd');

  -- Pending approvals (4–6) raised by the real flows
  perform private.demo_as('hardware@demo.cungastock.rw');
  perform private.save_purchase_order(jsonb_build_object('division_id', v_hw, 'location_id', private.demo_loc('HW-WH-GKD'), 'supplier_id', private.demo_sup('Kigali Steel Mills Ltd'),
    'expected_date', private.demo_day(-7), 'notes', 'Steel for Nyamata plaza foundations',
    'lines', jsonb_build_array(jsonb_build_object('product_id', private.demo_prod('HW-0009'), 'qty', 300, 'unit_cost', 9700),
                               jsonb_build_object('product_id', private.demo_prod('HW-0011'), 'qty', 120, 'unit_cost', 17300))));
  perform private.request_price_change(jsonb_build_object('product_id', private.demo_prod('HW-0002'),
    'prices', jsonb_build_object('retail', 15200, 'wholesale', 14100, 'contractor', 13600), 'reason', 'Supplier raised cement price by 4%'));
  perform private.create_sale(jsonb_build_object('division_id', v_hw, 'location_id', private.demo_loc('HW-SHOP-GSZ'), 'customer_id', private.demo_cust('Umubano Construction Ltd'),
    'lines', jsonb_build_array(jsonb_build_object('product_id', private.demo_prod('HW-0001'), 'qty', 60), jsonb_build_object('product_id', private.demo_prod('HW-0010'), 'qty', 40)),
    'payments', '[]'::jsonb));
  perform private.demo_as('cashier@demo.cungastock.rw');
  perform private.create_sale(jsonb_build_object('division_id', v_hw, 'location_id', v_s2, 'customer_id', private.demo_cust('Jean Paul Mugabo'),
    'discount_amount', 52000,
    'lines', jsonb_build_array(jsonb_build_object('product_id', private.demo_prod('HW-0076'), 'qty', 1), jsonb_build_object('product_id', private.demo_prod('HW-0036'), 'qty', 4)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'mtn_momo', 'amount', 400000))));
  perform private.demo_as('store@demo.cungastock.rw');
  perform private.request_writeoff(jsonb_build_object('location_id', private.demo_loc('HW-WH-GKD'), 'product_id', private.demo_prod('HW-0001'), 'qty', 12,
    'reason', 'Bags got wet during the rains (roof leak in bay 3)'));
  v_cnt := private.start_stock_count(private.demo_loc('TR-WH-MSK'));
  update public.stock_count_lines set counted_qty = expected_qty - case when random() < 0.3 then 50 else 0 end where count_id = v_cnt;
  update public.stock_count_lines set counted_qty = expected_qty - 150 where count_id = v_cnt and product_id = private.demo_prod('TR-BEAN-RED');
  perform private.submit_stock_count(v_cnt);

  -- Notifications: keep the useful recent ones only
  delete from public.notifications where created_at < now() - interval '1 hour' or kind = 'low_stock';
  insert into public.notifications (user_id, kind, title, body, link, division_id)
  select p.user_id, 'low_stock', 'Out of stock: ' || pr.name, 'Reorder now', '/products?id=' || pr.id, pr.division_id
    from public.products pr join public.product_stock ps on ps.product_id = pr.id
    join public.profiles p on p.email in ('hardware@demo.cungastock.rw', 'store@demo.cungastock.rw')
   where ps.is_out and pr.reorder_level > 0 and pr.division_id = v_hw;
  insert into public.notifications (user_id, kind, title, body, link, division_id)
  select user_id, 'shipment', 'Shipment late: rice from Vietnam', 'Expected 9 days ago, still clearing at Mombasa', '/trading', private.division_id('trading')
    from public.profiles where email in ('owner@demo.cungastock.rw', 'trading@demo.cungastock.rw');
  perform set_config('request.jwt.claims', '', true);
end $$;

revoke execute on function private.demo_as(text), private.demo_ts(int, numeric), private.demo_day(int), private.demo_loc(text), private.demo_cust(text),
  private.demo_sup(text), private.demo_prod(text), private.demo_sale(uuid, uuid, uuid, text, timestamptz, jsonb, numeric, text, text), private.demo_method(),
  private.seed_demo_base(), private.seed_demo_hardware(), private.seed_demo_trading(), private.seed_demo_industrial(),
  private.seed_demo_construction(), private.seed_demo_finance(), private.seed_demo_finish() from public, anon, authenticated;
