-- ticket_signoffs.collected_by was "not null" yet "on delete set null", so deleting
-- a person who had collected a sign-off would fail. Keep the sign-off, lose the link.
-- Inserts still need collected_by = auth.uid() (RLS), so new rows always name someone.
alter table public.ticket_signoffs alter column collected_by drop not null;
