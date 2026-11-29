-- CRM phase 2: the relationship, the contract, the equipment.
--   • client_activities: calls, meetings, emails, notes and visits with a
--     client (optionally a contact and a ticket), each with an optional
--     follow-up (when, and who owns it; done when ticked off). Every member
--     logs them; the author, the follow-up owner or an admin edits them.
--   • client_contracts: what a client has signed: dates, renewal, value
--     and billing (commercial: admins only), support hours, and optional
--     SLA minutes per priority that override the workspace's while the
--     contract is current. Members see the service terms (never the value)
--     through client_service_terms(). Only admins write contracts.
--   • site_assets: the equipment at a site (kind, make and model, serial,
--     installed, warranty, last service, health). Members add and update
--     them (technicians on site); only admins archive.
--   • Tickets may name the asset (asset_id): it must be at the ticket's
--     site (or client), and fills in the site when it's missing.
--   • A ticket's SLA uses its client's current contract when that sets
--     minutes for the priority; otherwise the workspace policy.

-- Tickets get (id, org_id) as a key, for composite foreign keys.
alter table public.tickets add constraint tickets_id_org unique (id, org_id);

-- ── The relationship log ────────────────────────────────────
create table public.client_activities (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  client_id         uuid not null,
  contact_id        uuid,
  ticket_id         uuid,
  kind              text not null check (kind in ('call', 'meeting', 'email', 'note', 'visit')),
  direction         text check (direction is null or direction in ('in', 'out')),
  summary           text not null check (char_length(btrim(summary)) between 2 and 200),
  body              text not null default '' check (char_length(body) <= 4000),
  happened_at       timestamptz not null default now(),
  follow_up_at      timestamptz,
  follow_up_owner   uuid references auth.users (id) on delete set null,
  follow_up_done_at timestamptz,
  created_by        uuid references auth.users (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  foreign key (client_id, org_id) references public.clients (id, org_id) on delete cascade,
  foreign key (contact_id, org_id) references public.client_contacts (id, org_id),
  foreign key (ticket_id, org_id) references public.tickets (id, org_id)
);
create index client_activities_client on public.client_activities (client_id, happened_at desc);
create index client_activities_follow_ups on public.client_activities (org_id, follow_up_owner, follow_up_at) where follow_up_at is not null and follow_up_done_at is null;
alter table public.client_activities enable row level security;
revoke all on public.client_activities from anon, authenticated;
grant select on public.client_activities to authenticated;
grant insert (org_id, client_id, contact_id, ticket_id, kind, direction, summary, body, happened_at, follow_up_at, follow_up_owner) on public.client_activities to authenticated;
grant update (contact_id, ticket_id, kind, direction, summary, body, happened_at, follow_up_at, follow_up_owner, follow_up_done_at) on public.client_activities to authenticated;

create policy "Members and granted support see the relationship log" on public.client_activities for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members log activities as themselves" on public.client_activities for insert to authenticated
  with check (private.is_member(org_id));
create policy "Authors, follow-up owners and admins edit activities" on public.client_activities for update to authenticated
  using (private.is_member(org_id) and (created_by = (select auth.uid()) or follow_up_owner = (select auth.uid()) or private.has_role(org_id, 'admin')))
  with check (private.is_member(org_id));

create function private.prepare_activity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if me is not null then new.created_by := me; end if;
  elsif me is not null and not private.has_role(old.org_id, 'admin') and old.created_by is distinct from me then
    -- A follow-up owner who didn't write it may only tick it off (or reopen it).
    if row(new.kind, new.direction, new.summary, new.body, new.happened_at, new.contact_id, new.ticket_id, new.follow_up_at, new.follow_up_owner)
       is distinct from row(old.kind, old.direction, old.summary, old.body, old.happened_at, old.contact_id, old.ticket_id, old.follow_up_at, old.follow_up_owner) then
      raise exception 'Only whoever logged it (or an admin) edits this; you can tick off the follow-up.' using errcode = '42501';
    end if;
  end if;
  new.summary := btrim(regexp_replace(new.summary, '\s+', ' ', 'g'));
  if new.follow_up_owner is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.follow_up_owner) then
    raise exception 'The follow-up owner must be in this workspace.' using errcode = '23514';
  end if;
  if new.follow_up_at is null then
    new.follow_up_owner := null;
    new.follow_up_done_at := null;
  elsif new.follow_up_owner is null then
    new.follow_up_owner := coalesce(me, new.created_by);
  end if;
  -- The contact and ticket must be this client's.
  if new.contact_id is not null and not exists (select 1 from public.client_contacts k where k.id = new.contact_id and k.client_id = new.client_id) then
    raise exception 'That contact works for another client.' using errcode = '23514';
  end if;
  if new.ticket_id is not null and not exists (select 1 from public.tickets t where t.id = new.ticket_id and t.client_id = new.client_id) then
    raise exception 'That ticket is for another client.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.client_id := old.client_id;
    new.org_id := old.org_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
