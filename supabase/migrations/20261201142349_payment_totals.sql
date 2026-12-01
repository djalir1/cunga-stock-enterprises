-- Money in / out totals for the payments page filter (summed in SQL, RLS applies).
create or replace function public.payment_totals(p_from date, p_to date, p_division uuid default null, p_method text default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'in', coalesce(sum(amount) filter (where direction = 'in'), 0),
    'out', coalesce(sum(amount) filter (where direction = 'out'), 0))
  from public.payments
  where paid_at >= (p_from::timestamp at time zone private.tz()) and paid_at < ((p_to + 1)::timestamp at time zone private.tz())
    and (p_division is null or division_id = p_division) and (p_method is null or method = p_method)
$$;
revoke execute on function public.payment_totals(date, date, uuid, text) from public, anon;
grant execute on function public.payment_totals(date, date, uuid, text) to authenticated;
