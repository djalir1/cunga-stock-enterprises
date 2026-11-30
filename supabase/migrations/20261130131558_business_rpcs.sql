-- Business operations. Each is a SECURITY DEFINER function in `private` that checks permission + division
-- access itself, with a same-signature SECURITY INVOKER wrapper in `public` for the API.

-- ───────────── Approvals: raise a request (notifies everyone who can decide) ─────────────
create or replace function private.request_approval(p_type text, p_division uuid, p_title text, p_amount numeric,
  p_details jsonb, p_ref_type text, p_ref_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.approval_requests (division_id, type, title, amount, details, ref_type, ref_id)
  values (p_division, p_type, p_title, p_amount, coalesce(p_details, '{}'), p_ref_type, p_ref_id)
  returning id into v_id;
  perform private.notify_perm('approvals.decide', p_division, 'approval', 'Approval needed: ' || p_title,
    case when p_amount is not null then 'RWF ' || to_char(p_amount, 'FM999G999G999G990') else '' end, '/approvals?id=' || v_id);
  return v_id;
end $$;

-- ───────────── Payments ─────────────
create or replace function private.add_payment(p_dir text, p_div uuid, p_loc uuid, p_method text, p_amount numeric,
  p_customer uuid, p_supplier uuid, p_worker uuid, p_ref text, p_note text, p_at timestamptz,
  p_sale uuid default null, p_schedule uuid default null, p_bill uuid default null,
  p_currency text default 'RWF', p_original numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_method not in ('cash', 'mtn_momo', 'airtel_money', 'bank', 'cheque') then perform private.fail('payment.bad_method'); end if;
  if coalesce(p_amount, 0) <= 0 then perform private.fail('payment.bad_amount'); end if;
  insert into public.payments (division_id, location_id, direction, method, amount, currency, original_amount,
                               customer_id, supplier_id, worker_id, reference, note, paid_at)
  values (p_div, p_loc, p_dir, p_method, round(p_amount, 2), coalesce(p_currency, 'RWF'), p_original,
          p_customer, p_supplier, p_worker, nullif(p_ref, ''), nullif(p_note, ''), coalesce(p_at, now()))
  returning id into v_id;
  if num_nonnulls(p_sale, p_schedule, p_bill) = 1 then
    insert into public.payment_allocations (payment_id, sale_id, schedule_id, bill_id, amount)
    values (v_id, p_sale, p_schedule, p_bill, round(p_amount, 2));
  end if;
  return v_id;
end $$;

-- A customer payment "on account": pay the oldest open invoices and instalments of that division first
create or replace function private.allocate_fifo(p_payment uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; v_left numeric; v_doc record; v_amt numeric;
begin
  select * into v_pay from public.payments where id = p_payment;
  v_left := v_pay.amount - coalesce((select sum(amount) from public.payment_allocations where payment_id = p_payment), 0);
  for v_doc in
    select 'sale' as k, s.id, s.balance, s.sale_date::date as d from public.sales s
     where s.customer_id = v_pay.customer_id and s.division_id = v_pay.division_id and s.status = 'completed' and s.balance > 0
    union all
    select 'schedule', c.id, c.balance, c.due_date from public.contract_schedule c
     where c.customer_id = v_pay.customer_id and c.division_id = v_pay.division_id and c.balance > 0
    order by d, k
  loop
    exit when v_left <= 0;
    v_amt := least(v_left, v_doc.balance);
    insert into public.payment_allocations (payment_id, sale_id, schedule_id, amount)
    values (p_payment, case when v_doc.k = 'sale' then v_doc.id end, case when v_doc.k = 'schedule' then v_doc.id end, v_amt);
    v_left := v_left - v_amt;
  end loop;
  return v_left; -- unallocated (advance)
end $$;

create or replace function private.record_payment(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_div uuid := (p->>'division_id')::uuid; v_dir text := coalesce(p->>'direction', 'in');
  v_amount numeric := (p->>'amount')::numeric; v_sale public.sales; v_sch public.contract_schedule; v_bill public.supplier_bills;
  v_customer uuid := nullif(p->>'customer_id', '')::uuid; v_supplier uuid := nullif(p->>'supplier_id', '')::uuid;
  v_id uuid; v_left numeric; v_number text;
begin
  perform private.require_perm('payments.record', v_div);
  if v_dir not in ('in', 'out') then perform private.fail('payment.bad_direction'); end if;
  if nullif(p->>'sale_id', '') is not null then
    select * into v_sale from public.sales where id = (p->>'sale_id')::uuid and division_id = v_div and status = 'completed';
    if v_sale.id is null then perform private.fail('payment.bad_document'); end if;
    if v_amount > v_sale.balance then perform private.fail('payment.more_than_balance'); end if;
    v_customer := v_sale.customer_id;
  elsif nullif(p->>'schedule_id', '') is not null then
    select * into v_sch from public.contract_schedule where id = (p->>'schedule_id')::uuid and division_id = v_div;
    if v_sch.id is null then perform private.fail('payment.bad_document'); end if;
    if v_amount > v_sch.balance then perform private.fail('payment.more_than_balance'); end if;
    v_customer := v_sch.customer_id;
  elsif nullif(p->>'bill_id', '') is not null then
    select * into v_bill from public.supplier_bills where id = (p->>'bill_id')::uuid and division_id = v_div;
    if v_bill.id is null then perform private.fail('payment.bad_document'); end if;
    if v_amount > v_bill.balance then perform private.fail('payment.more_than_balance'); end if;
    v_supplier := v_bill.supplier_id; v_dir := 'out';
  end if;
  v_id := private.add_payment(v_dir, v_div, nullif(p->>'location_id', '')::uuid, p->>'method', v_amount, v_customer, v_supplier,
    nullif(p->>'worker_id', '')::uuid, p->>'reference', p->>'note', coalesce((p->>'paid_at')::timestamptz, now()),
    v_sale.id, v_sch.id, v_bill.id, coalesce(p->>'currency', 'RWF'), (p->>'original_amount')::numeric);
  if v_dir = 'in' and v_customer is not null and v_sale.id is null and v_sch.id is null then
    v_left := private.allocate_fifo(v_id);
  end if;
  select number into v_number from public.payments where id = v_id;
  return jsonb_build_object('id', v_id, 'number', v_number, 'unallocated', coalesce(v_left, 0));
end $$;

-- ───────────── Sales (POS and orders) ─────────────
create or replace function private.complete_sale(p_sale uuid, p_payments jsonb, p_at timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sale public.sales; v_line record; v_cost numeric := 0; v_pay jsonb; v_left numeric; v_amt numeric;
begin
  select * into v_sale from public.sales where id = p_sale for update;
  if v_sale.status not in ('pending_approval', 'completed') or (v_sale.status = 'completed' and v_sale.cost_total > 0) then
    perform private.fail('sale.not_pending');
  end if;
  for v_line in select sl.*, p.cost_price from public.sale_lines sl join public.products p on p.id = sl.product_id where sl.sale_id = p_sale loop
    perform private.post_movement(v_sale.division_id, v_sale.location_id, v_line.product_id, -v_line.base_qty, 'sale',
      v_line.cost_price, v_line.grade, v_line.batch_no, 'sale', p_sale, v_sale.number, p_at);
    update public.sale_lines set unit_cost = v_line.cost_price where id = v_line.id;
    v_cost := v_cost + v_line.base_qty * v_line.cost_price;
  end loop;
  update public.sales set status = 'completed', cost_total = round(v_cost, 2), pending_payments = null,
         delivery_status = case when kind = 'order' then 'pending' else 'none' end
   where id = p_sale;
  v_left := v_sale.total;
  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]')) loop
    v_amt := least(coalesce((v_pay->>'amount')::numeric, 0), v_left);
    continue when v_amt <= 0 or v_pay->>'method' = 'credit';
    perform private.add_payment('in', v_sale.division_id, v_sale.location_id, v_pay->>'method', v_amt, v_sale.customer_id,
      null, null, v_pay->>'reference', null, p_at, p_sale);
    v_left := v_left - v_amt;
  end loop;
end $$;

-- Customer's open balance on invoices and due instalments (all divisions): used by the credit-limit check
create or replace function private.customer_open_balance(p_customer uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(balance) from public.sales where customer_id = p_customer and status = 'completed'), 0)
       + coalesce((select sum(balance) from public.contract_schedule where customer_id = p_customer and due_date <= current_date), 0)
$$;

create or replace function private.create_sale(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_div uuid := (p->>'division_id')::uuid; v_loc uuid := (p->>'location_id')::uuid;
  v_cust uuid := nullif(p->>'customer_id', '')::uuid; v_kind text := coalesce(nullif(p->>'kind', ''), 'pos');
  v_set public.company_settings; v_cust_row public.customers; v_level text; v_sale_id uuid; v_number text;
  v_line jsonb; v_prod public.products; v_factor numeric; v_qty numeric; v_price numeric; v_line_total numeric;
  v_subtotal numeric := 0; v_vat numeric := 0; v_discount numeric := coalesce((p->>'discount_amount')::numeric, 0);
  v_total numeric; v_paid numeric := 0; v_pay jsonb; v_reasons jsonb := '[]'; v_existing record; v_unit text;
  v_today date; v_credit numeric; v_approval uuid;
begin
  perform private.require_perm('sales.create', v_div);
  if p->>'client_ref' is not null then
    select id, number, status into v_existing from public.sales where client_ref = p->>'client_ref';
    if found then return jsonb_build_object('id', v_existing.id, 'number', v_existing.number, 'status', v_existing.status, 'duplicate', true); end if;
  end if;
  select * into v_set from public.company_settings where id = 1;
  v_today := (now() at time zone v_set.timezone)::date;
  if not exists (select 1 from public.locations where id = v_loc and division_id = v_div and is_active) then perform private.fail('sale.bad_location'); end if;
  if jsonb_array_length(coalesce(p->'lines', '[]')) = 0 then perform private.fail('sale.no_lines'); end if;
  if v_kind not in ('pos', 'order') then perform private.fail('sale.bad_kind'); end if;
  if v_cust is not null then
    select * into v_cust_row from public.customers where id = v_cust and is_active;
    if v_cust_row.id is null then perform private.fail('sale.bad_customer'); end if;
  end if;
  v_level := coalesce(nullif(p->>'price_level', ''), v_cust_row.price_level, 'retail');

  insert into public.sales (division_id, location_id, customer_id, kind, status, price_level, due_date, ebm_receipt_no,
                            is_export, destination, notes, client_ref)
  values (v_div, v_loc, v_cust, v_kind, 'pending_approval', v_level,
          coalesce((p->>'due_date')::date, v_today + coalesce(v_cust_row.payment_terms_days, 0)),
          nullif(p->>'ebm_receipt_no', ''), coalesce((p->>'is_export')::boolean, false), nullif(p->>'destination', ''),
          nullif(p->>'notes', ''), p->>'client_ref')
  returning id, number into v_sale_id, v_number;

  for v_line in select * from jsonb_array_elements(p->'lines') loop
    select * into v_prod from public.products where id = (v_line->>'product_id')::uuid and division_id = v_div and is_active;
    if v_prod.id is null then perform private.fail('sale.bad_product'); end if;
    v_factor := coalesce((v_line->>'factor')::numeric, 1);
    v_unit := coalesce(nullif(v_line->>'unit_code', ''), v_prod.base_unit);
    v_qty := (v_line->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 or v_factor <= 0 then perform private.fail('sale.bad_qty'); end if;
    v_price := coalesce((v_line->>'unit_price')::numeric,
      (select pp.price from public.product_prices pp where pp.product_id = v_prod.id and pp.price_level = v_level) * v_factor,
      (select pp.price from public.product_prices pp where pp.product_id = v_prod.id and pp.price_level = 'retail') * v_factor);
    if v_price is null or v_price < 0 then perform private.fail('sale.no_price'); end if;
    v_line_total := round(v_qty * v_price, 2);
    insert into public.sale_lines (sale_id, product_id, unit_code, factor, qty, unit_price, vat_rate, line_total, unit_cost, grade, batch_no)
    values (v_sale_id, v_prod.id, v_unit, v_factor, v_qty, v_price, case when v_prod.vat_applicable then v_set.vat_rate else 0 end,
            v_line_total, v_prod.cost_price, nullif(v_line->>'grade', ''), nullif(v_line->>'batch_no', ''));
    v_subtotal := v_subtotal + v_line_total;
  end loop;

  if v_discount < 0 or v_discount > v_subtotal then perform private.fail('sale.bad_discount'); end if;
  if v_set.prices_include_vat then
    select coalesce(sum(round(line_total * (1 - v_discount / nullif(v_subtotal, 0)) * vat_rate / (100 + vat_rate), 2)), 0) into v_vat
      from public.sale_lines where sale_id = v_sale_id and vat_rate > 0;
    v_total := v_subtotal - v_discount;
  else
    select coalesce(sum(round(line_total * (1 - v_discount / nullif(v_subtotal, 0)) * vat_rate / 100, 2)), 0) into v_vat
      from public.sale_lines where sale_id = v_sale_id and vat_rate > 0;
    v_total := v_subtotal - v_discount + v_vat;
  end if;

  for v_pay in select * from jsonb_array_elements(coalesce(p->'payments', '[]')) loop
    if v_pay->>'method' <> 'credit' then v_paid := v_paid + coalesce((v_pay->>'amount')::numeric, 0); end if;
  end loop;
  v_credit := greatest(v_total - v_paid, 0);
  if v_credit > 0 and v_cust is null then perform private.fail('sale.credit_needs_customer'); end if;

  update public.sales set subtotal = v_subtotal, discount_amount = v_discount, vat_amount = v_vat, total = v_total where id = v_sale_id;

  -- Owner approval needed? (the owner's own sales never wait)
  if not private.is_owner() then
    if v_subtotal > 0 and v_discount / v_subtotal * 100 > v_set.discount_approval_pct then
      v_reasons := v_reasons || jsonb_build_object('reason', 'discount', 'discount_pct', round(v_discount / v_subtotal * 100, 1), 'limit_pct', v_set.discount_approval_pct);
    end if;
    if v_credit > 0 and v_set.require_credit_limit_approval
       and private.customer_open_balance(v_cust) + v_credit > v_cust_row.credit_limit then
      v_reasons := v_reasons || jsonb_build_object('reason', 'credit_limit', 'credit', v_credit,
        'open_balance', private.customer_open_balance(v_cust), 'credit_limit', v_cust_row.credit_limit);
    end if;
  end if;

  if jsonb_array_length(v_reasons) > 0 then
    update public.sales set pending_payments = coalesce(p->'payments', '[]'), approval_reasons = v_reasons where id = v_sale_id;
    v_approval := private.request_approval(
      case when v_reasons->0->>'reason' = 'discount' then 'discount' else 'credit_sale' end, v_div,
      v_number || ' · ' || coalesce(v_cust_row.name, 'Walk-in') ||
        case when v_reasons->0->>'reason' = 'discount' then ' · discount ' || (v_reasons->0->>'discount_pct') || '%' else ' · over credit limit' end,
      v_total, jsonb_build_object('reasons', v_reasons, 'customer', v_cust_row.name, 'credit', v_credit), 'sale', v_sale_id);
    return jsonb_build_object('id', v_sale_id, 'number', v_number, 'status', 'pending_approval', 'approval_id', v_approval, 'reasons', v_reasons);
  end if;

  perform private.complete_sale(v_sale_id, p->'payments', now());
  return jsonb_build_object('id', v_sale_id, 'number', v_number, 'status', 'completed', 'total', v_total, 'credit', v_credit);
end $$;

create or replace function private.set_sale_ebm(p_sale uuid, p_ebm text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_div uuid;
begin
  select division_id into v_div from public.sales where id = p_sale;
  perform private.require_perm('sales.create', v_div);
  update public.sales set ebm_receipt_no = nullif(trim(p_ebm), '') where id = p_sale;
end $$;

-- ───────────── Purchasing & receiving ─────────────
create or replace function private.save_purchase_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_div uuid := (p->>'division_id')::uuid; v_id uuid; v_number text; v_total numeric := 0; v_fx numeric;
  v_line jsonb; v_set public.company_settings; v_status text; v_supplier text;
begin
  perform private.require_perm('purchases.manage', v_div);
  select * into v_set from public.company_settings where id = 1;
  if jsonb_array_length(coalesce(p->'lines', '[]')) = 0 then perform private.fail('po.no_lines'); end if;
  if not exists (select 1 from public.locations where id = (p->>'location_id')::uuid and division_id = v_div) then perform private.fail('po.bad_location'); end if;
  v_fx := coalesce(nullif(p->>'fx_rate', '')::numeric, 1);
  insert into public.purchase_orders (division_id, supplier_id, location_id, status, order_date, expected_date, currency, fx_rate, notes)
  values (v_div, (p->>'supplier_id')::uuid, (p->>'location_id')::uuid, 'pending_approval',
          coalesce((p->>'order_date')::date, current_date), nullif(p->>'expected_date', '')::date,
          coalesce(nullif(p->>'currency', ''), 'RWF'), v_fx, nullif(p->>'notes', ''))
  returning id, number into v_id, v_number;
  for v_line in select * from jsonb_array_elements(p->'lines') loop
    if not exists (select 1 from public.products where id = (v_line->>'product_id')::uuid and division_id = v_div) then perform private.fail('po.bad_product'); end if;
    insert into public.purchase_order_lines (po_id, product_id, qty, unit_cost, grade)
    values (v_id, (v_line->>'product_id')::uuid, (v_line->>'qty')::numeric, (v_line->>'unit_cost')::numeric, nullif(v_line->>'grade', ''));
    v_total := v_total + (v_line->>'qty')::numeric * (v_line->>'unit_cost')::numeric;
  end loop;
  v_status := case when not private.is_owner() and v_total * v_fx > v_set.purchase_approval_threshold then 'pending_approval' else 'approved' end;
  update public.purchase_orders set total = round(v_total, 2), total_rwf = round(v_total * v_fx, 2), status = v_status where id = v_id;
  if v_status = 'pending_approval' then
    select name into v_supplier from public.suppliers where id = (p->>'supplier_id')::uuid;
    perform private.request_approval('purchase', v_div, v_number || ' · ' || v_supplier, round(v_total * v_fx, 2),
      jsonb_build_object('supplier', v_supplier, 'currency', coalesce(nullif(p->>'currency', ''), 'RWF'), 'total', round(v_total, 2)), 'purchase_order', v_id);
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number, 'status', v_status);
end $$;

-- Receive against a PO (partial deliveries allowed) or a direct local purchase (farmers, cooperatives)
create or replace function private.receive_goods(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_po public.purchase_orders; v_div uuid; v_loc uuid := (p->>'location_id')::uuid; v_supplier uuid;
  v_id uuid; v_number text; v_line jsonb; v_pol public.purchase_order_lines; v_qty numeric; v_cost numeric; v_total numeric := 0;
  v_product uuid; v_bill uuid; v_fx numeric := 1;
begin
  if nullif(p->>'po_id', '') is not null then
    select * into v_po from public.purchase_orders where id = (p->>'po_id')::uuid for update;
    if v_po.id is null then perform private.fail('po.not_found'); end if;
    if v_po.status not in ('approved', 'partially_received') then perform private.fail('po.not_receivable'); end if;
    v_div := v_po.division_id; v_supplier := v_po.supplier_id; v_fx := v_po.fx_rate;
    v_loc := coalesce(v_loc, v_po.location_id);
  else
    v_div := (p->>'division_id')::uuid; v_supplier := nullif(p->>'supplier_id', '')::uuid;
  end if;
  perform private.require_perm('stock.receive', v_div);
  if not exists (select 1 from public.locations where id = v_loc and division_id = v_div) then perform private.fail('receive.bad_location'); end if;

  insert into public.goods_receipts (division_id, po_id, location_id, supplier_id, supplier_invoice_no, notes, received_at)
  values (v_div, v_po.id, v_loc, v_supplier, nullif(p->>'supplier_invoice_no', ''), nullif(p->>'notes', ''), coalesce((p->>'received_at')::timestamptz, now()))
  returning id, number into v_id, v_number;

  for v_line in select * from jsonb_array_elements(coalesce(p->'lines', '[]')) loop
    v_qty := coalesce((v_line->>'qty')::numeric, 0);
    continue when v_qty <= 0;
    if v_po.id is not null then
      select * into v_pol from public.purchase_order_lines where id = (v_line->>'po_line_id')::uuid and po_id = v_po.id for update;
      if v_pol.id is null then perform private.fail('receive.bad_line'); end if;
      if v_pol.received_qty + v_qty > v_pol.qty then perform private.fail('receive.more_than_ordered'); end if;
      v_product := v_pol.product_id; v_cost := round(v_pol.unit_cost * v_fx, 2);
      update public.purchase_order_lines set received_qty = received_qty + v_qty where id = v_pol.id;
    else
      v_product := (v_line->>'product_id')::uuid; v_cost := coalesce((v_line->>'unit_cost')::numeric, 0);
      if not exists (select 1 from public.products where id = v_product and division_id = v_div) then perform private.fail('receive.bad_product'); end if;
    end if;
    perform private.post_movement(v_div, v_loc, v_product, v_qty, 'receipt', v_cost, coalesce(nullif(v_line->>'grade', ''), v_pol.grade),
      nullif(v_line->>'batch_no', ''), 'goods_receipt', v_id, v_number, coalesce((p->>'received_at')::timestamptz, now()));
    insert into public.goods_receipt_lines (receipt_id, po_line_id, product_id, qty, unit_cost_rwf, grade, batch_no)
    values (v_id, v_pol.id, v_product, v_qty, v_cost, coalesce(nullif(v_line->>'grade', ''), v_pol.grade), nullif(v_line->>'batch_no', ''));
    v_total := v_total + v_qty * v_cost;
    v_pol := null;
  end loop;
  if v_total = 0 then perform private.fail('receive.nothing'); end if;
  update public.goods_receipts set total_rwf = round(v_total, 2) where id = v_id;

  if v_po.id is not null then
    update public.purchase_orders set status = case when exists (select 1 from public.purchase_order_lines where po_id = v_po.id and received_qty < qty)
      then 'partially_received' else 'received' end where id = v_po.id;
  end if;
  -- Supplier owes → bill (payable). Paid on the spot (e.g. a farmer paid cash) → payment out at once.
  if v_supplier is not null and coalesce((p->>'create_bill')::boolean, true) then
    insert into public.supplier_bills (division_id, supplier_id, po_id, receipt_id, supplier_invoice_no, amount, due_date)
    values (v_div, v_supplier, v_po.id, v_id, nullif(p->>'supplier_invoice_no', ''), round(v_total, 2),
            coalesce(nullif(p->>'bill_due_date', '')::date, current_date + 30))
    returning id into v_bill;
    if nullif(p->>'pay_now_method', '') is not null then
      perform private.add_payment('out', v_div, v_loc, p->>'pay_now_method', round(v_total, 2), null, v_supplier, null,
        v_number, null, now(), null, null, v_bill);
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number, 'total', round(v_total, 2));
end $$;

-- ───────────── Transfers (between shops / warehouses, or issue to a construction site) ─────────────
create or replace function private.do_transfer(p jsonb, p_check boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_from public.locations; v_to public.locations; v_id uuid; v_number text; v_line jsonb; v_prod public.products;
  v_qty numeric; v_value numeric := 0; v_project uuid := nullif(p->>'project_id', '')::uuid; v_at timestamptz := coalesce((p->>'at')::timestamptz, now());
begin
  select * into v_from from public.locations where id = (p->>'from_location_id')::uuid;
  select * into v_to from public.locations where id = (p->>'to_location_id')::uuid;
  if v_from.id is null or v_to.id is null or v_from.id = v_to.id then perform private.fail('transfer.bad_locations'); end if;
  if p_check then perform private.require_perm('stock.transfer', v_from.division_id); end if;
  if v_to.type <> 'site' and v_to.division_id is distinct from v_from.division_id then perform private.fail('transfer.other_division'); end if;
  if v_to.type = 'site' and v_project is null then
    select id into v_project from public.projects where site_location_id = v_to.id and status in ('planning', 'active', 'on_hold') order by created_at desc limit 1;
  end if;
  if jsonb_array_length(coalesce(p->'lines', '[]')) = 0 then perform private.fail('transfer.no_lines'); end if;

  insert into public.stock_transfers (division_id, from_location_id, to_location_id, to_division_id, project_id, material_request_id, notes, transfer_date)
  values (v_from.division_id, v_from.id, v_to.id, v_to.division_id, v_project, nullif(p->>'material_request_id', '')::uuid, nullif(p->>'notes', ''), v_at)
  returning id, number into v_id, v_number;

  for v_line in select * from jsonb_array_elements(p->'lines') loop
    select * into v_prod from public.products where id = (v_line->>'product_id')::uuid and division_id = v_from.division_id;
    if v_prod.id is null then perform private.fail('transfer.bad_product'); end if;
    v_qty := (v_line->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then perform private.fail('transfer.bad_qty'); end if;
    perform private.post_movement(v_from.division_id, v_from.id, v_prod.id, -v_qty,
      case when v_to.type = 'site' then 'issue_to_project' else 'transfer_out' end, v_prod.cost_price,
      nullif(v_line->>'grade', ''), nullif(v_line->>'batch_no', ''), 'transfer', v_id, v_number, v_at);
    -- Stock issued to a site is used up by the project (its cost goes to the project); otherwise it arrives
    if v_to.type <> 'site' then
      perform private.post_movement(v_from.division_id, v_to.id, v_prod.id, v_qty, 'transfer_in', v_prod.cost_price,
        nullif(v_line->>'grade', ''), nullif(v_line->>'batch_no', ''), 'transfer', v_id, v_number, v_at);
    end if;
    insert into public.stock_transfer_lines (transfer_id, product_id, qty, unit_cost, grade, batch_no)
    values (v_id, v_prod.id, v_qty, v_prod.cost_price, nullif(v_line->>'grade', ''), nullif(v_line->>'batch_no', ''));
    v_value := v_value + v_qty * v_prod.cost_price;
  end loop;
  update public.stock_transfers set value = round(v_value, 2) where id = v_id;
  return jsonb_build_object('id', v_id, 'number', v_number, 'value', round(v_value, 2), 'project_id', v_project);
end $$;
create or replace function private.create_transfer(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$ select private.do_transfer(p, true) $$;

-- ───────────── Stock counts, write-offs, price changes ─────────────
create or replace function private.start_stock_count(p_location uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_loc public.locations; v_id uuid;
begin
  select * into v_loc from public.locations where id = p_location;
  perform private.require_perm('stock.count', v_loc.division_id);
  insert into public.stock_counts (division_id, location_id) values (v_loc.division_id, v_loc.id) returning id into v_id;
  insert into public.stock_count_lines (count_id, product_id, grade, batch_no, expected_qty, unit_cost)
  select v_id, m.product_id, m.grade, m.batch_no, sum(m.qty), max(p.cost_price)
    from public.stock_movements m join public.products p on p.id = m.product_id
   where m.location_id = p_location group by m.product_id, m.grade, m.batch_no having sum(m.qty) <> 0;
  return v_id;
end $$;

create or replace function private.apply_stock_count(p_count uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_c public.stock_counts; v_l record;
begin
  select * into v_c from public.stock_counts where id = p_count;
  for v_l in select * from public.stock_count_lines where count_id = p_count and variance <> 0 loop
    perform private.post_movement(v_c.division_id, v_c.location_id, v_l.product_id, v_l.variance, 'adjustment', null,
      v_l.grade, v_l.batch_no, 'stock_count', p_count, v_c.number, now(), true);
  end loop;
  update public.stock_counts set status = 'approved' where id = p_count;
end $$;

create or replace function private.submit_stock_count(p_count uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_c public.stock_counts; v_value numeric; v_lines int; v_set public.company_settings;
begin
  select * into v_c from public.stock_counts where id = p_count for update;
  perform private.require_perm('stock.count', v_c.division_id);
  if v_c.status <> 'open' then perform private.fail('count.not_open'); end if;
  update public.stock_count_lines set counted_qty = expected_qty where count_id = p_count and counted_qty is null;
  select count(*), coalesce(sum(abs(variance) * unit_cost), 0) into v_lines, v_value from public.stock_count_lines where count_id = p_count and variance <> 0;
  select * into v_set from public.company_settings where id = 1;
  update public.stock_counts set submitted_at = now() where id = p_count;
  if v_lines = 0 or private.is_owner() or not v_set.require_writeoff_approval then
    perform private.apply_stock_count(p_count);
    return jsonb_build_object('status', 'approved', 'lines', v_lines, 'value', v_value);
  end if;
  update public.stock_counts set status = 'pending_approval' where id = p_count;
  perform private.request_approval('stock_adjustment', v_c.division_id, v_c.number || ' · ' || v_lines || ' item(s) differ',
    round(v_value, 2), jsonb_build_object('lines', v_lines), 'stock_count', p_count);
  return jsonb_build_object('status', 'pending_approval', 'lines', v_lines, 'value', v_value);
end $$;

create or replace function private.request_writeoff(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_loc public.locations; v_prod public.products; v_qty numeric := (p->>'qty')::numeric; v_set public.company_settings; v_id uuid;
begin
  select * into v_loc from public.locations where id = (p->>'location_id')::uuid;
  select * into v_prod from public.products where id = (p->>'product_id')::uuid and division_id = v_loc.division_id;
  perform private.require_perm('stock.adjust', v_loc.division_id);
  if v_prod.id is null then perform private.fail('writeoff.bad_product'); end if;
  if v_qty is null or v_qty <= 0 then perform private.fail('writeoff.bad_qty'); end if;
  if coalesce(trim(p->>'reason'), '') = '' then perform private.fail('writeoff.reason_required'); end if;
  select * into v_set from public.company_settings where id = 1;
  if private.is_owner() or not v_set.require_writeoff_approval then
    perform private.post_movement(v_loc.division_id, v_loc.id, v_prod.id, -v_qty, 'writeoff', null, nullif(p->>'grade', ''),
      nullif(p->>'batch_no', ''), 'writeoff', null, p->>'reason');
    return jsonb_build_object('status', 'approved');
  end if;
  v_id := private.request_approval('writeoff', v_loc.division_id,
    'Write off ' || trim(to_char(v_qty, 'FM999G999G990D###')) || ' ' || v_prod.base_unit || ' ' || v_prod.name || ' · ' || v_loc.name,
    round(v_qty * v_prod.cost_price, 2),
    jsonb_build_object('location_id', v_loc.id, 'product_id', v_prod.id, 'qty', v_qty, 'grade', p->>'grade', 'batch_no', p->>'batch_no',
                       'reason', p->>'reason', 'product', v_prod.name, 'location', v_loc.name), 'product', v_prod.id);
  return jsonb_build_object('status', 'pending_approval', 'approval_id', v_id);
end $$;

create or replace function private.apply_prices(p_product uuid, p_prices jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; v text;
begin
  for k, v in select * from jsonb_each_text(p_prices) loop
    insert into public.product_prices (product_id, price_level, price) values (p_product, k, v::numeric)
    on conflict (product_id, price_level) do update set price = excluded.price, updated_at = now();
  end loop;
end $$;

create or replace function private.request_price_change(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_prod public.products; v_set public.company_settings; v_old jsonb; v_id uuid;
begin
  select * into v_prod from public.products where id = (p->>'product_id')::uuid;
  perform private.require_perm('prices.change', v_prod.division_id);
  if jsonb_typeof(p->'prices') <> 'object' then perform private.fail('price.bad_input'); end if;
  select * into v_set from public.company_settings where id = 1;
  select coalesce(jsonb_object_agg(price_level, price), '{}') into v_old from public.product_prices where product_id = v_prod.id;
  -- a product without prices yet gets them at once (that's setting up, not changing)
  if private.is_owner() or not v_set.require_price_change_approval or v_old = '{}'::jsonb then
    perform private.apply_prices(v_prod.id, p->'prices');
    return jsonb_build_object('status', 'approved');
  end if;
  v_id := private.request_approval('price_change', v_prod.division_id, 'New prices · ' || v_prod.name, null,
    jsonb_build_object('old', v_old, 'new', p->'prices', 'product', v_prod.name, 'reason', p->>'reason'), 'product', v_prod.id);
  return jsonb_build_object('status', 'pending_approval', 'approval_id', v_id);
end $$;

-- ───────────── Commodity Trading: landed cost, shipments, milling ─────────────
create view public.shipment_landed_costs with (security_invoker = true) as
select s.id as shipment_id, s.division_id, s.number, s.status, s.currency, s.fx_rate,
       coalesce(l.qty, 0)::numeric(14,3) as total_qty,
       coalesce(l.goods, 0)::numeric(14,2) as goods_value,
       round(coalesce(l.goods, 0) * s.fx_rate, 2)::numeric(14,2) as goods_rwf,
       coalesce(c.extra, 0)::numeric(14,2) as extra_costs,
       round(coalesce(l.goods, 0) * s.fx_rate + coalesce(c.extra, 0), 2)::numeric(14,2) as landed_total,
       case when coalesce(l.qty, 0) > 0 then round((coalesce(l.goods, 0) * s.fx_rate + coalesce(c.extra, 0)) / l.qty, 2) end::numeric(14,2) as landed_per_unit,
       c.by_type
from public.shipments s
left join (select shipment_id, sum(qty) as qty, sum(qty * unit_price) as goods from public.shipment_lines group by shipment_id) l on l.shipment_id = s.id
left join (select shipment_id, sum(amount) as extra, jsonb_object_agg(cost_type, amt) as by_type
             from (select shipment_id, cost_type, sum(amount) as amt, sum(amount) as amount from public.shipment_costs group by shipment_id, cost_type) x
            group by shipment_id) c on c.shipment_id = s.id;

create or replace function private.receive_shipment(p_id uuid, p_at timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_s public.shipments; v_goods numeric; v_extra numeric; v_line record; v_cost numeric; v_total numeric := 0;
begin
  select * into v_s from public.shipments where id = p_id for update;
  perform private.require_perm('shipments.manage', v_s.division_id);
  if v_s.status in ('in_warehouse', 'cancelled') then perform private.fail('shipment.already_received'); end if;
  if v_s.warehouse_id is null then perform private.fail('shipment.no_warehouse'); end if;
  select coalesce(sum(qty * unit_price), 0) * v_s.fx_rate into v_goods from public.shipment_lines where shipment_id = p_id;
  if v_goods = 0 then perform private.fail('shipment.no_lines'); end if;
  select coalesce(sum(amount), 0) into v_extra from public.shipment_costs where shipment_id = p_id;
  -- landed cost per unit: each line carries its share of freight, duties, clearing… in proportion to its value
  for v_line in select * from public.shipment_lines where shipment_id = p_id loop
    v_cost := round((v_line.qty * v_line.unit_price * v_s.fx_rate) * (1 + v_extra / v_goods) / v_line.qty, 2);
    perform private.post_movement(v_s.division_id, v_s.warehouse_id, v_line.product_id, v_line.qty, 'receipt', v_cost,
      v_line.grade, coalesce(v_line.batch_no, v_s.number), 'shipment', p_id, v_s.number, p_at);
    v_total := v_total + v_line.qty * v_cost;
  end loop;
  update public.shipments set status = 'in_warehouse', arrived_date = coalesce(arrived_date, (p_at at time zone 'Africa/Kigali')::date) where id = p_id;
  if v_s.supplier_id is not null then
    insert into public.supplier_bills (division_id, supplier_id, shipment_id, amount, bill_date, due_date, notes)
    values (v_s.division_id, v_s.supplier_id, p_id, round(v_goods, 2), (p_at at time zone 'Africa/Kigali')::date, (p_at at time zone 'Africa/Kigali')::date + 30,
            'Goods value of ' || v_s.number);
  end if;
  return jsonb_build_object('landed_total', round(v_total, 2));
end $$;

create or replace function private.record_milling(p jsonb, p_check boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_loc public.locations; v_in public.products; v_qty numeric := (p->>'input_qty')::numeric; v_out jsonb; v_out_total numeric := 0;
  v_main numeric := 0; v_cost numeric; v_unit numeric; v_id uuid; v_number text; v_at timestamptz;
begin
  select * into v_loc from public.locations where id = (p->>'location_id')::uuid;
  if p_check then perform private.require_perm('milling.record', v_loc.division_id); end if;
  select * into v_in from public.products where id = (p->>'input_product_id')::uuid and division_id = v_loc.division_id;
  if v_in.id is null then perform private.fail('milling.bad_input'); end if;
  if v_qty is null or v_qty <= 0 then perform private.fail('milling.bad_qty'); end if;
  for v_out in select * from jsonb_array_elements(coalesce(p->'outputs', '[]')) loop
    v_out_total := v_out_total + coalesce((v_out->>'qty')::numeric, 0);
    if coalesce((v_out->>'is_main')::boolean, false) then v_main := v_main + coalesce((v_out->>'qty')::numeric, 0); end if;
  end loop;
  if v_out_total <= 0 then perform private.fail('milling.no_outputs'); end if;
  if v_out_total > v_qty then perform private.fail('milling.more_out_than_in'); end if;
  v_at := coalesce((p->>'run_date')::date::timestamptz + interval '12 hours', now());
  v_cost := round(v_qty * v_in.cost_price, 2);
  v_unit := round(v_cost / v_out_total, 2); -- input cost spread over every kg that comes out (losses raise the cost per kg)

  insert into public.milling_runs (division_id, location_id, run_date, input_product_id, input_qty, input_grade, input_batch, input_cost,
                                   output_qty, main_output_qty, loss_qty, yield_pct, notes)
  values (v_loc.division_id, v_loc.id, coalesce((p->>'run_date')::date, current_date), v_in.id, v_qty, nullif(p->>'input_grade', ''),
          nullif(p->>'input_batch', ''), v_cost, v_out_total, v_main, v_qty - v_out_total, round(v_main / v_qty * 100, 2), nullif(p->>'notes', ''))
  returning id, number into v_id, v_number;

  perform private.post_movement(v_loc.division_id, v_loc.id, v_in.id, -v_qty, 'milling_input', v_in.cost_price,
    nullif(p->>'input_grade', ''), nullif(p->>'input_batch', ''), 'milling', v_id, v_number, v_at);
  for v_out in select * from jsonb_array_elements(p->'outputs') loop
    continue when coalesce((v_out->>'qty')::numeric, 0) <= 0;
    if not exists (select 1 from public.products where id = (v_out->>'product_id')::uuid and division_id = v_loc.division_id) then perform private.fail('milling.bad_output'); end if;
    perform private.post_movement(v_loc.division_id, v_loc.id, (v_out->>'product_id')::uuid, (v_out->>'qty')::numeric, 'milling_output', v_unit,
      null, v_number, 'milling', v_id, v_number, v_at);
    insert into public.milling_outputs (run_id, product_id, qty, is_main, unit_cost, batch_no)
    values (v_id, (v_out->>'product_id')::uuid, (v_out->>'qty')::numeric, coalesce((v_out->>'is_main')::boolean, false), v_unit, v_number);
  end loop;
  return jsonb_build_object('id', v_id, 'number', v_number, 'yield_pct', round(v_main / v_qty * 100, 2), 'loss_qty', v_qty - v_out_total);
end $$;

-- ───────────── Construction: material requests, project costs, contracts, labour ─────────────
create or replace function private.create_material_request(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_prj public.projects; v_id uuid; v_number text; v_line jsonb;
begin
  select * into v_prj from public.projects where id = (p->>'project_id')::uuid;
  if v_prj.id is null then perform private.fail('project.not_found'); end if;
  perform private.require_perm('materials.request', v_prj.division_id);
  if not private.site_ok(v_prj.site_location_id) then perform private.fail('auth.not_allowed'); end if;
  if jsonb_array_length(coalesce(p->'lines', '[]')) = 0 then perform private.fail('mr.no_lines'); end if;
  insert into public.material_requests (division_id, project_id, source, needed_by, notes)
  values (v_prj.division_id, v_prj.id, coalesce(nullif(p->>'source', ''), 'hardware'), nullif(p->>'needed_by', '')::date, nullif(p->>'notes', ''))
  returning id, number into v_id, v_number;
  for v_line in select * from jsonb_array_elements(p->'lines') loop
    insert into public.material_request_lines (request_id, product_id, description, qty, unit, est_unit_cost)
    values (v_id, nullif(v_line->>'product_id', '')::uuid, nullif(v_line->>'description', ''), (v_line->>'qty')::numeric,
            coalesce(nullif(v_line->>'unit', ''), 'pc'),
            coalesce((v_line->>'est_unit_cost')::numeric, (select cost_price from public.products where id = nullif(v_line->>'product_id', '')::uuid), 0));
  end loop;
  perform private.notify_perm('materials.approve', v_prj.division_id, 'material_request', 'Material request ' || v_number,
    v_prj.name, '/construction/materials?id=' || v_id);
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;

create or replace function private.decide_material_request(p_id uuid, p_approve boolean, p_comment text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_r public.material_requests;
begin
  select * into v_r from public.material_requests where id = p_id for update;
  if v_r.id is null then perform private.fail('mr.not_found'); end if;
  perform private.require_perm('materials.approve', v_r.division_id);
  if v_r.status <> 'pending' then perform private.fail('mr.not_pending'); end if;
  update public.material_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_comment = nullif(p_comment, '') where id = p_id;
  perform private.notify_user(v_r.created_by, 'material_request',
    v_r.number || case when p_approve then ' approved' else ' rejected' end, coalesce(p_comment, ''), '/construction/materials?id=' || p_id, v_r.division_id);
end $$;

-- Issue an approved request from Hardware stock: reduces Hardware stock and adds the cost to the project
create or replace function private.issue_material_request(p_id uuid, p_from_location uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_r public.material_requests; v_prj public.projects; v_from public.locations; v_lines jsonb; v_res jsonb;
begin
  select * into v_r from public.material_requests where id = p_id for update;
  select * into v_prj from public.projects where id = v_r.project_id;
  select * into v_from from public.locations where id = p_from_location;
  perform private.require_perm('stock.transfer', v_from.division_id);
  if v_r.status <> 'approved' then perform private.fail('mr.not_approved'); end if;
  if v_prj.site_location_id is null then perform private.fail('project.no_site'); end if;
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty)) into v_lines
    from public.material_request_lines where request_id = p_id and product_id is not null;
  if v_lines is null then perform private.fail('mr.no_stock_lines'); end if;
  v_res := private.do_transfer(jsonb_build_object('from_location_id', v_from.id, 'to_location_id', v_prj.site_location_id,
    'project_id', v_prj.id, 'material_request_id', p_id, 'lines', v_lines, 'notes', v_r.number), false);
  update public.material_requests set status = 'issued', transfer_id = (v_res->>'id')::uuid where id = p_id;
  perform private.notify_user(v_r.created_by, 'material_request', v_r.number || ' issued', v_from.name, '/construction/materials?id=' || p_id, v_r.division_id);
  return v_res;
end $$;

-- Bought from an outside supplier: recorded as a project expense
create or replace function private.mark_material_purchased(p_id uuid, p_amount numeric, p_method text, p_paid_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_r public.material_requests;
begin
  select * into v_r from public.material_requests where id = p_id for update;
  perform private.require_perm('materials.approve', v_r.division_id);
  if v_r.status <> 'approved' then perform private.fail('mr.not_approved'); end if;
  insert into public.expenses (division_id, project_id, category, description, amount, method, paid_to)
  values (v_r.division_id, v_r.project_id, 'Materials', 'Materials for ' || v_r.number, p_amount, coalesce(p_method, 'cash'), p_paid_to);
  update public.material_requests set status = 'purchased' where id = p_id;
end $$;

create view public.project_costs with (security_invoker = true) as
select p.id as project_id, p.division_id, p.number, p.name, p.status, p.budget, p.progress_pct, p.start_date, p.end_date, p.site_location_id,
       coalesce(m.materials, 0)::numeric(14,2) as materials,
       coalesce(l.labour, 0)::numeric(14,2) as labour,
       coalesce(e.expenses, 0)::numeric(14,2) as expenses,
       (coalesce(m.materials, 0) + coalesce(l.labour, 0) + coalesce(e.expenses, 0))::numeric(14,2) as actual_cost,
       (p.budget - coalesce(m.materials, 0) - coalesce(l.labour, 0) - coalesce(e.expenses, 0))::numeric(14,2) as remaining,
       case when p.budget > 0 then round((coalesce(m.materials, 0) + coalesce(l.labour, 0) + coalesce(e.expenses, 0)) / p.budget * 100, 1) end as spent_pct,
       case
         when p.status in ('completed', 'cancelled') then 'closed'
         when p.budget > 0 and coalesce(m.materials, 0) + coalesce(l.labour, 0) + coalesce(e.expenses, 0) > p.budget then 'over_budget'
         when (p.end_date is not null and p.end_date < current_date and p.progress_pct < 100)
           or (p.start_date is not null and p.end_date is not null and p.end_date > p.start_date
               and p.progress_pct + 15 < least(100, (current_date - p.start_date)::numeric / (p.end_date - p.start_date) * 100))
           or (p.budget > 0 and (coalesce(m.materials, 0) + coalesce(l.labour, 0) + coalesce(e.expenses, 0)) / p.budget * 100 > p.progress_pct + 15)
           then 'at_risk'
         else 'on_track'
       end as health
from public.projects p
left join (select project_id, sum(value) as materials from public.stock_transfers where project_id is not null group by project_id) m on m.project_id = p.id
left join (select project_id, sum(amount) as labour from public.attendance group by project_id) l on l.project_id = p.id
left join (select project_id, sum(amount) as expenses from public.expenses where project_id is not null group by project_id) e on e.project_id = p.id;

create or replace function private.create_contract(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_prop public.properties; v_kind text := p->>'kind'; v_id uuid; v_number text; v_start date := (p->>'start_date')::date;
  v_end date := nullif(p->>'end_date', '')::date; v_total numeric := coalesce((p->>'total_amount')::numeric, 0);
  v_deposit numeric := coalesce((p->>'deposit')::numeric, 0); v_n int := coalesce((p->>'installments')::int, 0);
  v_rent numeric := coalesce((p->>'monthly_rent')::numeric, 0); v_each numeric; v_i int; v_months int;
begin
  select * into v_prop from public.properties where id = (p->>'property_id')::uuid for update;
  if v_prop.id is null then perform private.fail('property.not_found'); end if;
  perform private.require_perm('contracts.manage', v_prop.division_id);
  if v_prop.status not in ('available', 'reserved') then perform private.fail('property.not_available'); end if;
  if v_kind not in ('sale', 'rental') or v_start is null then perform private.fail('contract.bad_input'); end if;
  insert into public.contracts (division_id, property_id, customer_id, kind, start_date, end_date, total_amount, deposit, installments, monthly_rent, notes)
  values (v_prop.division_id, v_prop.id, (p->>'customer_id')::uuid, v_kind, v_start, v_end, v_total, v_deposit, v_n, v_rent, nullif(p->>'notes', ''))
  returning id, number into v_id, v_number;
  if v_kind = 'sale' then
    if v_total <= 0 or v_deposit > v_total then perform private.fail('contract.bad_amounts'); end if;
    if v_deposit > 0 then
      insert into public.contract_schedule (contract_id, division_id, customer_id, due_date, label, kind, amount)
      values (v_id, v_prop.division_id, (p->>'customer_id')::uuid, v_start, 'Deposit', 'deposit', v_deposit);
    end if;
    v_n := greatest(v_n, 1);
    v_each := floor((v_total - v_deposit) / v_n);
    for v_i in 1..v_n loop
      insert into public.contract_schedule (contract_id, division_id, customer_id, due_date, label, kind, amount)
      values (v_id, v_prop.division_id, (p->>'customer_id')::uuid, (v_start + make_interval(months => v_i))::date,
              'Instalment ' || v_i || ' of ' || v_n, 'installment',
              case when v_i = v_n then v_total - v_deposit - v_each * (v_n - 1) else v_each end);
    end loop;
    update public.properties set status = 'sold' where id = v_prop.id;
  else
    if v_rent <= 0 then perform private.fail('contract.bad_amounts'); end if;
    v_months := coalesce((extract(year from age(v_end, v_start)) * 12 + extract(month from age(v_end, v_start)))::int, 12);
    v_months := greatest(v_months, 1);
    if v_deposit > 0 then
      insert into public.contract_schedule (contract_id, division_id, customer_id, due_date, label, kind, amount)
      values (v_id, v_prop.division_id, (p->>'customer_id')::uuid, v_start, 'Deposit', 'deposit', v_deposit);
    end if;
    for v_i in 0..v_months - 1 loop
      insert into public.contract_schedule (contract_id, division_id, customer_id, due_date, label, kind, amount)
      values (v_id, v_prop.division_id, (p->>'customer_id')::uuid, (v_start + make_interval(months => v_i))::date,
              'Rent ' || to_char(v_start + make_interval(months => v_i), 'Mon YYYY'), 'rent', v_rent);
    end loop;
    update public.properties set status = 'rented' where id = v_prop.id;
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;

-- Pay workers for their unpaid days on a project (one payment per worker)
create or replace function private.pay_workers(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_prj public.projects; v_w record; v_total numeric := 0; v_count int := 0;
begin
  select * into v_prj from public.projects where id = (p->>'project_id')::uuid;
  perform private.require_perm('payments.record', v_prj.division_id);
  for v_w in
    select a.worker_id, sum(a.amount) as amt, array_agg(a.id) as ids from public.attendance a
     where a.project_id = v_prj.id and not a.paid and a.amount > 0
       and (p->'worker_ids' is null or a.worker_id::text in (select jsonb_array_elements_text(p->'worker_ids')))
       and a.work_date <= coalesce((p->>'up_to')::date, current_date)
     group by a.worker_id
  loop
    perform private.add_payment('out', v_prj.division_id, v_prj.site_location_id, coalesce(p->>'method', 'cash'), v_w.amt, null, null,
      v_w.worker_id, p->>'reference', 'Labour · ' || v_prj.name, now());
    update public.attendance set paid = true where id = any(v_w.ids);
    v_total := v_total + v_w.amt; v_count := v_count + 1;
  end loop;
  return jsonb_build_object('workers', v_count, 'total', v_total);
end $$;

-- ───────────── The owner decides ─────────────
create or replace function private.decide_approval(p_id uuid, p_approve boolean, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_a public.approval_requests; d jsonb;
begin
  perform private.require_perm('approvals.decide');
  select * into v_a from public.approval_requests where id = p_id for update;
  if v_a.id is null then perform private.fail('approval.not_found'); end if;
  if v_a.status <> 'pending' then perform private.fail('approval.already_decided'); end if;
  if not p_approve and coalesce(trim(p_comment), '') = '' then perform private.fail('approval.reason_required'); end if;
  d := v_a.details;
  if p_approve then
    case v_a.type
      when 'purchase' then update public.purchase_orders set status = 'approved' where id = v_a.ref_id and status = 'pending_approval';
      when 'discount', 'credit_sale' then
        perform private.complete_sale(v_a.ref_id, (select pending_payments from public.sales where id = v_a.ref_id), now());
      when 'price_change' then perform private.apply_prices(v_a.ref_id, d->'new');
      when 'stock_adjustment' then perform private.apply_stock_count(v_a.ref_id);
      when 'writeoff' then
        perform private.post_movement((select division_id from public.locations where id = (d->>'location_id')::uuid), (d->>'location_id')::uuid,
          (d->>'product_id')::uuid, -(d->>'qty')::numeric, 'writeoff', null, nullif(d->>'grade', ''), nullif(d->>'batch_no', ''),
          'approval', v_a.id, d->>'reason');
    end case;
  else
    case v_a.type
      when 'purchase' then update public.purchase_orders set status = 'rejected' where id = v_a.ref_id;
      when 'discount', 'credit_sale' then update public.sales set status = 'rejected' where id = v_a.ref_id and status = 'pending_approval';
      when 'stock_adjustment' then update public.stock_counts set status = 'rejected' where id = v_a.ref_id;
      else null;
    end case;
  end if;
  update public.approval_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), comment = nullif(trim(p_comment), '') where id = p_id;
  perform private.log(case when p_approve then 'approve' else 'reject' end, 'approval_requests', p_id::text, v_a.division_id,
    (case when p_approve then 'Approved: ' else 'Rejected: ' end) || v_a.title);
  perform private.notify_user(v_a.requested_by, 'approval_decided',
    (case when p_approve then 'Approved: ' else 'Rejected: ' end) || v_a.title, coalesce(p_comment, ''), '/approvals?id=' || p_id, v_a.division_id);
  return jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end $$;

create or replace function private.cancel_approval(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_a public.approval_requests;
begin
  select * into v_a from public.approval_requests where id = p_id for update;
  if v_a.requested_by is distinct from auth.uid() and not private.has_perm('approvals.decide') then perform private.fail('auth.not_allowed'); end if;
  if v_a.status <> 'pending' then perform private.fail('approval.already_decided'); end if;
  update public.approval_requests set status = 'cancelled', decided_at = now(), decided_by = auth.uid() where id = p_id;
  if v_a.type in ('discount', 'credit_sale') then update public.sales set status = 'cancelled' where id = v_a.ref_id and status = 'pending_approval'; end if;
  if v_a.type = 'purchase' then update public.purchase_orders set status = 'cancelled' where id = v_a.ref_id; end if;
  if v_a.type = 'stock_adjustment' then update public.stock_counts set status = 'cancelled' where id = v_a.ref_id; end if;
end $$;

-- ───────────── Cash ─────────────
create or replace function private.expected_cash(p_location uuid, p_day date) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text; v_div uuid;
begin
  select division_id into v_div from public.locations where id = p_location;
  if not private.has_division_access(v_div) then perform private.fail('auth.division_not_allowed'); end if;
  select timezone into v_tz from public.company_settings where id = 1;
  return coalesce((select sum(case when direction = 'in' then amount else -amount end) from public.payments
                    where location_id = p_location and method = 'cash' and (paid_at at time zone v_tz)::date = p_day), 0)
       - coalesce((select sum(amount) from public.expenses where location_id = p_location and method = 'cash' and expense_date = p_day), 0);
end $$;

create or replace function private.record_cash_count(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_loc public.locations; v_day date := coalesce((p->>'count_date')::date, current_date); v_exp numeric; v_id uuid; v_diff numeric; v_tol numeric;
begin
  select * into v_loc from public.locations where id = (p->>'location_id')::uuid;
  perform private.require_perm('cash.count', v_loc.division_id);
  v_exp := private.expected_cash(v_loc.id, v_day);
  insert into public.cash_counts (division_id, location_id, count_date, expected, counted, note)
  values (v_loc.division_id, v_loc.id, v_day, v_exp, (p->>'counted')::numeric, nullif(p->>'note', ''))
  on conflict (location_id, count_date) do update set expected = excluded.expected, counted = excluded.counted, note = excluded.note
  returning id, difference into v_id, v_diff;
  select low_cash_difference_tolerance into v_tol from public.company_settings where id = 1;
  if abs(v_diff) > v_tol then
    perform private.notify_perm('approvals.decide', v_loc.division_id, 'cash_difference', 'Cash difference at ' || v_loc.name,
      'RWF ' || to_char(v_diff, 'FM999G999G999G990'), '/finance/cash');
  end if;
  return jsonb_build_object('id', v_id, 'expected', v_exp, 'difference', v_diff);
end $$;

-- ───────────── Users (owner) ─────────────
create or replace function private.set_user_scope(p_user uuid, p_divisions jsonb, p_sites jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_divisions is not null then
    delete from public.user_divisions where user_id = p_user;
    insert into public.user_divisions (user_id, division_id) select p_user, x::uuid from jsonb_array_elements_text(p_divisions) x;
  end if;
  if p_sites is not null then
    delete from public.user_sites where user_id = p_user;
    insert into public.user_sites (user_id, location_id) select p_user, x::uuid from jsonb_array_elements_text(p_sites) x;
  end if;
end $$;

-- The owner creates the account with a first password (shared by phone); no email server needed
create or replace function private.admin_create_user(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(trim(p->>'email')); v_role text := coalesce(p->>'role', 'cashier');
begin
  perform private.require_perm('users.manage');
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform private.fail('user.bad_email'); end if;
  if length(coalesce(p->>'password', '')) < 8 then perform private.fail('user.weak_password'); end if;
  if not exists (select 1 from public.roles where key = v_role) then perform private.fail('user.bad_role'); end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then perform private.fail('user.email_taken'); end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p->>'password', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
          jsonb_build_object('full_name', coalesce(p->>'full_name', ''), 'role', v_role), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  update public.profiles set role = v_role, full_name = coalesce(nullif(p->>'full_name', ''), full_name), phone = nullif(p->>'phone', ''),
         created_by = auth.uid() where user_id = v_id;
  perform private.set_user_scope(v_id, coalesce(p->'division_ids', '[]'), coalesce(p->'site_ids', '[]'));
  perform private.log('create_user', 'profiles', v_id::text, null, 'Created user ' || v_email || ' (' || v_role || ')');
  return v_id;
end $$;

create or replace function private.admin_update_user(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (p->>'user_id')::uuid; v_cur public.profiles;
begin
  perform private.require_perm('users.manage');
  select * into v_cur from public.profiles where user_id = v_user;
  if v_cur.user_id is null then perform private.fail('user.not_found'); end if;
  if v_user = auth.uid() and (coalesce((p->>'is_active')::boolean, true) = false or coalesce(p->>'role', v_cur.role) <> v_cur.role) then
    perform private.fail('user.not_self');
  end if;
  update public.profiles set role = coalesce(p->>'role', role), full_name = coalesce(p->>'full_name', full_name),
         phone = case when p ? 'phone' then nullif(p->>'phone', '') else phone end,
         is_active = coalesce((p->>'is_active')::boolean, is_active) where user_id = v_user;
  perform private.set_user_scope(v_user, p->'division_ids', p->'site_ids');
  if length(coalesce(p->>'password', '')) > 0 then
    if length(p->>'password') < 8 then perform private.fail('user.weak_password'); end if;
    update auth.users set encrypted_password = extensions.crypt(p->>'password', extensions.gen_salt('bf')), updated_at = now() where id = v_user;
  end if;
end $$;

create or replace function private.mark_notifications_read(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
$$;

-- ───────────── Public API wrappers (SECURITY INVOKER, same signature) ─────────────
create function public.create_sale(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_sale(p) $$;
create function public.set_sale_ebm(p_sale uuid, p_ebm text) returns void language sql security invoker set search_path = '' as $$ select private.set_sale_ebm(p_sale, p_ebm) $$;
create function public.record_payment(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.record_payment(p) $$;
create function public.save_purchase_order(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.save_purchase_order(p) $$;
create function public.receive_goods(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.receive_goods(p) $$;
create function public.create_transfer(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_transfer(p) $$;
create function public.start_stock_count(p_location uuid) returns uuid language sql security invoker set search_path = '' as $$ select private.start_stock_count(p_location) $$;
create function public.submit_stock_count(p_count uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.submit_stock_count(p_count) $$;
create function public.request_writeoff(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.request_writeoff(p) $$;
create function public.request_price_change(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.request_price_change(p) $$;
create function public.receive_shipment(p_id uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.receive_shipment(p_id, now()) $$;
create function public.record_milling(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.record_milling(p, true) $$;
create function public.create_material_request(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_material_request(p) $$;
create function public.decide_material_request(p_id uuid, p_approve boolean, p_comment text) returns void language sql security invoker set search_path = '' as $$ select private.decide_material_request(p_id, p_approve, p_comment) $$;
create function public.issue_material_request(p_id uuid, p_from_location uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.issue_material_request(p_id, p_from_location) $$;
create function public.mark_material_purchased(p_id uuid, p_amount numeric, p_method text, p_paid_to text) returns void language sql security invoker set search_path = '' as $$ select private.mark_material_purchased(p_id, p_amount, p_method, p_paid_to) $$;
create function public.create_contract(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_contract(p) $$;
create function public.pay_workers(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.pay_workers(p) $$;
create function public.decide_approval(p_id uuid, p_approve boolean, p_comment text) returns jsonb language sql security invoker set search_path = '' as $$ select private.decide_approval(p_id, p_approve, p_comment) $$;
create function public.cancel_approval(p_id uuid) returns void language sql security invoker set search_path = '' as $$ select private.cancel_approval(p_id) $$;
create function public.expected_cash(p_location uuid, p_day date) returns numeric language sql stable security invoker set search_path = '' as $$ select private.expected_cash(p_location, p_day) $$;
create function public.record_cash_count(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select private.record_cash_count(p) $$;
create function public.admin_create_user(p jsonb) returns uuid language sql security invoker set search_path = '' as $$ select private.admin_create_user(p) $$;
create function public.admin_update_user(p jsonb) returns void language sql security invoker set search_path = '' as $$ select private.admin_update_user(p) $$;
create function public.mark_notifications_read(p_ids uuid[]) returns void language sql security invoker set search_path = '' as $$ select private.mark_notifications_read(p_ids) $$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
