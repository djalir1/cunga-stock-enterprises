-- Dashboard and report numbers, computed in SQL. All are SECURITY INVOKER: RLS decides what each person sees,
-- so a division manager's "group" numbers are automatically their own division only.

create or replace function public.local_day(ts timestamptz) returns date
language sql stable security invoker set search_path = '' as $$
  select (ts at time zone coalesce((select timezone from public.company_settings where id = 1), 'Africa/Kigali'))::date
$$;

create or replace function public.today_local() returns date
language sql stable security invoker set search_path = '' as $$ select public.local_day(now()) $$;

-- What each customer owes, per division (invoices + instalments/rent already due)
create view public.customer_balances with (security_invoker = true) as
with docs as (
  select s.customer_id, s.division_id, s.balance, s.due_date, s.sale_date::date as doc_date
    from public.sales s where s.status = 'completed' and s.balance > 0 and s.customer_id is not null
  union all
  select c.customer_id, c.division_id, c.balance, c.due_date, c.due_date
    from public.contract_schedule c where c.balance > 0 and c.due_date <= public.today_local()
)
select d.customer_id, d.division_id, cu.name as customer_name, cu.kind, cu.phone, cu.credit_limit,
       sum(d.balance)::numeric(14,2) as balance,
       sum(case when d.due_date < public.today_local() then d.balance else 0 end)::numeric(14,2) as overdue,
       min(d.due_date) filter (where d.due_date < public.today_local()) as oldest_overdue_date,
       sum(case when public.today_local() - d.doc_date <= 30 then d.balance else 0 end)::numeric(14,2) as age_0_30,
       sum(case when public.today_local() - d.doc_date between 31 and 60 then d.balance else 0 end)::numeric(14,2) as age_31_60,
       sum(case when public.today_local() - d.doc_date between 61 and 90 then d.balance else 0 end)::numeric(14,2) as age_61_90,
       sum(case when public.today_local() - d.doc_date > 90 then d.balance else 0 end)::numeric(14,2) as age_90_plus
from docs d join public.customers cu on cu.id = d.customer_id
group by d.customer_id, d.division_id, cu.name, cu.kind, cu.phone, cu.credit_limit;

create view public.supplier_balances with (security_invoker = true) as
select b.supplier_id, b.division_id, s.name as supplier_name, s.country,
       sum(b.balance)::numeric(14,2) as balance,
       sum(case when b.due_date < public.today_local() then b.balance else 0 end)::numeric(14,2) as overdue,
       sum(case when public.today_local() - b.bill_date <= 30 then b.balance else 0 end)::numeric(14,2) as age_0_30,
       sum(case when public.today_local() - b.bill_date between 31 and 60 then b.balance else 0 end)::numeric(14,2) as age_31_60,
       sum(case when public.today_local() - b.bill_date between 61 and 90 then b.balance else 0 end)::numeric(14,2) as age_61_90,
       sum(case when public.today_local() - b.bill_date > 90 then b.balance else 0 end)::numeric(14,2) as age_90_plus
from public.supplier_bills b join public.suppliers s on s.id = b.supplier_id
where b.balance > 0
group by b.supplier_id, b.division_id, s.name, s.country;

