-- The phone app's Alerts feed listens for new audit events live.
-- Realtime only delivers rows the listener may read (admins: their own
-- workspace; platform: only with live support access), same as select.
alter publication supabase_realtime add table public.audit_events;