create trigger client_activities_prepare before insert or update on public.client_activities for each row execute function private.prepare_activity();

-- ── Contracts ───────────────────────────────────────────────
create table public.client_contracts (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  client_id     uuid not null,
  name          text not null check (char_length(btrim(name)) between 2 and 120),
  starts_on     date not null default current_date,
  ends_on       date check (ends_on is null or ends_on >= starts_on),
  renewal       text not null default 'manual' check (renewal in ('auto', 'manual', 'none')),
  value_cents   bigint check (value_cents is null or value_cents between 0 and 100000000000),
  billing       text not null default 'monthly' check (billing in ('monthly', 'annual', 'once')),
  support_hours text check (support_hours is null or char_length(support_hours) <= 80),
  -- Minutes per priority that override the workspace SLA while current, e.g. {"immediate": 30, "urgent": 120}.
  sla_minutes   jsonb not null default '{}'::jsonb check (jsonb_typeof(sla_minutes) = 'object'),
  notes         text not null default '' check (char_length(notes) <= 2000),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  archived_at   timestamptz,
  foreign key (client_id, org_id) references public.clients (id, org_id) on delete cascade
);
create index client_contracts_client on public.client_contracts (client_id);
alter table public.client_contracts enable row level security;
revoke all on public.client_contracts from anon, authenticated;
grant select on public.client_contracts to authenticated;
grant insert (org_id, client_id, name, starts_on, ends_on, renewal, value_cents, billing, support_hours, sla_minutes, notes) on public.client_contracts to authenticated;
grant update (name, starts_on, ends_on, renewal, value_cents, billing, support_hours, sla_minutes, notes, archived_at) on public.client_contracts to authenticated;

create policy "Admins and granted support see contracts" on public.client_contracts for select to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));
create policy "Admins add contracts" on public.client_contracts for insert to authenticated
  with check (private.has_role(org_id, 'admin'));
create policy "Admins change contracts" on public.client_contracts for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

-- Keep only known priorities, with sane minutes (5 minutes to 30 days).
create function private.prepare_contract()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.sla_minutes := coalesce((
    select jsonb_object_agg(k, (v #>> '{}')::int)
    from jsonb_each(new.sla_minutes) as e(k, v)
    where k in ('immediate', 'urgent', 'high', 'medium', 'low')
      and jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 5 and 43200
  ), '{}'::jsonb);
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end;
$$;
create trigger client_contracts_prepare before insert or update on public.client_contracts for each row execute function private.prepare_contract();

-- The contract in force for a client today (latest start wins).
create function private.current_contract(_client uuid)
returns public.client_contracts
language sql stable security definer set search_path = ''
as $$
  select c.* from public.client_contracts c
  where c.client_id = _client and c.archived_at is null
    and c.starts_on <= current_date and (c.ends_on is null or c.ends_on >= current_date)
  order by c.starts_on desc, c.created_at desc
  limit 1;
$$;
revoke all on function private.current_contract(uuid) from public;

-- A ticket's SLA minutes: the client's contract if it sets them, else the workspace.
create function private.ticket_sla_minutes(_org uuid, _client uuid, _priority text)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select (c.sla_minutes ->> _priority)::int from private.current_contract(_client) c where _client is not null),
    private.sla_minutes(_org, _priority)
  );
$$;
revoke all on function private.ticket_sla_minutes(uuid, uuid, text) from public;
grant execute on function private.ticket_sla_minutes(uuid, uuid, text) to authenticated;

-- What everyone may know about a client's service: no money.
create function public.client_service_terms(_org uuid)
returns table (client_id uuid, contract text, starts_on date, ends_on date, renewal text, support_hours text, sla_minutes jsonb)
language sql stable security definer set search_path = ''
as $$
  select cl.id, c.name, c.starts_on, c.ends_on, c.renewal, c.support_hours, c.sla_minutes
  from public.clients cl
  cross join lateral private.current_contract(cl.id) c
  where cl.org_id = _org and c.id is not null
    and (private.is_member(_org) or private.has_support_access(_org));
$$;
revoke all on function public.client_service_terms(uuid) from public, anon;
grant execute on function public.client_service_terms(uuid) to authenticated;

