-- Ticket handling, done properly:
--   • Who moves a ticket: the person who logged it, anyone on its team, or
--     a workspace admin. Moving means its status, its waiting details and
--     its resolution. (Assigning, desk, category and priority stay admin.)
--   • Waiting on the client or a third party records who, their reference
--     and since when. Waiting on a third party pauses the SLA clock; every
--     pause is added to sla_paused_total, so a later priority change keeps it.
--   • Closing records who closed it, when, and the resolution; the SLA is
--     met or missed against the (pause-adjusted) due time.
--   • Reopening needs a reason. The clock doesn't count the time it was
--     closed (that's added to the pause total too), and the count goes up.
--   • move_ticket() does it in one go, with a note that lands in the history.
--   • add_ticket_update() posts a written update to the ticket's history;
--     every member of the workspace may (not support).

alter table public.tickets
  add column waiting_on       text check (waiting_on is null or char_length(waiting_on) between 1 and 120),
  add column waiting_ref      text check (waiting_ref is null or char_length(waiting_ref) between 1 and 80),
  add column waiting_since    timestamptz,
  add column sla_paused_total interval not null default interval '0',
  add column resolution       text check (resolution is null or char_length(resolution) between 1 and 2000),
  add column closed_by        uuid references auth.users (id) on delete set null,
  add column reopened_at      timestamptz,
  add column reopen_count     integer not null default 0;

grant update (waiting_on, waiting_ref, resolution) on public.tickets to authenticated;

-- Tickets already resumed from a pause had their due time moved; keep that.
update public.tickets t
set sla_paused_total = greatest(interval '0', t.sla_due_at - (t.created_at + make_interval(mins => private.sla_minutes(t.org_id, t.priority))));
update public.tickets set waiting_since = coalesce(sla_paused_at, updated_at) where status in ('waiting_client', 'third_party');

create or replace function private.guard_ticket()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  admin boolean := me is null or private.has_role(old.org_id, 'admin');
  syncing boolean := coalesce(current_setting('snaglist.syncing_assignees', true), '') = 'on';
  mover boolean := admin or syncing or old.created_by = me or private.is_ticket_assignee(old.id);
  moved boolean := new.status is distinct from old.status;
  waiting boolean := new.status in ('waiting_client', 'third_party');
begin
  if not admin and not syncing then
    if new.assignee is distinct from old.assignee then
      raise exception 'Only admins assign or reassign tickets.' using errcode = '42501';
    end if;
    if new.desk is distinct from old.desk or new.priority is distinct from old.priority or new.category is distinct from old.category then
      raise exception 'Only admins change the desk, category or priority.' using errcode = '42501';
    end if;
  end if;
  if not mover and (moved or new.waiting_on is distinct from old.waiting_on or new.waiting_ref is distinct from old.waiting_ref or new.resolution is distinct from old.resolution) then
    raise exception 'Only the person who logged this ticket, the people on it, or an admin move it.' using errcode = '42501';
  end if;

  new.title := btrim(new.title);
  new.waiting_on := nullif(btrim(coalesce(new.waiting_on, '')), '');
  new.waiting_ref := nullif(btrim(coalesce(new.waiting_ref, '')), '');
  new.resolution := nullif(btrim(coalesce(new.resolution, '')), '');

  -- Waiting: who on, their reference, since when. Anything else clears it.
  if waiting then
    new.waiting_since := case when moved then now() else old.waiting_since end;
  else
    new.waiting_on := null;
    new.waiting_ref := null;
    new.waiting_since := null;
  end if;

  -- The third-party pause.
  if new.status = 'third_party' and old.status <> 'third_party' then
    new.sla_paused_at := now();
  elsif old.status = 'third_party' and new.status <> 'third_party' and old.sla_paused_at is not null then
    new.sla_due_at := new.sla_due_at + (now() - old.sla_paused_at);
    new.sla_paused_total := old.sla_paused_total + (now() - old.sla_paused_at);
    new.sla_paused_at := null;
  end if;

  -- A new priority: its SLA from the logging time, plus every pause so far.
  if new.priority is distinct from old.priority and old.closed_at is null then
    new.sla_due_at := old.created_at + make_interval(mins => private.sla_minutes(old.org_id, new.priority)) + new.sla_paused_total;
  end if;

  -- Closing and reopening.
  if new.status = 'done' and old.status <> 'done' then
    new.closed_at := now();
    new.closed_by := me;
    new.sla_met := now() <= new.sla_due_at;
  elsif old.status = 'done' and new.status <> 'done' then
    if old.closed_at is not null then
      new.sla_due_at := new.sla_due_at + (now() - old.closed_at);
      new.sla_paused_total := new.sla_paused_total + (now() - old.closed_at);
    end if;
    new.closed_at := null;
    new.closed_by := null;
    new.sla_met := null;
    new.resolution := null;
    new.reopened_at := now();
    new.reopen_count := old.reopen_count + 1;
  elsif new.status <> 'done' then
    new.resolution := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.record_ticket_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  base jsonb := jsonb_build_object('number', new.number, 'title', new.title);
  note text := nullif(btrim(coalesce(current_setting('snaglist.status_note', true), '')), '');
  d jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, new.created_by, 'created', base || jsonb_build_object('desk', new.desk, 'priority', new.priority, 'assignee', new.assignee));
    return new;
  end if;
  if new.status is distinct from old.status then
    d := base || jsonb_build_object('from', old.status, 'to', new.status, 'sla_met', new.sla_met);
    if note is not null then d := d || jsonb_build_object('note', note); end if;
    if new.status in ('waiting_client', 'third_party') then
      d := d || jsonb_strip_nulls(jsonb_build_object('waiting_on', new.waiting_on, 'waiting_ref', new.waiting_ref));
    end if;
    if old.status in ('waiting_client', 'third_party') and old.waiting_since is not null then
      d := d || jsonb_build_object('waited_min', round(extract(epoch from now() - old.waiting_since) / 60), 'waited_on', old.waiting_on);
    end if;
    if new.status = 'done' then
      d := d || jsonb_strip_nulls(jsonb_build_object('resolution', new.resolution, 'margin_min', round(extract(epoch from new.sla_due_at - now()) / 60)));
    end if;
    if old.status = 'done' then
      d := d || jsonb_strip_nulls(jsonb_build_object('reopened', true, 'closed_min', round(extract(epoch from now() - old.closed_at) / 60), 'was', old.resolution));
    end if;
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail) values (new.org_id, new.id, auth.uid(), 'status', d);
  elsif new.waiting_on is distinct from old.waiting_on or new.waiting_ref is distinct from old.waiting_ref then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'waiting', base || jsonb_strip_nulls(jsonb_build_object('waiting_on', new.waiting_on, 'waiting_ref', new.waiting_ref, 'note', note)));
  elsif new.resolution is distinct from old.resolution and new.status = 'done' then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'resolution', base || jsonb_strip_nulls(jsonb_build_object('resolution', new.resolution)));
  end if;
  if new.priority is distinct from old.priority then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (new.org_id, new.id, auth.uid(), 'priority', base || jsonb_build_object('from', old.priority, 'to', new.priority));
  end if;
  return new;
