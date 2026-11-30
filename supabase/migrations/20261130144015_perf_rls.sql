-- Speed: RLS checked has_division_access(division_id) for every row (2–3 lookups each). Now each policy compares the row's
-- division with the caller's list of divisions, computed once per query. Rows without a division (group level) stay
-- visible to every active user, as before.
create or replace function private.my_division_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active) then '{}'::uuid[]
    when private.sees_all() then (select coalesce(array_agg(id), '{}') from public.divisions)
    else (select coalesce(array_agg(ud.division_id), '{}') from public.user_divisions ud where ud.user_id = auth.uid())
  end
$$;
revoke execute on function private.my_division_ids() from public, anon;
grant execute on function private.my_division_ids() to authenticated;

do $$
declare pol record; q text; c text;
  pat constant text := '\( SELECT private\.has_division_access\(([A-Za-z0-9_\.]+)\) AS has_division_access\)';
  rep constant text := 'COALESCE((\1 = ANY ((( SELECT private.my_division_ids() AS my_division_ids))::uuid[])), ( SELECT private.is_active_user() AS is_active_user))';
begin
  for pol in select schemaname, tablename, policyname, qual, with_check from pg_policies
              where schemaname = 'public' and (qual ~ pat or with_check ~ pat) loop
    q := regexp_replace(pol.qual, pat, rep, 'g');
    c := regexp_replace(pol.with_check, pat, rep, 'g');
    if q is not null and c is not null then
      execute format('alter policy %I on %I.%I using (%s) with check (%s)', pol.policyname, pol.schemaname, pol.tablename, q, c);
    elsif q is not null then
      execute format('alter policy %I on %I.%I using (%s)', pol.policyname, pol.schemaname, pol.tablename, q);
    else
      execute format('alter policy %I on %I.%I with check (%s)', pol.policyname, pol.schemaname, pol.tablename, c);
    end if;
  end loop;
end $$;
