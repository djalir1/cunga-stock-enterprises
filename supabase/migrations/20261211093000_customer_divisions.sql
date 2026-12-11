-- Customers belong to the divisions they buy from. One person = one customer record, linked to every division
-- they deal with (no duplicates); division staff see only their divisions' customers; owner and accountant see all.
create table public.customer_divisions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  division_id uuid not null references public.divisions(id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles(user_id) on delete set null,
  unique (customer_id, division_id)
);
create index customer_divisions_division_idx on public.customer_divisions (division_id, customer_id);
alter table public.customer_divisions enable row level security;
create policy customer_divisions_read on public.customer_divisions for select to authenticated
  using (division_id = any ((select private.my_division_ids())::uuid[]));
grant select on public.customer_divisions to authenticated;
select private.track('customer_divisions');

-- Existing customers: linked to every division they already bought from, signed a contract with or paid
insert into public.customer_divisions (customer_id, division_id, created_by)
select distinct customer_id, division_id, null::uuid from (
  select customer_id, division_id from public.sales where customer_id is not null
  union select customer_id, division_id from public.contracts where customer_id is not null
  union select customer_id, division_id from public.payments where customer_id is not null) x
on conflict do nothing;

-- Visibility follows the links (a customer you just added without a link stays visible to you)
drop policy customers_read on public.customers;
create policy customers_read on public.customers for select to authenticated using (
  (select private.sees_all())
  or created_by = (select auth.uid())
  or exists (select 1 from public.customer_divisions cd where cd.customer_id = customers.id
              and cd.division_id = any ((select private.my_division_ids())::uuid[])));
drop policy customers_update on public.customers;
create policy customers_update on public.customers for update to authenticated using (
  (select private.has_perm('customers.manage')) and (
    (select private.sees_all())
    or created_by = (select auth.uid())
    or exists (select 1 from public.customer_divisions cd where cd.customer_id = customers.id
                and cd.division_id = any ((select private.my_division_ids())::uuid[]))));

-- Selling, signing a contract or receiving money links the customer to that division automatically
create or replace function private.link_customer_division() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_id is not null and new.division_id is not null then
    insert into public.customer_divisions (customer_id, division_id) values (new.customer_id, new.division_id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger trg_link_customer after insert or update of customer_id on public.sales for each row execute function private.link_customer_division();
create trigger trg_link_customer after insert or update of customer_id on public.contracts for each row execute function private.link_customer_division();
create trigger trg_link_customer after insert or update of customer_id on public.payments for each row execute function private.link_customer_division();

-- Add a customer to divisions. Same phone number already on file = the same person: link the existing record instead of a duplicate.
create or replace function private.save_customer(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_divs uuid[]; v_phone text := nullif(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), '');
  v_existing boolean := false; d uuid;
begin
  if not private.has_perm('customers.manage') then perform private.fail('auth.not_allowed'); end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then perform private.fail('customer.name_required'); end if;
  select coalesce(array_agg(x::uuid), '{}') into v_divs from jsonb_array_elements_text(coalesce(p->'division_ids', '[]')) x;
  -- People who see one or two divisions always add to their own; the owner picks
  if not private.sees_all() then
    v_divs := (select coalesce(array_agg(x), '{}') from unnest(v_divs) x where x = any (private.my_division_ids()));
    if cardinality(v_divs) = 0 then v_divs := private.my_division_ids(); end if;
  end if;
  if v_id is null and v_phone is not null and length(v_phone) >= 9 then
    select id into v_id from public.customers
     where right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) = right(v_phone, 9) and is_active
     order by created_at limit 1;
    v_existing := v_id is not null;
  end if;
  if v_id is null then
    insert into public.customers (name, kind, phone, email, tin, address, price_level, credit_limit, payment_terms_days, notes)
    values (trim(p->>'name'), coalesce(p->>'kind', 'individual'), nullif(trim(p->>'phone'), ''), nullif(trim(p->>'email'), ''), nullif(trim(p->>'tin'), ''),
            nullif(trim(p->>'address'), ''), coalesce(p->>'price_level', 'retail'), coalesce((p->>'credit_limit')::numeric, 0),
            coalesce((p->>'payment_terms_days')::int, 0), nullif(trim(p->>'notes'), ''))
    returning id into v_id;
  elsif not v_existing then
    if not exists (select 1 from public.customers c where c.id = v_id and (private.sees_all() or c.created_by = auth.uid()
        or exists (select 1 from public.customer_divisions cd where cd.customer_id = c.id and cd.division_id = any (private.my_division_ids())))) then
      perform private.fail('auth.not_allowed');
    end if;
    update public.customers set name = trim(p->>'name'), kind = coalesce(p->>'kind', kind), phone = nullif(trim(p->>'phone'), ''),
      email = nullif(trim(p->>'email'), ''), tin = nullif(trim(p->>'tin'), ''), address = nullif(trim(p->>'address'), ''),
      price_level = coalesce(p->>'price_level', price_level), credit_limit = coalesce((p->>'credit_limit')::numeric, credit_limit),
      payment_terms_days = coalesce((p->>'payment_terms_days')::int, payment_terms_days), notes = nullif(trim(p->>'notes'), '')
     where id = v_id;
    -- The owner sets the full list of divisions when editing
    if private.sees_all() and p ? 'division_ids' and cardinality(v_divs) > 0 then
      delete from public.customer_divisions where customer_id = v_id and division_id <> all (v_divs)
        and not exists (select 1 from public.sales s where s.customer_id = v_id and s.division_id = customer_divisions.division_id)
        and not exists (select 1 from public.contracts c where c.customer_id = v_id and c.division_id = customer_divisions.division_id);
    end if;
  end if;
  foreach d in array v_divs loop
    insert into public.customer_divisions (customer_id, division_id) values (v_id, d) on conflict do nothing;
  end loop;
  return jsonb_build_object('id', v_id, 'existing', v_existing);
end $$;
revoke execute on function private.link_customer_division() from public, anon, authenticated;
revoke execute on function private.save_customer(jsonb) from public, anon;

create or replace function public.save_customer(p jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select private.save_customer(p) $$;
grant execute on function public.save_customer(jsonb) to authenticated;
grant execute on function private.save_customer(jsonb) to authenticated;
