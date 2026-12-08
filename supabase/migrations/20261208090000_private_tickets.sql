-- ─────────────────────────────────────────────────────────────
-- Private tickets (2026-12-08, the client asked: "sometimes it's
-- confidential data"). Whoever logs a ticket can mark it private and pick
-- who may open it. A private ticket is open only to:
--   • whoever logged it,
--   • the people on it (its team, ticket_assignees),
--   • the people picked for it (ticket_viewers).
-- Nobody else, not even an admin who wasn't picked, and not support (the
-- user chose "only chosen people"). Admins see only how many private
-- tickets they can't open (hidden_private_tickets), never what they are.
--
-- How it's enforced, everywhere a ticket shows:
--   • RESTRICTIVE policies on tickets and on every table that hangs off a
--     ticket (history, team, files, sign-offs, customer links and thread,
--     the picked list) and on the ticket-files storage bucket: they AND with
--     the existing policies, so nothing else about who sees what changes;
--   • the functions that write as someone else's helper (security definer)
--     check it too: assigning, posting an update, sharing a customer link;
--   • push and email go only to people who can open the ticket.
-- Search, reports, exports, Snag AI and smart tasks read as the person, so
-- RLS hides private tickets there without changes.
-- ─────────────────────────────────────────────────────────────

alter table public.tickets add column private boolean not null default false;
grant insert (private) on public.tickets to authenticated;  -- changed later only through set_ticket_privacy

create table public.ticket_viewers (
  ticket_id  uuid not null references public.tickets (id) on delete cascade,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  added_by   uuid references auth.users (id) on delete set null,
  added_at   timestamptz not null default now(),
  primary key (ticket_id, user_id)
);
create index ticket_viewers_user on public.ticket_viewers (user_id);
alter table public.ticket_viewers enable row level security;
revoke all on public.ticket_viewers from anon, authenticated;
grant select on public.ticket_viewers to authenticated;  -- written only by set_ticket_privacy

-- Can this person open this ticket? True for any ticket that isn't private
-- (the usual workspace rules still apply on top), and for a private one
-- only for whoever logged it, its team and the people picked.
create function private.sees_ticket(_ticket uuid, _user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.tickets t
    where t.id = _ticket
      and t.private
      and t.created_by is distinct from _user
      and not exists (select 1 from public.ticket_assignees a where a.ticket_id = t.id and a.user_id = _user)
      and not exists (select 1 from public.ticket_viewers v where v.ticket_id = t.id and v.user_id = _user)
  );
