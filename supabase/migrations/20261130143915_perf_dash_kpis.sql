-- Speed: KPI cards in one pass. Totals use time ranges (index friendly); "money owed" and "stock value" at the start of
-- the period are computed once, and the daily sparkline is a running sum (window) of each day's change.
create or replace function public.dash_kpis(p_from date, p_to date, p_division uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_tz text := private.tz();
  v_from timestamptz := (p_from::timestamp at time zone private.tz());
  v_to timestamptz := ((p_to + 1)::timestamp at time zone private.tz());
  v_pfrom timestamptz := ((p_from - (p_to - p_from + 1))::timestamp at time zone private.tz());
  v_sales numeric; v_psales numeric; v_cost numeric; v_cash numeric; v_pcash numeric;
  v_recv_start numeric; v_recv numeric; v_stock_start numeric; v_stock numeric; v_series jsonb;
begin
  select coalesce(sum(total) filter (where sale_date >= v_from), 0), coalesce(sum(total) filter (where sale_date < v_from), 0),
         coalesce(sum(cost_total) filter (where sale_date >= v_from), 0)
    into v_sales, v_psales, v_cost
    from public.sales where status = 'completed' and sale_date >= v_pfrom and sale_date < v_to and (p_division is null or division_id = p_division);

  select coalesce(sum(amount) filter (where paid_at >= v_from), 0), coalesce(sum(amount) filter (where paid_at < v_from), 0)
    into v_cash, v_pcash
    from public.payments where direction = 'in' and paid_at >= v_pfrom and paid_at < v_to and (p_division is null or division_id = p_division);

  -- Money owed at a moment = invoices + instalments due − what was paid on them, up to that moment
  select coalesce((select sum(total) from public.sales where status = 'completed' and customer_id is not null and sale_date < v_from
                     and (p_division is null or division_id = p_division)), 0)
       + coalesce((select sum(amount) from public.contract_schedule where due_date < p_from and (p_division is null or division_id = p_division)), 0)
       - coalesce((select sum(a.amount) from public.payment_allocations a join public.payments p on p.id = a.payment_id
                    where a.bill_id is null and p.paid_at < v_from and (p_division is null or p.division_id = p_division)), 0)
    into v_recv_start;
  select coalesce(sum(m.qty * pr.cost_price), 0) into v_stock_start
    from public.stock_movements m join public.products pr on pr.id = m.product_id
   where m.occurred_at < v_from and (p_division is null or m.division_id = p_division);

  with days as (select generate_series(p_from, p_to, interval '1 day')::date as d),
  s as (select (sale_date at time zone v_tz)::date as d, sum(total) as v from public.sales
         where status = 'completed' and sale_date >= v_from and sale_date < v_to and (p_division is null or division_id = p_division) group by 1),
  c as (select (paid_at at time zone v_tz)::date as d, sum(amount) as v from public.payments
         where direction = 'in' and paid_at >= v_from and paid_at < v_to and (p_division is null or division_id = p_division) group by 1),
  r as (select d, sum(v) as v from (
          select (sale_date at time zone v_tz)::date as d, total as v from public.sales
           where status = 'completed' and customer_id is not null and sale_date >= v_from and sale_date < v_to and (p_division is null or division_id = p_division)
          union all
          select due_date, amount from public.contract_schedule where due_date between p_from and p_to and (p_division is null or division_id = p_division)
          union all
          select (p.paid_at at time zone v_tz)::date, -a.amount from public.payment_allocations a join public.payments p on p.id = a.payment_id
           where a.bill_id is null and p.paid_at >= v_from and p.paid_at < v_to and (p_division is null or p.division_id = p_division)) x group by d),
  k as (select (m.occurred_at at time zone v_tz)::date as d, sum(m.qty * pr.cost_price) as v from public.stock_movements m
          join public.products pr on pr.id = m.product_id
         where m.occurred_at >= v_from and m.occurred_at < v_to and (p_division is null or m.division_id = p_division) group by 1),
  daily as (
    select days.d, coalesce(s.v, 0) as sales, coalesce(c.v, 0) as cash,
           v_recv_start + sum(coalesce(r.v, 0)) over (order by days.d) as receivables,
           v_stock_start + sum(coalesce(k.v, 0)) over (order by days.d) as stock
      from days left join s on s.d = days.d left join c on c.d = days.d left join r on r.d = days.d left join k on k.d = days.d)
  select jsonb_agg(jsonb_build_object('d', d, 'sales', sales, 'cash', cash, 'receivables', round(receivables, 0), 'stock', round(stock, 0)) order by d),
         (array_agg(receivables order by d desc))[1], (array_agg(stock order by d desc))[1]
    into v_series, v_recv, v_stock
    from daily;

  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'prev_from', p_from - (p_to - p_from + 1), 'prev_to', p_from - 1,
    'sales', round(v_sales, 2), 'prev_sales', round(v_psales, 2),
    'cash', round(v_cash, 2), 'prev_cash', round(v_pcash, 2),
    'receivables', round(coalesce(v_recv, v_recv_start), 2), 'prev_receivables', round(v_recv_start, 2),
    'stock_value', round(coalesce(v_stock, v_stock_start), 2), 'prev_stock_value', round(v_stock_start, 2),
    'gross_margin_pct', case when v_sales > 0 then round((v_sales - v_cost) / v_sales * 100, 1) end,
    'series', coalesce(v_series, '[]'));
end $$;
revoke execute on function public.dash_kpis(date, date, uuid) from public, anon;
grant execute on function public.dash_kpis(date, date, uuid) to authenticated;
