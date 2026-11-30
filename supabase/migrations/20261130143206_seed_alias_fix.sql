-- The record variable "p" clashed with the table alias "p" in two seed functions: use "pf" for profiles.
do $$
declare d text;
begin
  d := pg_get_functiondef('private.seed_demo_base()'::regprocedure);
  d := replace(d, 'select p.user_id, l.id from public.profiles p, public.locations l', 'select pf.user_id, l.id from public.profiles pf, public.locations l');
  d := replace(d, 'where p.email = ''site@demo.cungastock.rw''', 'where pf.email = ''site@demo.cungastock.rw''');
  execute d;
  d := pg_get_functiondef('private.seed_demo_finish()'::regprocedure);
  d := replace(d, 'select p.user_id, ''low_stock''', 'select pf.user_id, ''low_stock''');
  d := replace(d, 'join public.profiles p on p.email in', 'join public.profiles pf on pf.email in');
  execute d;
end $$;
revoke execute on function private.seed_demo_base(), private.seed_demo_finish() from public, anon, authenticated;
