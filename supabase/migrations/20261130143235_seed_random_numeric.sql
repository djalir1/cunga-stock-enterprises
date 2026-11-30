-- random() is double precision; the seed needs numeric (round(x, n), numeric parameters). Cast it in every seed function.
do $$
declare f text; d text;
begin
  foreach f in array array['private.demo_ts(integer,numeric)', 'private.demo_method()', 'private.seed_demo_hardware()', 'private.seed_demo_trading()',
    'private.seed_demo_industrial()', 'private.seed_demo_construction()', 'private.seed_demo_finance()', 'private.seed_demo_finish()'] loop
    d := pg_get_functiondef(f::regprocedure);
    execute replace(d, 'random()', 'random()::numeric');
  end loop;
end $$;
revoke execute on function private.demo_ts(integer, numeric), private.demo_method(), private.seed_demo_hardware(), private.seed_demo_trading(),
  private.seed_demo_industrial(), private.seed_demo_construction(), private.seed_demo_finance(), private.seed_demo_finish() from public, anon, authenticated;