-- ── Equipment at each site ──────────────────────────────────
create table public.site_assets (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  site_id         uuid not null,
  client_id       uuid,
  name            text not null check (char_length(btrim(name)) between 2 and 120),
  kind            text not null default 'other' check (kind in ('phone', 'line', 'network', 'wifi', 'server', 'security', 'printer', 'av', 'computer', 'other')),
  make_model      text check (make_model is null or char_length(make_model) <= 120),
  serial          text check (serial is null or char_length(serial) <= 80),
  installed_on    date,
  warranty_until  date,
  last_service_on date,
  health          text not null default 'ok' check (health in ('ok', 'watch', 'fault')),
  notes           text not null default '' check (char_length(notes) <= 1000),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz,
  unique (id, org_id),
  foreign key (site_id, org_id) references public.client_sites (id, org_id) on delete cascade
);
create index site_assets_site on public.site_assets (site_id);
alter table public.site_assets enable row level security;
revoke all on public.site_assets from anon, authenticated;
grant select on public.site_assets to authenticated;
grant insert (org_id, site_id, name, kind, make_model, serial, installed_on, warranty_until, last_service_on, health, notes) on public.site_assets to authenticated;
grant update (name, kind, make_model, serial, installed_on, warranty_until, last_service_on, health, notes, archived_at) on public.site_assets to authenticated;

create policy "Members and granted support see equipment" on public.site_assets for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members add equipment" on public.site_assets for insert to authenticated
  with check (private.is_member(org_id) and archived_at is null);
create policy "Members update equipment" on public.site_assets for update to authenticated
  using (private.is_member(org_id)) with check (private.is_member(org_id));

create function private.prepare_asset()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at and auth.uid() is not null and not private.has_role(old.org_id, 'admin') then
    raise exception 'Only admins remove equipment.' using errcode = '42501';
  end if;
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.serial := nullif(btrim(coalesce(new.serial, '')), '');
  new.make_model := nullif(btrim(coalesce(new.make_model, '')), '');
  select s.client_id into new.client_id from public.client_sites s where s.id = new.site_id;
  new.updated_at := now();
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end;
$$;
create trigger site_assets_prepare before insert or update on public.site_assets for each row execute function private.prepare_asset();

-- ── Tickets name the equipment ──────────────────────────────
alter table public.tickets
  add column asset_id uuid,
  add foreign key (asset_id, org_id) references public.site_assets (id, org_id);
create index tickets_asset on public.tickets (asset_id);
grant insert (asset_id) on public.tickets to authenticated;
grant update (asset_id) on public.tickets to authenticated;

create function private.link_ticket_asset()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  a public.site_assets;
begin
  if new.asset_id is null then return new; end if;
  -- The client or site changed and the equipment didn't: it doesn't come along.
  if tg_op = 'UPDATE' and new.asset_id is not distinct from old.asset_id
     and (new.client_id is distinct from old.client_id or (new.site_id is distinct from old.site_id and new.site_id is not null)) then
    new.asset_id := null;
    return new;
  end if;
  select * into a from public.site_assets where id = new.asset_id and org_id = new.org_id;
  if a.id is null then
    raise exception 'That equipment isn''t in this workspace.' using errcode = '23503';
  end if;
  if new.client_id is not null and a.client_id is distinct from new.client_id then
    raise exception 'That equipment belongs to another client.' using errcode = '23514';
  end if;
  if new.site_id is not null and a.site_id is distinct from new.site_id then
    raise exception 'That equipment is at another site.' using errcode = '23514';
  end if;
  if new.client_id is null then
    new.client_id := a.client_id;
    new.client := (select name from public.clients where id = a.client_id);
  end if;
  if new.site_id is null then
    new.site_id := a.site_id;
    new.site := (select name from public.client_sites where id = a.site_id);
  end if;
  return new;
end;
$$;
-- Runs after tickets_link_client (triggers fire in name order).
create trigger tickets_link_client_asset before insert or update of asset_id, client_id, site_id on public.tickets
  for each row execute function private.link_ticket_asset();

-- ── The client's SLA, when logging and re-prioritising ──────
create or replace function private.prepare_ticket()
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
  new.sla_due_at := now() + make_interval(mins => private.ticket_sla_minutes(new.org_id, new.client_id, new.priority));
  new.sla_paused_at := null;
  new.closed_at := null;
  new.sla_met := null;
  new.title := btrim(new.title);
  return new;
end;
$$;

-- The guard as before (20261129090000), with the client's SLA on a priority change.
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

  if waiting then
    new.waiting_since := case when moved then now() else old.waiting_since end;
  else
    new.waiting_on := null;
    new.waiting_ref := null;
    new.waiting_since := null;
  end if;

  if new.status = 'third_party' and old.status <> 'third_party' then
    new.sla_paused_at := now();
  elsif old.status = 'third_party' and new.status <> 'third_party' and old.sla_paused_at is not null then
    new.sla_due_at := new.sla_due_at + (now() - old.sla_paused_at);
    new.sla_paused_total := old.sla_paused_total + (now() - old.sla_paused_at);
    new.sla_paused_at := null;
  end if;

  if new.priority is distinct from old.priority and old.closed_at is null then
    new.sla_due_at := old.created_at + make_interval(mins => private.ticket_sla_minutes(old.org_id, new.client_id, new.priority)) + new.sla_paused_total;
  end if;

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

alter publication supabase_realtime add table public.client_activities, public.client_contracts, public.site_assets;
