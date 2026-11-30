-- Speed: local_day() / today_local() are called for every row of the dashboards. With a SET clause they can't be inlined
-- and each call read the (RLS-protected) settings row. Now they are plain SQL that the planner inlines, and the timezone
-- comes from a tiny definer evaluated once per query. Bodies use only schema-qualified names, so no search_path is needed.
create or replace function private.tz() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select timezone from public.company_settings where id = 1), 'Africa/Kigali')
$$;
revoke execute on function private.tz() from public, anon;
grant execute on function private.tz() to authenticated;

create or replace function public.local_day(ts timestamptz) returns date
language sql stable security invoker as $$ select (ts at time zone (select private.tz()))::date $$;

create or replace function public.today_local() returns date
language sql stable security invoker as $$ select (now() at time zone (select private.tz()))::date $$;
