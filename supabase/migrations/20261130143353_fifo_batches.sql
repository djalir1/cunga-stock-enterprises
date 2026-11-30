-- Outgoing stock without a batch number (a sale of "rice grade 2") is taken from the batches at that location oldest
-- first (FIFO) and recorded per batch, so stock by batch never goes negative while the total stays right.
create or replace function private.post_movement(
  p_division uuid, p_location uuid, p_product uuid, p_qty numeric, p_type text, p_unit_cost numeric default null,
  p_grade text default null, p_batch text default null, p_ref_type text default null, p_ref_id uuid default null,
  p_note text default null, p_at timestamptz default now(), p_allow_negative boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_first uuid; v_cost numeric; v_on_hand numeric; v_product record; v_loc record; v_left numeric; v_take numeric; b record;
begin
  select * into v_product from public.products where id = p_product;
  if v_product.id is null then perform private.fail('product.not_found'); end if;
  select * into v_loc from public.locations where id = p_location;
  if v_loc.id is null then perform private.fail('location.not_found'); end if;
  if p_qty = 0 then perform private.fail('stock.zero_qty'); end if;

  -- serialise postings per product so two tills can't sell the same last bag
  perform pg_advisory_xact_lock(hashtext(p_product::text));

  if p_qty < 0 and not p_allow_negative then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements
     where product_id = p_product and location_id = p_location
       and grade is not distinct from p_grade and (p_batch is null or batch_no is not distinct from p_batch);
    if v_on_hand + p_qty < 0 then
      raise exception 'stock.insufficient' using errcode = 'P0001',
        detail = format('%s: %s on hand, %s needed', v_product.name, v_on_hand, -p_qty);
    end if;
  end if;

  v_cost := coalesce(p_unit_cost, v_product.cost_price);

  -- incoming stock with a cost updates the moving average cost
  if p_qty > 0 and p_unit_cost is not null and p_type in ('opening', 'receipt', 'milling_output') then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements where product_id = p_product;
    update public.products
       set cost_price = case when v_on_hand <= 0 then p_unit_cost
                             else round((v_on_hand * cost_price + p_qty * p_unit_cost) / (v_on_hand + p_qty), 2) end
     where id = p_product;
  end if;

  if p_qty < 0 and p_batch is null then
    -- FIFO over the batches that still have stock here (same grade); what is left comes from stock without a batch
    v_left := -p_qty;
    for b in
      select batch_no, sum(qty) as qty from public.stock_movements
       where product_id = p_product and location_id = p_location and grade is not distinct from p_grade and batch_no is not null
       group by batch_no having sum(qty) > 0 order by min(occurred_at), batch_no
    loop
      exit when v_left <= 0;
      v_take := least(v_left, b.qty);
      insert into public.stock_movements (division_id, location_id, product_id, qty, unit_cost, movement_type, grade, batch_no, ref_type, ref_id, note, occurred_at)
      values (p_division, p_location, p_product, -v_take, v_cost, p_type, p_grade, b.batch_no, p_ref_type, p_ref_id, p_note, p_at)
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      insert into public.stock_movements (division_id, location_id, product_id, qty, unit_cost, movement_type, grade, batch_no, ref_type, ref_id, note, occurred_at)
      values (p_division, p_location, p_product, -v_left, v_cost, p_type, p_grade, null, p_ref_type, p_ref_id, p_note, p_at)
      returning id into v_id;
      v_first := coalesce(v_first, v_id);
    end if;
  else
    insert into public.stock_movements (division_id, location_id, product_id, qty, unit_cost, movement_type, grade, batch_no,
                                        ref_type, ref_id, note, occurred_at)
    values (p_division, p_location, p_product, p_qty, v_cost, p_type, p_grade, p_batch, p_ref_type, p_ref_id, p_note, p_at)
    returning id into v_first;
  end if;

  -- low stock alert to the division's stock people (once, when it crosses the reorder level)
  if p_qty < 0 and v_product.reorder_level > 0 then
    select coalesce(sum(qty), 0) into v_on_hand from public.stock_movements where product_id = p_product;
    if v_on_hand <= v_product.reorder_level and v_on_hand - p_qty > v_product.reorder_level then
      perform private.notify_perm('stock.receive', v_product.division_id, 'low_stock',
        case when v_on_hand <= 0 then 'Out of stock: ' else 'Low stock: ' end || v_product.name,
        format('%s %s left (reorder at %s)', trim(to_char(v_on_hand, 'FM999G999G990D###')), v_product.base_unit, v_product.reorder_level),
        '/products?id=' || p_product);
    end if;
  end if;
  return v_first;
end $$;
revoke execute on function private.post_movement(uuid, uuid, uuid, numeric, text, numeric, text, text, text, uuid, text, timestamptz, boolean) from public, anon;