-- ───────────── KPI cards: total sales, cash collected, money owed to us, stock value (+ previous period + daily series) ─────────────
create or replace function public.dash_kpis(p_from date, p_to date, p_division uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_days int := p_to - p_from + 1; v_pfrom date := p_from - (p_to - p_from + 1); v_pto date := p_from - 1;
  v_sales numeric; v_psales numeric; v_cash numeric; v_pcash numeric; v_recv numeric; v_precv numeric; v_stock numeric; v_pstock numeric;
  v_cost numeric; v_series jsonb;
begin
  select coalesce(sum(total) filter (where public.local_day(sale_date) between p_from and p_to), 0),
         coalesce(sum(total) filter (where public.local_day(sale_date) between v_pfrom and v_pto), 0),
         coalesce(sum(cost_total) filter (where public.local_day(sale_date) between p_from and p_to), 0)
    into v_sales, v_psales, v_cost
    from public.sales where status = 'completed' and (p_division is null or division_id = p_division)
     and sale_date >= (v_pfrom - 1)::timestamptz;

  select coalesce(sum(amount) filter (where public.local_day(paid_at) between p_from and p_to), 0),
         coalesce(sum(amount) filter (where public.local_day(paid_at) between v_pfrom and v_pto), 0)
    into v_cash, v_pcash
    from public.payments where direction = 'in' and (p_division is null or division_id = p_division) and paid_at >= (v_pfrom - 1)::timestamptz;

  -- Money owed at the end of a day = invoices + due instalments up to that day − what was paid on them up to that day
  select coalesce(sum(case when d <= p_to then amt end), 0), coalesce(sum(case when d <= v_pto then amt end), 0) into v_recv, v_precv from (
    select public.local_day(s.sale_date) as d, s.total as amt from public.sales s
     where s.status = 'completed' and s.customer_id is not null and (p_division is null or s.division_id = p_division)
    union all
    select c.due_date, c.amount from public.contract_schedule c where (p_division is null or c.division_id = p_division)
    union all
    select public.local_day(p.paid_at), -a.amount from public.payment_allocations a join public.payments p on p.id = a.payment_id
     where a.bill_id is null and (p_division is null or p.division_id = p_division)
  ) x;

  select coalesce(sum(m.qty * pr.cost_price), 0), coalesce(sum(m.qty * pr.cost_price) filter (where public.local_day(m.occurred_at) <= v_pto), 0)
    into v_stock, v_pstock
    from public.stock_movements m join public.products pr on pr.id = m.product_id
   where (p_division is null or m.division_id = p_division);

  -- daily series for the sparklines
  with days as (select generate_series(p_from, p_to, interval '1 day')::date as d),
  s as (select public.local_day(sale_date) as d, sum(total) as v from public.sales
         where status = 'completed' and (p_division is null or division_id = p_division) and sale_date >= (p_from - 1)::timestamptz group by 1),
  c as (select public.local_day(paid_at) as d, sum(amount) as v from public.payments
         where direction = 'in' and (p_division is null or division_id = p_division) and paid_at >= (p_from - 1)::timestamptz group by 1),
  r as (select d, sum(amt) as v from (
          select public.local_day(s.sale_date) as d, s.total as amt from public.sales s
           where s.status = 'completed' and s.customer_id is not null and (p_division is null or s.division_id = p_division)
          union all select c.due_date, c.amount from public.contract_schedule c where (p_division is null or c.division_id = p_division)
          union all select public.local_day(p.paid_at), -a.amount from public.payment_allocations a join public.payments p on p.id = a.payment_id
           where a.bill_id is null and (p_division is null or p.division_id = p_division)) x group by d),
  k as (select public.local_day(m.occurred_at) as d, sum(m.qty * pr.cost_price) as v from public.stock_movements m
          join public.products pr on pr.id = m.product_id where (p_division is null or m.division_id = p_division) group by 1)
  select jsonb_agg(jsonb_build_object('d', days.d,
           'sales', coalesce(s.v, 0), 'cash', coalesce(c.v, 0),
           'receivables', round(coalesce((select sum(v) from r where r.d <= days.d), 0), 0),
           'stock', round(coalesce((select sum(v) from k where k.d <= days.d), 0), 0)) order by days.d)
    into v_series
    from days left join s on s.d = days.d left join c on c.d = days.d;

  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'prev_from', v_pfrom, 'prev_to', v_pto,
    'sales', round(v_sales, 2), 'prev_sales', round(v_psales, 2),
    'cash', round(v_cash, 2), 'prev_cash', round(v_pcash, 2),
    'receivables', round(v_recv, 2), 'prev_receivables', round(v_precv, 2),
    'stock_value', round(v_stock, 2), 'prev_stock_value', round(v_pstock, 2),
    'gross_margin_pct', case when v_sales > 0 then round((v_sales - v_cost) / v_sales * 100, 1) end,
    'series', coalesce(v_series, '[]'));
