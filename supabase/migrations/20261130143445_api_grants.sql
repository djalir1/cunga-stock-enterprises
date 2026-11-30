-- This project does not grant table access to the API roles by default. Signed-in users get table privileges
-- (RLS decides which rows and which writes); the anonymous role gets nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public revoke all on tables from anon;
-- Reference lists and the activity log are read-only for everyone (written by triggers / migrations only)
revoke insert, update, delete on public.roles, public.permissions, public.activity_log, public.stock_movements from authenticated;
