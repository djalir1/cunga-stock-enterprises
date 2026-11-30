-- "Who" columns point at profiles so lists can show names (PostgREST embedding). A removed person leaves null.
alter table public.approval_requests
  add constraint approval_requests_requested_by_fkey foreign key (requested_by) references public.profiles(user_id) on delete set null,
  add constraint approval_requests_decided_by_fkey foreign key (decided_by) references public.profiles(user_id) on delete set null;
alter table public.activity_log add constraint activity_log_user_id_fkey foreign key (user_id) references public.profiles(user_id) on delete set null;
alter table public.sales add constraint sales_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.payments add constraint payments_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.expenses add constraint expenses_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.material_requests add constraint material_requests_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.project_updates add constraint project_updates_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.cash_counts add constraint cash_counts_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.stock_movements add constraint stock_movements_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
alter table public.deliveries add constraint deliveries_created_by_fkey foreign key (created_by) references public.profiles(user_id) on delete set null;
create index on public.approval_requests (requested_by);
create index on public.activity_log (division_id, created_at desc);