$$;
create function private.ticket_open_to_me(_ticket uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select private.sees_ticket(_ticket, auth.uid()); $$;
-- For the tickets table itself (no lookup of the row being checked).
create function private.on_private_ticket(_ticket uuid, _created_by uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select _created_by = auth.uid()
      or exists (select 1 from public.ticket_assignees a where a.ticket_id = _ticket and a.user_id = auth.uid())
      or exists (select 1 from public.ticket_viewers v where v.ticket_id = _ticket and v.user_id = auth.uid());
$$;
revoke all on function private.sees_ticket(uuid, uuid), private.ticket_open_to_me(uuid), private.on_private_ticket(uuid, uuid) from public;
grant execute on function private.ticket_open_to_me(uuid), private.on_private_ticket(uuid, uuid) to authenticated;

-- ── Restrictive policies: AND-ed with what's already there ────
create policy "Private tickets: only their people" on public.tickets
  as restrictive for all to authenticated
  using (not private or private.on_private_ticket(id, created_by))
  with check (not private or private.on_private_ticket(id, created_by));

create policy "Private tickets: only their people" on public.ticket_events
  as restrictive for select to authenticated using (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.ticket_assignees
  as restrictive for select to authenticated using (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.ticket_attachments
  as restrictive for all to authenticated using (private.ticket_open_to_me(ticket_id)) with check (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.ticket_signoffs
  as restrictive for all to authenticated using (private.ticket_open_to_me(ticket_id)) with check (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.ticket_links
  as restrictive for select to authenticated using (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.ticket_messages
  as restrictive for all to authenticated using (private.ticket_open_to_me(ticket_id)) with check (private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on storage.objects
  as restrictive for all to authenticated
  using (case when bucket_id = 'ticket-files' then private.ticket_open_to_me(private.path_part(name, 2)) else true end)
  with check (case when bucket_id = 'ticket-files' then private.ticket_open_to_me(private.path_part(name, 2)) else true end);

create policy "People who can open the ticket see who it's shared with" on public.ticket_viewers
  for select to authenticated
  using (private.is_member(org_id) and private.ticket_open_to_me(ticket_id));

-- ── Writes made through helper functions ─────────────────────
-- Assigning: an admin can't put people on (or take them off) a private
-- ticket they can't open. Covers set_ticket_assignees.
create function private.guard_private_team()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  t uuid := coalesce(new.ticket_id, old.ticket_id);
begin
  if auth.uid() is not null and not private.ticket_open_to_me(t) then
    raise exception 'That ticket is private.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger ticket_assignees_private before insert or update or delete on public.ticket_assignees
  for each row execute function private.guard_private_team();

-- Updates on a private ticket only from its people (add_ticket_update).
create function private.guard_private_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind = 'update' and auth.uid() is not null and not private.ticket_open_to_me(new.ticket_id) then
    raise exception 'That ticket is private.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger ticket_events_private before insert on public.ticket_events
  for each row execute function private.guard_private_event();

-- Customer links: only someone who can open it shares it.
create or replace function private.can_share_ticket(_ticket uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tickets t
    where t.id = _ticket
      and private.is_member(t.org_id)
      and private.ticket_open_to_me(t.id)
      and (
        private.is_ticket_assignee(t.id)
        or private.has_role(t.org_id, 'admin')
        or t.created_by = (select auth.uid())
      )
  );
$$;

-- Emails only to people who can open the ticket.
create function private.drop_unseen_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.sees_ticket(new.ticket_id, new.user_id) then
    return null;
  end if;
  return new;
end;
$$;
create trigger email_outbox_private before insert on public.email_outbox
  for each row execute function private.drop_unseen_email();

-- Push only to people who can open the ticket; and tell the people a
-- private ticket was just shared with.
create or replace function private.push_ticket_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  code text;
  who uuid[];
  title text;
  body text;
  d jsonb := new.detail;
begin
  if new.kind not in ('assigned', 'created', 'sla_risk', 'sla_breached', 'customer_message', 'status', 'priority', 'attachment', 'update', 'privacy') then
    return null;
  end if;
  if new.kind = 'customer_message' and not coalesce((d ->> 'from_customer')::boolean, false) then
    return null;
  end if;
  select k.number, k.title, k.created_by into t from public.tickets k where k.id = new.ticket_id;
  code := 'SNG-' || t.number;

  select array_agg(m.user_id) into who
  from public.memberships m
  cross join lateral (
    select exists (select 1 from public.ticket_assignees a where a.ticket_id = new.ticket_id and a.user_id = m.user_id) as on_it
  ) s
  where m.org_id = new.org_id
    and m.user_id is distinct from new.actor
    and private.sees_ticket(new.ticket_id, m.user_id)
    and case
      when new.kind = 'assigned' then coalesce(d -> 'added', '[]'::jsonb) ? m.user_id::text and private.wants(m.user_id, 'ticketAssigned', true)
      when new.kind = 'privacy' then coalesce(d -> 'added', '[]'::jsonb) ? m.user_id::text and private.wants(m.user_id, 'ticketAssigned', true)
      when new.kind = 'created' then private.wants(m.user_id, 'ticketNew', m.role = 'admin')
      when new.kind in ('sla_risk', 'sla_breached') then (m.role = 'admin' or s.on_it) and private.wants(m.user_id, 'slaAlerts', true)
      when new.kind = 'customer_message' then (m.role = 'admin' or s.on_it or m.user_id = t.created_by) and private.wants(m.user_id, 'ticketUpdates', true)
      else s.on_it and private.wants(m.user_id, 'ticketUpdates', true)
    end;
  if who is null then return null; end if;

  body := t.title;
  case new.kind
    when 'assigned' then title := 'You''re on a ticket'; body := code || ' · ' || t.title;
    when 'privacy' then title := 'A private ticket was shared with you'; body := code || ' · ' || t.title;
    when 'created' then title := 'New ticket logged'; body := code || ' · ' || t.title;
    when 'sla_risk' then title := code || ' is about to breach'; body := t.title || '. Update it now, or pause it if you''re waiting on a third party.';
    when 'sla_breached' then title := code || ' has breached its SLA'; body := t.title || '. Update the ticket and the client.';
    when 'customer_message' then title := code || ': ' || coalesce(d ->> 'name', 'The customer') || ' wrote'; body := d ->> 'body';
    when 'update' then title := code || ': new update'; body := d ->> 'body';
    when 'priority' then title := code || ': priority changed';
    when 'attachment' then title := code || ': new photo or voice note';
    else title := code || ': ' || case
      when coalesce((d ->> 'reopened')::boolean, false) then 'reopened'
      else 'now ' || case d ->> 'to'
        when 'new' then 'new' when 'in_progress' then 'in progress' when 'en_route' then 'on the way' when 'on_site' then 'on site'
        when 'waiting_client' then 'waiting on the client' when 'third_party' then 'waiting on a third party' when 'done' then 'closed'
        else 'updated' end
      end;
  end case;

  perform private.push(who, title, body, case when new.kind like 'sla%' then 'sla' else 'ticket' end, '/ticket/' || new.ticket_id);
  return null;
exception when others then
  raise warning 'push (ticket event): %', sqlerrm;
  return null;
end;
$$;

-- ── Making a ticket private, and choosing who sees it ────────
-- Whoever logged it, or an admin who can open it. Picked people must be in
-- the workspace (30 at most). Turning private off clears the list. Every
-- change goes into the ticket's history (only its people see that).
create function public.set_ticket_privacy(_ticket uuid, _private boolean, _viewers uuid[] default '{}')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tickets;
  me uuid := auth.uid();
  wanted uuid[] := coalesce((select array_agg(distinct p) from unnest(coalesce(_viewers, '{}'::uuid[])) as p where p is not null and p is distinct from me), '{}'::uuid[]);
  current uuid[];
  added uuid[];
  removed uuid[];
begin
  select * into t from public.tickets where id = _ticket for update;
  if t.id is null or not private.is_member(t.org_id) or not private.ticket_open_to_me(t.id) then
    raise exception 'You don''t have access to that ticket.' using errcode = '42501';
  end if;
  if t.created_by is distinct from me and not private.has_role(t.org_id, 'admin') then
    raise exception 'Only whoever logged this ticket, or an admin, chooses who sees it.' using errcode = '42501';
  end if;
  if not coalesce(_private, false) then
    wanted := '{}'::uuid[];
  end if;
  if cardinality(wanted) > 30 then
    raise exception 'That''s too many people (30 at most).' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(wanted) as p where not exists (select 1 from public.memberships m where m.org_id = t.org_id and m.user_id = p)) then
    raise exception 'Someone in that list isn''t in this workspace.' using errcode = '23514';
  end if;

  select coalesce(array_agg(user_id), '{}'::uuid[]) into current from public.ticket_viewers where ticket_id = t.id;
  added := coalesce((select array_agg(p) from unnest(wanted) as p where p <> all(current)), '{}'::uuid[]);
  removed := coalesce((select array_agg(p) from unnest(current) as p where p <> all(wanted)), '{}'::uuid[]);

  if t.private is distinct from coalesce(_private, false) then
    update public.tickets set private = coalesce(_private, false) where id = t.id;
  end if;
  delete from public.ticket_viewers where ticket_id = t.id and user_id = any(removed);
  insert into public.ticket_viewers (ticket_id, org_id, user_id, added_by)
  select t.id, t.org_id, p, me from unnest(added) as p;

  if t.private is distinct from coalesce(_private, false) or cardinality(added) > 0 or cardinality(removed) > 0 then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (t.org_id, t.id, me, 'privacy', jsonb_build_object(
      'number', t.number, 'title', t.title, 'private', coalesce(_private, false),
      'was_private', t.private, 'added', to_jsonb(added), 'removed', to_jsonb(removed)));
  end if;
end;
$$;
revoke all on function public.set_ticket_privacy(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.set_ticket_privacy(uuid, boolean, uuid[]) to authenticated;

-- Admins: how many private tickets they can't open (counts only, so the
-- numbers add up), open and in total.
create function public.hidden_private_tickets(_org uuid)
returns table (hidden_open integer, hidden_total integer)
language sql stable security definer set search_path = ''
as $$
  select count(*) filter (where t.status <> 'done')::integer, count(*)::integer
  from public.tickets t
  where t.org_id = _org
    and private.has_role(_org, 'admin')
    and t.private
    and not private.ticket_open_to_me(t.id);
$$;
revoke all on function public.hidden_private_tickets(uuid) from public, anon;
grant execute on function public.hidden_private_tickets(uuid) to authenticated;

alter publication supabase_realtime add table public.ticket_viewers;
