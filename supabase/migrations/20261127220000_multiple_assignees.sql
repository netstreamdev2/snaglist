-- ─────────────────────────────────────────────────────────────
-- Several people on a ticket (2026-11-27).
--   • ticket_assignees: everyone on a ticket; exactly one is the lead
--     (accountable for the SLA). tickets.assignee stays, kept equal to
--     the lead by the database, so existing reads keep working.
--   • Everyone on a ticket sees it as theirs and can move its status.
--   • Changing who's on a ticket goes through set_ticket_assignees():
--     Admins set any team; anyone else may only put themselves on a
--     ticket they logged. It replaces the team in one go and writes one
--     history entry.
-- ─────────────────────────────────────────────────────────────

create table public.ticket_assignees (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  org_id    uuid not null references public.organizations (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  is_lead   boolean not null default false,
  added_by  uuid references auth.users (id) on delete set null,
  added_at  timestamptz not null default now(),
  primary key (ticket_id, user_id)
);
create unique index ticket_assignees_one_lead on public.ticket_assignees (ticket_id) where is_lead;
create index ticket_assignees_user on public.ticket_assignees (org_id, user_id);
alter table public.ticket_assignees enable row level security;
revoke all on public.ticket_assignees from anon, authenticated;
grant select on public.ticket_assignees to authenticated;  -- written only by the functions below
create policy "Members and granted support see who's on tickets" on public.ticket_assignees for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));

-- Is the signed-in person on this ticket?
create function private.is_ticket_assignee(_ticket uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.ticket_assignees a where a.ticket_id = _ticket and a.user_id = auth.uid()); $$;
revoke all on function private.is_ticket_assignee(uuid) from public;
grant execute on function private.is_ticket_assignee(uuid) to authenticated;

-- Everyone already on a ticket becomes its lead.
insert into public.ticket_assignees (ticket_id, org_id, user_id, is_lead, added_by, added_at)
select id, org_id, assignee, true, created_by, created_at from public.tickets where assignee is not null
on conflict do nothing;

-- The lead column is now kept by the database: no direct changes.
revoke update (assignee) on public.tickets from authenticated;

drop policy "Admins, assignees and loggers update tickets" on public.tickets;
create policy "Admins, people on it and loggers update tickets"
  on public.tickets for update to authenticated
  using (private.has_role(org_id, 'admin') or (private.is_member(org_id) and (private.is_ticket_assignee(id) or created_by = (select auth.uid()))))
  with check (private.is_member(org_id));

-- Status: anyone on the ticket (not only the lead), or an admin.
create or replace function private.guard_ticket()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  admin boolean := me is null or private.has_role(old.org_id, 'admin');
  syncing boolean := coalesce(current_setting('snaglist.syncing_assignees', true), '') = 'on';
begin
  if not admin and not syncing then
    if new.assignee is distinct from old.assignee then
      raise exception 'Only admins assign or reassign tickets.' using errcode = '42501';
    end if;
    if new.desk is distinct from old.desk or new.priority is distinct from old.priority or new.category is distinct from old.category then
      raise exception 'Only admins change the desk, category or priority.' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not private.is_ticket_assignee(old.id) then
      raise exception 'Only the people on this ticket (or an admin) move its status.' using errcode = '42501';
    end if;
  end if;
  if new.priority is distinct from old.priority and old.closed_at is null then
    new.sla_due_at := old.created_at + make_interval(mins => private.sla_minutes(old.org_id, new.priority));
  end if;
  if new.status = 'third_party' and old.status <> 'third_party' then
    new.sla_paused_at := now();
  elsif old.status = 'third_party' and new.status <> 'third_party' and old.sla_paused_at is not null then
    new.sla_due_at := new.sla_due_at + (now() - old.sla_paused_at);
    new.sla_paused_at := null;
  end if;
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

-- History: assignment entries now come from set_ticket_assignees(), not from the lead column changing.
create or replace function private.record_ticket_event()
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

