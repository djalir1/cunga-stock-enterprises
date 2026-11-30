-- Demo: the big contractor orders that empty three items happened 20 days ago (not yesterday, which skewed "vs yesterday").
do $$
declare d text;
begin
  d := pg_get_functiondef('private.seed_demo_finish()'::regprocedure);
  d := replace(d, 'private.demo_cust(''Horizon Roads Rwanda''), ''pos'', private.demo_ts(1)', 'private.demo_cust(''Horizon Roads Rwanda''), ''pos'', private.demo_ts(20)');
  if d not like '%Horizon Roads Rwanda''), ''pos'', private.demo_ts(20)%' then raise exception 'seed_demo_finish text not found'; end if;
  execute d;
end $$;
revoke execute on function private.seed_demo_finish() from public, anon, authenticated;
