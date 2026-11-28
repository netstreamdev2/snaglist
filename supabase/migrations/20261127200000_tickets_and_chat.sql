-- ─────────────────────────────────────────────────────────────
-- Tickets and chat, for real.
--
-- Tickets
--   • Everyone in a workspace can log a ticket (decided 2026-11-27).
--   • Only Admins assign or reassign other people, and change desk or
--     priority. Someone logging a ticket may take it themselves.
--   • The assignee (or an Admin) moves the status.
--   • Numbers are per workspace (shown as SNG-1001, SNG-1002, …).
--   • SLA: due by priority (P1 4h, P2 8h, P3 24h). Waiting on a third
--     party pauses the clock; closing records whether it was met.
--   • Every change lands in ticket_events, which every member can read.
--   • Snaglist support reads tickets only through live support access.
-- Chat
--   • Workspace channels and messages; members read and post.
--   • Support reads chat only while a live grant includes chat.
-- ─────────────────────────────────────────────────────────────

-- ── Helpers ──────────────────────────────────────────────────
create function private.sla_hours(_priority smallint)
returns integer
language sql immutable set search_path = ''
as $$ select case _priority when 1 then 4 when 2 then 8 else 24 end; $$;

create function private.has_support_chat_access(_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin() and exists (
    select 1 from public.support_grants g
    where g.org_id = _org and g.include_chat and g.revoked_at is null and now() >= g.starts_at and now() < g.expires_at
  );
$$;
revoke all on function private.has_support_chat_access(uuid) from public;
grant execute on function private.has_support_chat_access(uuid) to authenticated;

-- ── Tickets ──────────────────────────────────────────────────
create table public.ticket_counters (
  org_id      uuid primary key references public.organizations (id) on delete cascade,
  last_number integer not null default 1000
);
alter table public.ticket_counters enable row level security;
revoke all on public.ticket_counters from anon, authenticated;  -- only the numbering trigger touches it

create table public.tickets (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  number        integer not null,
  title         text not null check (char_length(btrim(title)) between 3 and 140),
  details       text not null default '' check (char_length(details) <= 4000),
  desk          text not null check (desk in ('support', 'field', 'dev')),
  priority      smallint not null default 2 check (priority between 1 and 3),
  status        text not null default 'new' check (status in ('new', 'in_progress', 'en_route', 'on_site', 'waiting_client', 'third_party', 'done')),
  client        text check (client is null or char_length(client) between 1 and 120),
  site          text check (site is null or char_length(site) between 1 and 120),
  assignee      uuid references auth.users (id) on delete set null,
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  sla_due_at    timestamptz not null default now(),
  sla_paused_at timestamptz,
  closed_at     timestamptz,
  sla_met       boolean,
  unique (org_id, number)
);
create index tickets_org_status on public.tickets (org_id, status, sla_due_at);
create index tickets_org_assignee on public.tickets (org_id, assignee);
alter table public.tickets enable row level security;
revoke all on public.tickets from anon, authenticated;
grant select on public.tickets to authenticated;
grant insert (org_id, title, details, desk, priority, client, site, assignee) on public.tickets to authenticated;
grant update (title, details, desk, priority, status, client, site, assignee) on public.tickets to authenticated;
-- No delete: tickets are closed, never removed.

create policy "Members and granted support see tickets"
  on public.tickets for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));

create policy "Members log tickets"
  on public.tickets for insert to authenticated
  with check (private.is_member(org_id));

create policy "Admins, assignees and loggers update tickets"
  on public.tickets for update to authenticated
  using (private.has_role(org_id, 'admin') or (private.is_member(org_id) and (assignee = (select auth.uid()) or created_by = (select auth.uid()))))
  with check (private.is_member(org_id));

-- Before a ticket goes in: number it, stamp who logged it, set its SLA, and check assignment.
create function private.prepare_ticket()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is not null then
    new.created_by := me;
    if new.assignee is not null and new.assignee <> me and not private.has_role(new.org_id, 'admin') then
      raise exception 'Only admins assign tickets to other people.' using errcode = '42501';
    end if;
  end if;
  if new.assignee is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.assignee) then
    raise exception 'That person isn''t in this workspace.' using errcode = '23514';
  end if;
  insert into public.ticket_counters (org_id) values (new.org_id) on conflict (org_id) do nothing;
  update public.ticket_counters set last_number = last_number + 1 where org_id = new.org_id returning last_number into new.number;
  new.status := 'new';
  new.created_at := now();
  new.updated_at := now();
  new.sla_due_at := now() + make_interval(hours => private.sla_hours(new.priority));
  new.sla_paused_at := null;
  new.closed_at := null;
  new.sla_met := null;
  new.title := btrim(new.title);
  return new;
end;
$$;
create trigger tickets_prepare before insert on public.tickets for each row execute function private.prepare_ticket();