-- A ticket logged with someone on it starts its team with that person as lead.
create function private.ticket_first_assignee()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.assignee is not null then
    insert into public.ticket_assignees (ticket_id, org_id, user_id, is_lead, added_by)
    values (new.id, new.org_id, new.assignee, true, new.created_by)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger tickets_first_assignee after insert on public.tickets for each row execute function private.ticket_first_assignee();
revoke all on function private.ticket_first_assignee() from public;

-- Set the whole team in one go. _lead must be one of _people (defaults to the first).
create function public.set_ticket_assignees(_ticket uuid, _people uuid[], _lead uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tickets;
  me uuid := auth.uid();
  admin boolean;
  wanted uuid[] := coalesce((select array_agg(distinct p) from unnest(coalesce(_people, '{}'::uuid[])) as p where p is not null), '{}'::uuid[]);
  lead uuid;
  current uuid[];
  added uuid[];
  removed uuid[];
  old_lead uuid;
begin
  select * into t from public.tickets where id = _ticket for update;
  if t.id is null or not private.is_member(t.org_id) then
    raise exception 'You don''t have access to that ticket.' using errcode = '42501';
  end if;
  admin := private.has_role(t.org_id, 'admin');
  if cardinality(wanted) > 12 then
    raise exception 'That''s too many people for one ticket (12 at most).' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(wanted) as p where not exists (select 1 from public.memberships m where m.org_id = t.org_id and m.user_id = p)) then
    raise exception 'Someone in that list isn''t in this workspace.' using errcode = '23514';
  end if;

  select coalesce(array_agg(user_id order by added_at), '{}'::uuid[]) into current from public.ticket_assignees where ticket_id = t.id;
  select user_id into old_lead from public.ticket_assignees where ticket_id = t.id and is_lead;
  added := coalesce((select array_agg(p) from unnest(wanted) as p where p <> all(current)), '{}'::uuid[]);
  removed := coalesce((select array_agg(p) from unnest(current) as p where p <> all(wanted)), '{}'::uuid[]);

  if not admin then
    -- Anyone else may only put themselves on a ticket they logged, and never take others off.
    if cardinality(removed) > 0 or added <> '{}'::uuid[] and (added <> array[me] or t.created_by is distinct from me) then
      raise exception 'Only admins assign or reassign tickets.' using errcode = '42501';
    end if;
  end if;

  lead := case when _lead is not null and _lead = any(wanted) then _lead
               when old_lead is not null and old_lead = any(wanted) then old_lead
               else wanted[1] end;
  if not admin and lead is distinct from old_lead and old_lead is not null then
    raise exception 'Only admins choose who leads a ticket.' using errcode = '42501';
  end if;

  delete from public.ticket_assignees where ticket_id = t.id and user_id = any(removed);
  update public.ticket_assignees set is_lead = false where ticket_id = t.id and is_lead and user_id is distinct from lead;
  insert into public.ticket_assignees (ticket_id, org_id, user_id, is_lead, added_by)
  select t.id, t.org_id, p, p = lead, me from unnest(added) as p;
  update public.ticket_assignees set is_lead = true where ticket_id = t.id and user_id = lead and not is_lead;

  -- Keep tickets.assignee equal to the lead (allowed past the guard for this one write).
  if t.assignee is distinct from lead then
    perform set_config('snaglist.syncing_assignees', 'on', true);
    update public.tickets set assignee = lead where id = t.id;
    perform set_config('snaglist.syncing_assignees', 'off', true);
  end if;

  if cardinality(added) > 0 or cardinality(removed) > 0 or lead is distinct from old_lead then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (t.org_id, t.id, me, 'assigned', jsonb_build_object(
      'number', t.number, 'title', t.title,
      'added', to_jsonb(added), 'removed', to_jsonb(removed), 'lead', lead, 'to', lead, 'team', to_jsonb(wanted)));
  end if;
end;
$$;
revoke all on function public.set_ticket_assignees(uuid, uuid[], uuid) from public, anon;
grant execute on function public.set_ticket_assignees(uuid, uuid[], uuid) to authenticated;

alter publication supabase_realtime add table public.ticket_assignees;