end $$;

-- ───────────── Division health cards ─────────────
create or replace function public.dash_divisions(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_rules jsonb; v_out jsonb := '[]'; d record; v_sales numeric; v_psales numeric; v_cost numeric; v_overdue numeric; v_recv numeric;
  v_low int; v_outs int; v_over int; v_risk int; v_overrun numeric; v_delayed int; v_pending int; v_status text; v_reasons jsonb;
  v_change numeric; v_extra jsonb; v_pfrom date := p_from - (p_to - p_from + 1); v_stock numeric;
begin
  select health_rules into v_rules from public.company_settings where id = 1;
  for d in select * from public.divisions where is_active and private.has_division_access(id) order by sort_order loop
    select coalesce(sum(total) filter (where public.local_day(sale_date) between p_from and p_to), 0),
           coalesce(sum(total) filter (where public.local_day(sale_date) between v_pfrom and p_from - 1), 0),
           coalesce(sum(cost_total) filter (where public.local_day(sale_date) between p_from and p_to), 0)
      into v_sales, v_psales, v_cost from public.sales where division_id = d.id and status = 'completed' and sale_date >= (v_pfrom - 1)::timestamptz;
    select coalesce(sum(overdue), 0), coalesce(sum(balance), 0) into v_overdue, v_recv from public.customer_balances where division_id = d.id;
    select count(*) filter (where is_low and reorder_level > 0), count(*) filter (where is_out and reorder_level > 0), coalesce(sum(value), 0)
      into v_low, v_outs, v_stock from public.product_stock where division_id = d.id;
    select count(*) filter (where health = 'over_budget'), count(*) filter (where health = 'at_risk'),
           coalesce(max(case when budget > 0 then (actual_cost - budget) / budget * 100 end) filter (where health = 'over_budget'), 0)
      into v_over, v_risk, v_overrun from public.project_costs where division_id = d.id;
    select count(*) into v_delayed from public.shipments where division_id = d.id and status not in ('in_warehouse', 'cancelled')
       and expected_arrival < public.today_local();
    select count(*) into v_pending from public.approval_requests where division_id = d.id and status = 'pending';

    v_change := case when v_psales > 0 then round((v_sales - v_psales) / v_psales * 100, 1) end;
    v_status := 'good'; v_reasons := '[]';
    if v_change is not null and v_change <= -(v_rules->>'sales_drop_problem_pct')::numeric then v_status := 'problem'; v_reasons := v_reasons || jsonb_build_object('k', 'sales_drop', 'v', v_change);
    elsif v_change is not null and v_change <= -(v_rules->>'sales_drop_watch_pct')::numeric then v_status := 'watch'; v_reasons := v_reasons || jsonb_build_object('k', 'sales_drop', 'v', v_change); end if;
    if v_overdue >= (v_rules->>'overdue_problem_amount')::numeric then v_status := 'problem'; v_reasons := v_reasons || jsonb_build_object('k', 'overdue', 'v', v_overdue);
    elsif v_overdue >= (v_rules->>'overdue_watch_amount')::numeric then v_status := case when v_status = 'problem' then v_status else 'watch' end; v_reasons := v_reasons || jsonb_build_object('k', 'overdue', 'v', v_overdue); end if;
    if v_outs >= (v_rules->>'stockouts_problem')::int then v_status := 'problem'; v_reasons := v_reasons || jsonb_build_object('k', 'stockouts', 'v', v_outs);
    elsif v_outs >= (v_rules->>'stockouts_watch')::int and v_outs > 0 then v_status := case when v_status = 'problem' then v_status else 'watch' end; v_reasons := v_reasons || jsonb_build_object('k', 'stockouts', 'v', v_outs); end if;
    if v_over > 0 and v_overrun > (v_rules->>'budget_overrun_problem_pct')::numeric then v_status := 'problem'; v_reasons := v_reasons || jsonb_build_object('k', 'over_budget', 'v', v_over);
    elsif v_over > 0 or v_risk > 0 then v_status := case when v_status = 'problem' then v_status else 'watch' end; v_reasons := v_reasons || jsonb_build_object('k', case when v_over > 0 then 'over_budget' else 'at_risk' end, 'v', greatest(v_over, v_risk)); end if;
    if v_delayed > 0 then v_status := case when v_status = 'problem' then v_status else 'watch' end; v_reasons := v_reasons || jsonb_build_object('k', 'shipments_delayed', 'v', v_delayed); end if;

    v_extra := case d.code
      when 'construction' then jsonb_build_object(
        'projects_active', (select count(*) from public.projects where division_id = d.id and status = 'active'),
        'units_available', (select count(*) from public.properties where division_id = d.id and is_active and status = 'available' and kind <> 'building'),
        'budget', (select coalesce(sum(budget), 0) from public.project_costs where division_id = d.id and health <> 'closed'),
        'actual_cost', (select coalesce(sum(actual_cost), 0) from public.project_costs where division_id = d.id and health <> 'closed'),
        'collected', (select coalesce(sum(amount), 0) from public.payments where division_id = d.id and direction = 'in' and public.local_day(paid_at) between p_from and p_to))
      when 'trading' then jsonb_build_object(
        'stock_tonnes', (select round(coalesce(sum(on_hand), 0) / 1000, 1) from public.product_stock where division_id = d.id and base_unit = 'kg'),
        'shipments_open', (select count(*) from public.shipments where division_id = d.id and status not in ('in_warehouse', 'cancelled')))
      when 'industrial' then jsonb_build_object(
        'deliveries_pending', (select count(*) from public.deliveries where division_id = d.id and status in ('pending', 'out')),
        'litres_sold', (select coalesce(sum(sl.base_qty), 0) from public.sale_lines sl join public.sales s on s.id = sl.sale_id
                         where s.division_id = d.id and s.status = 'completed' and public.local_day(s.sale_date) between p_from and p_to))
      else '{}'::jsonb end;

    v_out := v_out || jsonb_build_object('id', d.id, 'code', d.code, 'name', d.name, 'short_name', d.short_name, 'icon', d.icon,
      'sales', round(v_sales, 2), 'prev_sales', round(v_psales, 2), 'change_pct', v_change,
      'gross_margin_pct', case when v_sales > 0 then round((v_sales - v_cost) / v_sales * 100, 1) end,
      'receivables', v_recv, 'overdue', v_overdue, 'low_stock', v_low, 'out_of_stock', v_outs, 'stock_value', round(v_stock, 2),
      'projects_over_budget', v_over, 'projects_at_risk', v_risk, 'shipments_delayed', v_delayed, 'pending_approvals', v_pending,
      'status', v_status, 'reasons', v_reasons, 'extra', v_extra);
  end loop;
  return v_out;
end $$;

-- ───────────── "Needs your attention" ─────────────
create or replace function public.dash_attention(p_division uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'approvals', coalesce((select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object('id', a.id, 'type', a.type, 'title', a.title, 'amount', a.amount, 'created_at', a.created_at,
                                  'division', d.short_name, 'division_code', d.code, 'requested_by', pr.full_name) as x
          from public.approval_requests a left join public.divisions d on d.id = a.division_id
          left join public.profiles pr on pr.user_id = a.requested_by
         where a.status = 'pending' and (p_division is null or a.division_id = p_division)
         order by a.created_at limit 10) t), '[]'),
    'approvals_count', (select count(*) from public.approval_requests where status = 'pending' and (p_division is null or division_id = p_division)),
    'overdue', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('customer_id', customer_id, 'name', customer_name, 'phone', phone, 'overdue', sum(overdue),
                                  'oldest', min(oldest_overdue_date), 'divisions', count(*)) as x
          from public.customer_balances where overdue > 0 and (p_division is null or division_id = p_division)
         group by customer_id, customer_name, phone order by sum(overdue) desc limit 5) t), '[]'),
    'overdue_total', (select coalesce(sum(overdue), 0) from public.customer_balances where (p_division is null or division_id = p_division)),
    'low_stock', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('product_id', product_id, 'name', name, 'on_hand', on_hand, 'unit', base_unit, 'reorder_level', reorder_level,
                                  'is_out', is_out, 'division_id', division_id) as x
          from public.product_stock where reorder_level > 0 and (is_low or is_out) and (p_division is null or division_id = p_division)
         order by is_out desc, on_hand / nullif(reorder_level, 0) limit 8) t), '[]'),
    'low_stock_count', (select count(*) from public.product_stock where reorder_level > 0 and (is_low or is_out) and (p_division is null or division_id = p_division)),
    'projects', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('project_id', project_id, 'name', name, 'health', health, 'budget', budget, 'actual_cost', actual_cost,
                                  'progress_pct', progress_pct, 'spent_pct', spent_pct, 'end_date', end_date) as x
          from public.project_costs where health in ('over_budget', 'at_risk') and (p_division is null or division_id = p_division)
         order by health desc, spent_pct desc nulls last limit 5) t), '[]'),
    'shipments', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'number', number, 'origin', origin_country, 'status', status, 'expected_arrival', expected_arrival,
                                  'days_late', public.today_local() - expected_arrival) as x
          from public.shipments where status not in ('in_warehouse', 'cancelled') and expected_arrival < public.today_local()
           and (p_division is null or division_id = p_division) order by expected_arrival limit 5) t), '[]'),
    'cash_differences', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', c.id, 'location', l.name, 'date', c.count_date, 'expected', c.expected, 'counted', c.counted, 'difference', c.difference) as x
          from public.cash_counts c join public.locations l on l.id = c.location_id
         where c.count_date >= public.today_local() - 7
           and abs(c.difference) > (select low_cash_difference_tolerance from public.company_settings where id = 1)
           and (p_division is null or c.division_id = p_division) order by c.count_date desc limit 5) t), '[]'),
    'deliveries', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'number', number, 'status', status, 'scheduled_date', scheduled_date, 'destination', destination) as x
          from public.deliveries where status in ('pending', 'out') and scheduled_date < public.today_local()
           and (p_division is null or division_id = p_division) order by scheduled_date limit 5) t), '[]'),
    'material_requests', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', r.id, 'number', r.number, 'project', p.name, 'created_at', r.created_at, 'source', r.source) as x
          from public.material_requests r join public.projects p on p.id = r.project_id
         where r.status in ('pending', 'approved') and (p_division is null or r.division_id = p_division) order by r.created_at limit 5) t), '[]')
  )
