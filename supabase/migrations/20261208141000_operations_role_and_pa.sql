-- ─────────────────────────────────────────────────────────────
-- Roles: Admin (with PA tools), Operations, User (2026-12-08)
--
-- The client asked for two more roles: "admin with PA stuff" and
-- Operations. PA was folded into Admin (the user's choice), so there are
-- three: Admin, Operations, User.
--
-- Operations (between User and Admin; has_role(org, 'operations') is true
-- for Operations and Admins):
--   • runs Sales: reads and moves deals, reads contracts (with their
--     values: revenue and renewals live there), adds prospect clients;
--   • runs the Operations area (suppliers, deliveries, stock: next
--     migration);
--   • otherwise a User: doesn't assign tickets, doesn't see Administration.
--
-- PA tools, for Admins (a PA, or the CEO's right hand):
--   • notes        a notepad. Private to whoever writes them (the user's
--                  default), optionally about a person, a client or a ticket;
--                  pinned ones first; turned into tasks by the apps.
--   • calendar_events  a diary: meetings, visits, calls, deadlines, kept for
--                  yourself or for someone else (the CEO's diary, kept by the
--                  PA). The person it's for sees it too. Optional reminder
--                  some minutes before, pushed to their phone.
--   • tasks.remind_at  reminders for people: a task (an admin may give one
--                  to anyone, including the CEO) with a time; at that time
--                  it's pushed to their phone, and it sits in their Tasks.
--   A pg_cron job (snaglist-reminders, every minute) sends both.
-- ─────────────────────────────────────────────────────────────

-- The roles a membership or invitation may have.
alter table public.memberships drop constraint memberships_role_in_workspace;
alter table public.memberships add constraint memberships_role_in_workspace check (role in ('user', 'operations', 'admin'));
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.invitations'::regclass and con.contype = 'c' and pg_get_constraintdef(con.oid) ilike '%role%'
  loop
    execute format('alter table public.invitations drop constraint %I', c);
  end loop;
end $$;
alter table public.invitations add constraint invitations_role_in_workspace check (role in ('user', 'operations', 'admin'));

-- Sales: Operations runs the pipeline and sees revenue and renewals.
drop policy "Admins and granted support see deals" on public.deals;
drop policy "Admins add deals" on public.deals;
drop policy "Admins change deals" on public.deals;
create policy "Operations, admins and granted support see deals" on public.deals for select to authenticated
  using (private.has_role(org_id, 'operations') or private.has_support_access(org_id));
create policy "Operations and admins add deals" on public.deals for insert to authenticated
  with check (private.has_role(org_id, 'operations'));
create policy "Operations and admins change deals" on public.deals for update to authenticated
  using (private.has_role(org_id, 'operations')) with check (private.has_role(org_id, 'operations'));

drop policy "Admins and granted support see deal moves" on public.deal_moves;
create policy "Operations, admins and granted support see deal moves" on public.deal_moves for select to authenticated
  using (private.has_role(org_id, 'operations') or private.has_support_access(org_id));

-- Contracts: Operations reads them (values included); only admins write.
drop policy "Admins and granted support see contracts" on public.client_contracts;
create policy "Operations, admins and granted support see contracts" on public.client_contracts for select to authenticated
  using (private.has_role(org_id, 'operations') or private.has_support_access(org_id));

-- A new company in the pipeline: Operations may add it as a prospect.
create policy "Operations add prospects" on public.clients for insert to authenticated
  with check (private.has_role(org_id, 'operations') and status = 'prospect' and archived_at is null);

-- ─────────────────────────────────────────────────────────────
-- Notes (admins' notepad)
-- ─────────────────────────────────────────────────────────────
create table public.notes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  author      uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title       text check (title is null or char_length(title) <= 200),
  body        text not null default '' check (char_length(body) <= 20000),
  about_user  uuid references auth.users (id) on delete set null,
  client_id   uuid references public.clients (id) on delete set null,
  ticket_id   uuid references public.tickets (id) on delete set null,
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (char_length(btrim(coalesce(title, '') || body)) > 0)
);
create index notes_author on public.notes (org_id, author, updated_at desc);
alter table public.notes enable row level security;
revoke all on public.notes from anon, authenticated;
grant select, delete on public.notes to authenticated;
grant insert (org_id, title, body, about_user, client_id, ticket_id, pinned) on public.notes to authenticated;
grant update (title, body, about_user, client_id, ticket_id, pinned) on public.notes to authenticated;

create policy "Your own notes" on public.notes for select to authenticated
  using (author = (select auth.uid()) and private.is_member(org_id));
create policy "Admins write notes" on public.notes for insert to authenticated
  with check (author = (select auth.uid()) and private.has_role(org_id, 'admin'));
create policy "You change your own notes" on public.notes for update to authenticated
  using (author = (select auth.uid()) and private.is_member(org_id))
  with check (author = (select auth.uid()) and private.is_member(org_id));
create policy "You delete your own notes" on public.notes for delete to authenticated
  using (author = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────
-- Diary (calendar_events)
-- ─────────────────────────────────────────────────────────────
create table public.calendar_events (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  for_user       uuid not null references auth.users (id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 2 and 200),
  kind           text not null default 'meeting' check (kind in ('meeting', 'call', 'visit', 'deadline', 'personal', 'other')),
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  all_day        boolean not null default false,
  location       text check (location is null or char_length(location) <= 300),
  notes          text check (notes is null or char_length(notes) <= 4000),
  client_id      uuid references public.clients (id) on delete set null,
  ticket_id      uuid references public.tickets (id) on delete set null,
  remind_minutes integer check (remind_minutes is null or remind_minutes between 0 and 10080),
  reminded_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index calendar_events_for on public.calendar_events (org_id, for_user, starts_at);
create index calendar_events_by on public.calendar_events (org_id, created_by, starts_at);
create index calendar_events_due on public.calendar_events (starts_at) where remind_minutes is not null and reminded_at is null;
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (org_id, for_user, title, kind, starts_at, ends_at, all_day, location, notes, client_id, ticket_id, remind_minutes) on public.calendar_events to authenticated;
grant update (for_user, title, kind, starts_at, ends_at, all_day, location, notes, client_id, ticket_id, remind_minutes) on public.calendar_events to authenticated;

create policy "Your diary, and the entries you keep for others" on public.calendar_events for select to authenticated
  using ((for_user = (select auth.uid()) or created_by = (select auth.uid())) and private.is_member(org_id));
create policy "Admins keep diaries" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and private.has_role(org_id, 'admin'));
create policy "Whoever added an entry changes it" on public.calendar_events for update to authenticated
  using (created_by = (select auth.uid()) and private.is_member(org_id))
  with check (created_by = (select auth.uid()) and private.has_role(org_id, 'admin'));
create policy "Whoever added an entry removes it" on public.calendar_events for delete to authenticated
  using (created_by = (select auth.uid()));

-- Stamps and checks for both: the person and the links stay in the workspace.
create function private.prepare_pa_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  who uuid;
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if tg_table_name = 'notes' then new.author := auth.uid(); else new.created_by := auth.uid(); end if;
  end if;
  if tg_table_name = 'notes' then who := new.about_user; else who := new.for_user; end if;
  if who is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = who) then
    raise exception 'That person isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.client_id is not null and not exists (select 1 from public.clients c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'That client isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  if tg_table_name = 'calendar_events' then
    new.title := btrim(new.title);
    new.location := nullif(btrim(coalesce(new.location, '')), '');
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
    -- A new time or reminder: it may remind again.
    if tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at or new.remind_minutes is distinct from old.remind_minutes then
      new.reminded_at := null;
    end if;
  else
    new.title := nullif(btrim(coalesce(new.title, '')), '');
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger notes_prepare before insert or update on public.notes for each row execute function private.prepare_pa_row();
create trigger calendar_events_prepare before insert or update on public.calendar_events for each row execute function private.prepare_pa_row();
revoke all on function private.prepare_pa_row() from public;

-- ─────────────────────────────────────────────────────────────
-- Reminders on tasks
-- ─────────────────────────────────────────────────────────────
alter table public.tasks add column remind_at timestamptz, add column reminded_at timestamptz;
create index tasks_remind_due on public.tasks (remind_at) where remind_at is not null and reminded_at is null and done_at is null;
grant insert (remind_at) on public.tasks to authenticated;
grant update (remind_at) on public.tasks to authenticated;

create or replace function private.prepare_task()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := me;
    new.created_at := now();
    new.reminded_at := null;
    if not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.owner) then
      raise exception 'That person isn''t in this workspace.' using errcode = '23514';
    end if;
    if new.owner <> me and not private.has_role(new.org_id, 'admin') then
      raise exception 'Only admins give tasks to other people.' using errcode = '42501';
    end if;
    if new.done_at is not null then
      new.done_at := now();
      new.done_by := me;
    else
      new.dismissed := false;
    end if;
  else
    if (new.title, new.notes, new.priority, new.due_at, new.ticket_id, new.client_id, new.remind_at)
       is distinct from (old.title, old.notes, old.priority, old.due_at, old.ticket_id, old.client_id, old.remind_at)
       and old.created_by is distinct from me then
      raise exception 'Only whoever gave this task changes it; you can tick it off.' using errcode = '42501';
    end if;
    -- A new reminder time may remind again (only the reminder job stamps reminded_at; nobody else may write it).
    if new.remind_at is distinct from old.remind_at then
      new.reminded_at := null;
    end if;
    if new.done_at is not null and old.done_at is null then
      new.done_at := now();
      new.done_by := me;
    elsif new.done_at is null then
      new.done_by := null;
      new.dismissed := false;
    else
      new.done_at := old.done_at;
      new.done_by := old.done_by;
    end if;
  end if;
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.client_id is not null and not exists (select 1 from public.clients c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'That client isn''t in this workspace.' using errcode = '23514';
  end if;
  new.title := btrim(new.title);
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

-- Every minute: task reminders and diary reminders that are due go to the
-- person's phone, once. Anything more than a day late is marked sent
-- without pushing (the phone was off, or the job wasn't running).
create function private.send_reminders()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  giver text;
begin
  for r in
    update public.tasks t set reminded_at = now()
    where t.remind_at is not null and t.reminded_at is null and t.done_at is null and t.remind_at <= now()
    returning t.id, t.owner, t.created_by, t.title, t.notes, t.remind_at
  loop
    if r.remind_at > now() - interval '1 day' then
      select split_part(coalesce(nullif(p.full_name, ''), 'Someone'), ' ', 1) into giver from public.profiles p where p.id = r.created_by;
      perform private.push(array[r.owner], 'Reminder: ' || r.title,
        case when r.created_by is distinct from r.owner then 'From ' || coalesce(giver, 'an admin') || coalesce(' · ' || left(r.notes, 120), '') else coalesce(left(r.notes, 160), 'From your tasks') end,
        'reminder', '/tasks');
    end if;
  end loop;

  for r in
    update public.calendar_events e set reminded_at = now()
    where e.remind_minutes is not null and e.reminded_at is null
      and e.starts_at - make_interval(mins => e.remind_minutes) <= now()
    returning e.id, e.for_user, e.title, e.starts_at, e.location, e.all_day
  loop
    if r.starts_at > now() - interval '1 day' then
      perform private.push(array[r.for_user], r.title,
        case when r.all_day then 'Today' else 'At ' || to_char(r.starts_at at time zone 'Africa/Johannesburg', 'HH24:MI') end || coalesce(' · ' || r.location, ''),
        'diary', '/diary');
    end if;
  end loop;
end;
$$;
revoke all on function private.send_reminders() from public;

do $$
begin
  perform cron.schedule('snaglist-reminders', '* * * * *', 'select private.send_reminders()');
exception when others then
  raise notice 'pg_cron is not available here (%); reminders will not be pushed.', sqlerrm;
end $$;

alter publication supabase_realtime add table public.notes, public.calendar_events;