-- Before a ticket changes: who may change what, and the SLA clock.
create function private.guard_ticket()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  admin boolean := me is null or private.has_role(old.org_id, 'admin');
begin
  if not admin then
    if new.assignee is distinct from old.assignee then
      raise exception 'Only admins assign or reassign tickets.' using errcode = '42501';
    end if;
    if new.desk is distinct from old.desk or new.priority is distinct from old.priority then
      raise exception 'Only admins change the desk or priority.' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and old.assignee is distinct from me then
      raise exception 'Only the person on the ticket (or an admin) moves its status.' using errcode = '42501';
    end if;
  end if;
  if new.assignee is not null and new.assignee is distinct from old.assignee
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.assignee) then
    raise exception 'That person isn''t in this workspace.' using errcode = '23514';
  end if;

  -- Priority changed: the due time follows (from when it was logged).
  if new.priority is distinct from old.priority and old.closed_at is null then
    new.sla_due_at := old.created_at + make_interval(hours => private.sla_hours(new.priority));
  end if;
  -- Waiting on a third party pauses the clock; leaving it adds the paused time back.
  if new.status = 'third_party' and old.status <> 'third_party' then
    new.sla_paused_at := now();
  elsif old.status = 'third_party' and new.status <> 'third_party' and old.sla_paused_at is not null then
    new.sla_due_at := new.sla_due_at + (now() - old.sla_paused_at);
    new.sla_paused_at := null;
  end if;
  -- Closing records the result; reopening clears it.
  if new.status = 'done' and old.status <> 'done' then
    new.closed_at := now();
    new.sla_met := now() <= new.sla_due_at;
  elsif old.status = 'done' and new.status <> 'done' then
    new.closed_at := null;
    new.sla_met := null;
  end if;
  new.title := btrim(new.title);
  new.updated_at := now();
  return new;
end;
$$;
create trigger tickets_guard before update on public.tickets for each row execute function private.guard_ticket();

-- ── Ticket history (every member sees it) ────────────────────
create table public.ticket_events (
  id        bigint generated always as identity primary key,
  org_id    uuid not null references public.organizations (id) on delete cascade,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  actor     uuid references auth.users (id) on delete set null,
  kind      text not null,
  detail    jsonb not null default '{}'::jsonb,
  at        timestamptz not null default now()
);
create index ticket_events_org_at on public.ticket_events (org_id, at desc);
create index ticket_events_ticket on public.ticket_events (ticket_id, at);
alter table public.ticket_events enable row level security;
revoke all on public.ticket_events from anon, authenticated;
grant select on public.ticket_events to authenticated;  -- written only by the trigger below

create policy "Members and granted support see ticket history"
  on public.ticket_events for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));

create function private.record_ticket_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  base jsonb := jsonb_build_object('number', new.number, 'title', new.title);
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, new.created_by, 'created', base || jsonb_build_object('desk', new.desk, 'priority', new.priority, 'assignee', new.assignee));
    return new;
  end if;
  if new.assignee is distinct from old.assignee then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'assigned', base || jsonb_build_object('from', old.assignee, 'to', new.assignee));
  end if;
  if new.status is distinct from old.status then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'status', base || jsonb_build_object('from', old.status, 'to', new.status, 'sla_met', new.sla_met));
  end if;
  if new.priority is distinct from old.priority then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'priority', base || jsonb_build_object('from', old.priority, 'to', new.priority));
  end if;
  return new;
end;
$$;
create trigger tickets_history after insert or update on public.tickets for each row execute function private.record_ticket_event();

revoke all on function private.prepare_ticket(), private.guard_ticket(), private.record_ticket_event() from public;

-- ── Chat ─────────────────────────────────────────────────────
create table public.chat_channels (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (name ~ '^[a-z0-9][a-z0-9-]{1,29}$'),
  topic      text check (topic is null or char_length(topic) <= 160),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, name)
);
alter table public.chat_channels enable row level security;
revoke all on public.chat_channels from anon, authenticated;
grant select on public.chat_channels to authenticated;
grant insert (org_id, name, topic) on public.chat_channels to authenticated;

create policy "Members (and support with chat) see channels"
  on public.chat_channels for select to authenticated
  using (private.is_member(org_id) or private.has_support_chat_access(org_id));
create policy "Members open channels"
  on public.chat_channels for insert to authenticated
  with check (private.is_member(org_id) and created_by = (select auth.uid()));

create table public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  author     uuid references auth.users (id) on delete set null default auth.uid(),
  body       text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index chat_messages_channel on public.chat_messages (channel_id, created_at desc);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (org_id, channel_id, body) on public.chat_messages to authenticated;
-- No editing or deleting yet.

create policy "Members (and support with chat) read messages"
  on public.chat_messages for select to authenticated
  using (private.is_member(org_id) or private.has_support_chat_access(org_id));
create policy "Members post, as themselves"
  on public.chat_messages for insert to authenticated
  with check (private.is_member(org_id) and author = (select auth.uid()));

-- A message is always by the person posting, in a channel of the same workspace.
create function private.prepare_chat_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.author := auth.uid();
  new.created_at := now();
  new.body := btrim(new.body);
  if not exists (select 1 from public.chat_channels c where c.id = new.channel_id and c.org_id = new.org_id) then
    raise exception 'That channel isn''t in this workspace.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger chat_messages_prepare before insert on public.chat_messages for each row execute function private.prepare_chat_message();

-- Every workspace starts with the same channels.
create function private.default_channels(_org uuid)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.chat_channels (org_id, name, topic, created_by)
  values (_org, 'general', 'Everyone in the company', null),
         (_org, 'support', 'Customer calls and the support desk', null),
         (_org, 'field', 'Site visits, routes and sign-offs', null),
         (_org, 'dev', 'Bugs, reviews and releases', null)
  on conflict (org_id, name) do nothing;
$$;
create function private.new_org_channels()
returns trigger
language plpgsql security definer set search_path = ''
as $$ begin perform private.default_channels(new.id); return new; end; $$;
create trigger organizations_default_channels after insert on public.organizations for each row execute function private.new_org_channels();
select private.default_channels(id) from public.organizations;
revoke all on function private.default_channels(uuid), private.new_org_channels(), private.prepare_chat_message() from public;

-- ── Live updates ─────────────────────────────────────────────
alter publication supabase_realtime add table public.tickets, public.ticket_events, public.chat_messages;