$$;

-- ───────────── Group view: sales by division over time, margins, cash position, top lists ─────────────
create or replace function public.dash_group(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with params as (select case when p_to - p_from > 45 then 'week' else 'day' end as bucket),
  s as (
    select date_trunc((select bucket from params), public.local_day(sa.sale_date)::timestamp)::date as b, d.code, sum(sa.total) as total, sum(sa.cost_total) as cost
      from public.sales sa join public.divisions d on d.id = sa.division_id
     where sa.status = 'completed' and public.local_day(sa.sale_date) between p_from and p_to
     group by 1, 2),
  cash as (
    select division_id, case when method in ('mtn_momo', 'airtel_money') then 'momo' when method in ('bank', 'cheque') then 'bank' else 'cash' end as k,
           sum(case when direction = 'in' then amount else -amount end) as v from public.payments group by 1, 2
    union all
    select division_id, case when method in ('mtn_momo', 'airtel_money') then 'momo' when method in ('bank', 'cheque') then 'bank' else 'cash' end, -sum(amount)
      from public.expenses group by 1, 2)
  select jsonb_build_object(
    'bucket', (select bucket from params),
    'sales_by_division', coalesce((select jsonb_agg(jsonb_build_object('b', b, 'code', code, 'total', total) order by b, code) from s), '[]'),
    'margin_by_division', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'sales', sum_total, 'margin_pct',
        case when sum_total > 0 then round((sum_total - sum_cost) / sum_total * 100, 1) end) order by code)
        from (select code, sum(total) as sum_total, sum(cost) as sum_cost from s group by code) m), '[]'),
    'cash_position', coalesce((select jsonb_agg(jsonb_build_object('code', d.code, 'name', d.short_name,
        'cash', coalesce((select sum(v) from cash where division_id = d.id and k = 'cash'), 0),
        'momo', coalesce((select sum(v) from cash where division_id = d.id and k = 'momo'), 0),
        'bank', coalesce((select sum(v) from cash where division_id = d.id and k = 'bank'), 0)) order by d.sort_order)
        from public.divisions d where d.is_active and private.has_division_access(d.id)), '[]'),
    'top_customers', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'total', sum(sa.total)) as x from public.sales sa join public.customers c on c.id = sa.customer_id
         where sa.status = 'completed' and public.local_day(sa.sale_date) between p_from and p_to group by c.id, c.name order by sum(sa.total) desc limit 5) t), '[]'),
    'top_products', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', p.id, 'name', p.name, 'division', d.short_name, 'total', sum(sl.line_total), 'qty', sum(sl.base_qty), 'unit', p.base_unit) as x
          from public.sale_lines sl join public.sales sa on sa.id = sl.sale_id join public.products p on p.id = sl.product_id join public.divisions d on d.id = p.division_id
         where sa.status = 'completed' and public.local_day(sa.sale_date) between p_from and p_to
         group by p.id, p.name, d.short_name, p.base_unit order by sum(sl.line_total) desc limit 5) t), '[]'),
    'top_debtors', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', customer_id, 'name', customer_name, 'balance', sum(balance), 'overdue', sum(overdue)) as x
          from public.customer_balances group by customer_id, customer_name order by sum(balance) desc limit 5) t), '[]')
  )
