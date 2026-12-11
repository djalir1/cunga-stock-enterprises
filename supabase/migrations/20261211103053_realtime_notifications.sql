-- Live alerts: the app listens for new notifications and approval requests; Realtime only sends tables in this publication.
-- RLS still applies, so each person only receives their own notifications and the approvals they may see.
alter publication supabase_realtime add table public.notifications, public.approval_requests;