end;
$$;

-- Move a ticket in one go. Runs as the caller, so RLS, the column grants
-- and the guard above decide; this only checks what each move needs.
create function public.move_ticket(
  _ticket uuid,
  _status text,
  _note text default null,
  _waiting_on text default null,
  _waiting_ref text default null,
  _resolution text default null
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  cur text;
  n integer;
  note text := nullif(btrim(coalesce(_note, '')), '');
begin
  if _status not in ('new', 'in_progress', 'en_route', 'on_site', 'waiting_client', 'third_party', 'done') then
    raise exception 'That isn''t a ticket status.' using errcode = '22023';
  end if;
  if char_length(coalesce(note, '')) > 1000 then
    raise exception 'Keep the note under 1000 characters.' using errcode = '22023';
  end if;
  select t.status into cur from public.tickets t where t.id = _ticket;
  if cur is null then
    raise exception 'Ticket not found.' using errcode = 'P0002';
  end if;
  if _status = 'third_party' and nullif(btrim(coalesce(_waiting_on, '')), '') is null then
    raise exception 'Say which third party you''re waiting on.' using errcode = '22023';
  end if;
  if _status = 'done' and cur <> 'done' and nullif(btrim(coalesce(_resolution, '')), '') is null then
    raise exception 'Say how it was resolved.' using errcode = '22023';
  end if;
  if cur = 'done' and _status <> 'done' and note is null then
    raise exception 'Say why it''s being reopened.' using errcode = '22023';
  end if;

  perform set_config('snaglist.status_note', coalesce(note, ''), true);
  update public.tickets t
  set status = _status,
      waiting_on = case when _status in ('waiting_client', 'third_party') then _waiting_on else null end,
      waiting_ref = case when _status in ('waiting_client', 'third_party') then _waiting_ref else null end,
      resolution = case when _status = 'done' then coalesce(nullif(btrim(coalesce(_resolution, '')), ''), t.resolution) else null end
  where t.id = _ticket;
  get diagnostics n = row_count;
  perform set_config('snaglist.status_note', '', true);
  if n = 0 then
    raise exception 'Only the person who logged this ticket, the people on it, or an admin move it.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.move_ticket(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.move_ticket(uuid, text, text, text, text, text) to authenticated;

-- A written update on a ticket: anyone in the workspace (support never).
create function public.add_ticket_update(_ticket uuid, _body text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tickets;
  body text := btrim(coalesce(_body, ''));
  id bigint;
begin
  select * into t from public.tickets where tickets.id = _ticket;
  if t.id is null or not private.is_member(t.org_id) then
    raise exception 'Only members of this workspace post updates.' using errcode = '42501';
  end if;
  if char_length(body) < 1 or char_length(body) > 2000 then
    raise exception 'Write an update of up to 2000 characters.' using errcode = '22023';
  end if;
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  values (t.org_id, t.id, auth.uid(), 'update', jsonb_build_object('number', t.number, 'title', t.title, 'body', body))
  returning ticket_events.id into id;
  return id;
end;
$$;
revoke all on function public.add_ticket_update(uuid, text) from public, anon;
grant execute on function public.add_ticket_update(uuid, text) to authenticated;