$$;

-- ───────────── Reports ─────────────
create or replace function public.report_pnl(p_from date, p_to date, p_division uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with sl as (select coalesce(sum(total), 0) as revenue, coalesce(sum(cost_total), 0) as cogs, coalesce(sum(vat_amount), 0) as vat, count(*) as n
                from public.sales where status = 'completed' and public.local_day(sale_date) between p_from and p_to and (p_division is null or division_id = p_division)),
       ex as (select category, sum(amount) as amount from public.expenses
               where expense_date between p_from and p_to and (p_division is null or division_id = p_division) group by category),
       lab as (select coalesce(sum(amount), 0) as labour from public.attendance
               where work_date between p_from and p_to and (p_division is null or division_id = p_division)),
       mat as (select coalesce(sum(value), 0) as materials from public.stock_transfers
               where project_id is not null and public.local_day(transfer_date) between p_from and p_to
                 and (p_division is null or to_division_id = p_division))
  select jsonb_build_object(
    'revenue', sl.revenue, 'vat', sl.vat, 'cogs', sl.cogs, 'gross_profit', sl.revenue - sl.cogs, 'sales_count', sl.n,
    'gross_margin_pct', case when sl.revenue > 0 then round((sl.revenue - sl.cogs) / sl.revenue * 100, 1) end,
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'amount', amount) order by amount desc) from ex), '[]'),
    'expenses_total', coalesce((select sum(amount) from ex), 0),
    'labour', lab.labour, 'project_materials', mat.materials,
    'net_profit', sl.revenue - sl.cogs - coalesce((select sum(amount) from ex), 0) - lab.labour - mat.materials)
  from sl, lab, mat
