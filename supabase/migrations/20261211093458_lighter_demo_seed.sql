-- Lighter, tidier demo: ~45 hardware products instead of 153, fewer sales per day, fewer properties, and each customer
-- buys from the business that fits them (two deliberate shared customers: Jean Paul Mugabo = Hardware + Construction,
-- Kimironko Fresh Mart = Trading + Industrial). Edits the seed functions in place; re-run supabase/seed.sql afterwards.
create or replace function private.patch_fn(p_sig text, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text;
begin
  d := pg_get_functiondef(p_sig::regprocedure);
  if position(p_from in d) = 0 then raise exception 'patch_fn: text not found in %: %', p_sig, left(p_from, 80); end if;
  execute replace(d, p_from, p_to);
end $$;

-- Hardware catalogue: keep a representative ~45 items (SKUs stay the same, so other demo steps still find theirs)
select private.patch_fn('private.seed_demo_base()',
  E'    v_n := v_n + 1;\n    insert into public.products (division_id, sku, barcode, name, category, base_unit, cost_price, vat_applicable, reorder_level)',
  E'    v_n := v_n + 1;\n    continue when not (v_n = any (array[1, 2, 3, 5, 8, 9, 10, 11, 12, 13, 19, 24, 31, 32, 36, 39, 47, 48, 50, 51, 52, 58, 61, 62, 71, 76, 78,\n      83, 86, 89, 91, 93, 98, 101, 102, 106, 116, 120, 130, 132, 135, 137, 141, 143, 144, 146]));\n    insert into public.products (division_id, sku, barcode, name, category, base_unit, cost_price, vat_applicable, reorder_level)');

-- Hardware: 4–7 shop sales a day (2 on Sunday), smaller weekly restocks, credit customers = contractors, hardware shops, Jean Paul
select private.patch_fn('private.seed_demo_hardware()', 'then 6 else 12 + floor(random()::numeric * 10)::int end', 'then 2 else 4 + floor(random()::numeric * 4)::int end');
select private.patch_fn('private.seed_demo_hardware()', 'order by random()::numeric limit 25) z;', 'order by random()::numeric limit 8) z;');
select private.patch_fn('private.seed_demo_hardware()',
  E'where kind in (''contractor'', ''shop'', ''individual'') and credit_limit > 0;',
  E'where name in (''Umubano Construction Ltd'', ''Kigali Builders & Partners'', ''Ineza Engineering'', ''Horizon Roads Rwanda'',\n    ''Gisozi Hardware Point'', ''Nyabugogo Building Supplies'', ''Kanombe Fundi Shop'', ''Jean Paul Mugabo'');');

-- Trading: 1–2 orders a day, from grain buyers, exporters, schools/army canteen and one supermarket
select private.patch_fn('private.seed_demo_trading()', 'for i in 1..(2 + floor(random()::numeric * 4))::int loop', 'for i in 1..(case when random()::numeric < 0.6 then 1 else 2 end) loop');
select private.patch_fn('private.seed_demo_trading()',
  E'where kind in (''shop'', ''exporter'', ''institution'', ''supermarket'', ''hotel'', ''distributor'');',
  E'where name in (''Kigali Grain Wholesalers'', ''Goma Grain Buyers SARL'', ''Bujumbura Food Imports'', ''Ecole Secondaire de Kayonza'',\n    ''Rwanda Defence Canteen Kanombe'', ''Kimironko Fresh Mart'');');

-- Industrial: 1–3 orders a day, from distributors, supermarkets and hotels
select private.patch_fn('private.seed_demo_industrial()', 'else 4 + floor(random()::numeric * 5)::int end', 'else 1 + floor(random()::numeric * 3)::int end');
select private.patch_fn('private.seed_demo_industrial()',
  E'where kind in (''distributor'', ''supermarket'', ''hotel'', ''institution'');',
  E'where kind in (''distributor'', ''supermarket'', ''hotel'');');

-- Construction: 2 floors of apartments (8 units), 3 plots, 2 shops
select private.patch_fn('private.seed_demo_construction()', 'from generate_series(1, 3) f, generate_series(1, 4) u;', 'from generate_series(1, 2) f, generate_series(1, 4) u;');
select private.patch_fn('private.seed_demo_construction()', E'''Apartment A304''', E'''Apartment A104''');
select private.patch_fn('private.seed_demo_construction()', E'''Apartment A301'', ''Apartment A302''', E'''Apartment A201'', ''Apartment A202''');
select private.patch_fn('private.seed_demo_construction()', E'from generate_series(1, 5) u;\n', E'from generate_series(1, 3) u;\n');
select private.patch_fn('private.seed_demo_construction()', E'380000 from generate_series(1, 4) u;', E'380000 from generate_series(1, 2) u;');

-- Reset also clears the customer ↔ division links
select private.patch_fn('private.reset_demo_data()', 'public.customers, public.suppliers,', 'public.customer_divisions, public.customers, public.suppliers,');

drop function private.patch_fn(text, text, text);
revoke execute on function private.seed_demo_base(), private.seed_demo_hardware(), private.seed_demo_trading(), private.seed_demo_industrial(),
  private.seed_demo_construction(), private.reset_demo_data() from public, anon, authenticated;
