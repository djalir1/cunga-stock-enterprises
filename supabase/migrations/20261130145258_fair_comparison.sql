-- "Today" vs yesterday: compare the part of today so far with the same span of yesterday (not the whole day),
-- otherwise every morning looks like a collapse and divisions show "Problem". Same for week / month to date.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.dash_kpis(date,date,uuid)'::regprocedure);
  d := replace(d, 'coalesce(sum(total) filter (where sale_date < v_from), 0)',
                  'coalesce(sum(total) filter (where sale_date < least(v_from, now() - (p_to - p_from + 1) * interval ''1 day'')), 0)');
  d := replace(d, 'coalesce(sum(amount) filter (where paid_at < v_from), 0)',
                  'coalesce(sum(amount) filter (where paid_at < least(v_from, now() - (p_to - p_from + 1) * interval ''1 day'')), 0)');
  execute d;
  d := pg_get_functiondef('public.dash_divisions(date,date)'::regprocedure);
  d := replace(d, 'filter (where public.local_day(sale_date) between v_pfrom and p_from - 1)',
                  'filter (where public.local_day(sale_date) between v_pfrom and p_from - 1 and sale_date < now() - (p_to - p_from + 1) * interval ''1 day'')');
  execute d;
end $$;