$$;

create or replace function public.report_sales_summary(p_from date, p_to date, p_division uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'total', t, 'count', n) order by d) from (
        select public.local_day(sale_date) as d, sum(total) as t, count(*) as n from public.sales
         where status = 'completed' and public.local_day(sale_date) between p_from and p_to and (p_division is null or division_id = p_division) group by 1) x), '[]'),
    'by_product', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('product', p.name, 'sku', p.sku, 'qty', sum(l.base_qty), 'unit', p.base_unit, 'revenue', sum(l.line_total),
                                  'cost', sum(l.base_qty * l.unit_cost), 'margin', sum(l.line_total) - sum(l.base_qty * l.unit_cost)) as x
          from public.sale_lines l join public.sales s on s.id = l.sale_id join public.products p on p.id = l.product_id
         where s.status = 'completed' and public.local_day(s.sale_date) between p_from and p_to and (p_division is null or s.division_id = p_division)
         group by p.name, p.sku, p.base_unit order by sum(l.line_total) desc limit 200) t), '[]'),
    'by_method', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'amount', amt)) from (
        select method, sum(amount) as amt from public.payments where direction = 'in' and public.local_day(paid_at) between p_from and p_to
           and (p_division is null or division_id = p_division) group by method) m), '[]'))
$$;

create or replace function public.customer_statement(p_customer uuid, p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with lines as (
    select public.local_day(s.sale_date) as d, 'invoice' as kind, s.number as ref, d.short_name as division, s.total as debit, 0::numeric as credit
      from public.sales s join public.divisions d on d.id = s.division_id where s.customer_id = p_customer and s.status = 'completed'
    union all
    select c.due_date, 'instalment', c.label, d.short_name, c.amount, 0 from public.contract_schedule c join public.divisions d on d.id = c.division_id
     where c.customer_id = p_customer and c.due_date <= greatest(p_to, public.today_local())
    union all
    select public.local_day(p.paid_at), 'payment', p.number || coalesce(' · ' || p.reference, ''), d.short_name, 0, p.amount
      from public.payments p join public.divisions d on d.id = p.division_id where p.customer_id = p_customer and p.direction = 'in')
  select jsonb_build_object(
    'opening', coalesce((select sum(debit - credit) from lines where d < p_from), 0),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'kind', kind, 'ref', ref, 'division', division, 'debit', debit, 'credit', credit) order by d, kind desc)
                       from lines where d between p_from and p_to), '[]'),
    'closing', coalesce((select sum(debit - credit) from lines where d <= p_to), 0))
$$;

-- ───────────── Global search (customers, products, invoices, projects, suppliers, shipments) ─────────────
create or replace function public.global_search(q text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with t as (select '%' || replace(replace(trim(q), '%', ''), '_', '') || '%' as p)
  select case when length(trim(coalesce(q, ''))) < 2 then '[]'::jsonb else coalesce((select jsonb_agg(x) from (
    (select jsonb_build_object('kind', 'customer', 'id', id, 'title', name, 'sub', coalesce(phone, kind)) as x from public.customers, t
      where is_active and (name ilike t.p or phone ilike t.p) limit 5)
    union all
    (select jsonb_build_object('kind', 'product', 'id', id, 'title', name, 'sub', sku, 'division_id', division_id) from public.products, t
      where is_active and (name ilike t.p or sku ilike t.p or barcode = trim(q)) limit 5)
    union all
    (select jsonb_build_object('kind', 'sale', 'id', s.id, 'title', s.number, 'sub', coalesce(c.name, 'Walk-in') || ' · ' || s.total::text, 'division_id', s.division_id)
       from public.sales s left join public.customers c on c.id = s.customer_id, t where s.number ilike t.p or s.ebm_receipt_no ilike t.p limit 5)
    union all
    (select jsonb_build_object('kind', 'project', 'id', id, 'title', name, 'sub', number) from public.projects, t where name ilike t.p or number ilike t.p limit 5)
    union all
    (select jsonb_build_object('kind', 'supplier', 'id', id, 'title', name, 'sub', country) from public.suppliers, t where is_active and name ilike t.p limit 3)
    union all
    (select jsonb_build_object('kind', 'shipment', 'id', id, 'title', number, 'sub', origin_country || ' · ' || status) from public.shipments, t
      where number ilike t.p or container_no ilike t.p limit 3)
  ) r), '[]'::jsonb) end
$$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
