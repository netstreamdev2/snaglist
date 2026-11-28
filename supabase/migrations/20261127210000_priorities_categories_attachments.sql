-- ─────────────────────────────────────────────────────────────
-- Tickets, the way Netstream already works:
--   • Five priorities: Low, Medium, High, Urgent, Immediate (was P1–P3).
--     Old tickets map P1 → Urgent (4h), P2 → High (8h), P3 → Medium (24h),
--     so no SLA changes.
--   • SLA times per workspace (sla_policies), defaults Immediate 1h,
--     Urgent 4h, High 8h, Medium 24h, Low 72h. Admins can change them.
--   • Categories per workspace (ticket_categories), seeded with the six
--     from Netstream's current system.
--   • Photos and voice notes on tickets: private Storage bucket, files
--     under <org>/<ticket>/…, readable by that workspace (and support
--     with live access), uploaded by members as themselves.
-- ─────────────────────────────────────────────────────────────

-- ── SLA policies ─────────────────────────────────────────────
create table public.sla_policies (
  org_id   uuid not null references public.organizations (id) on delete cascade,
  priority text not null check (priority in ('low', 'medium', 'high', 'urgent', 'immediate')),
  minutes  integer not null check (minutes between 15 and 43200),
  primary key (org_id, priority)
);
alter table public.sla_policies enable row level security;
revoke all on public.sla_policies from anon, authenticated;
grant select on public.sla_policies to authenticated;
grant update (minutes) on public.sla_policies to authenticated;
create policy "Members see their SLA times" on public.sla_policies for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Admins set SLA times" on public.sla_policies for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

create function private.sla_minutes(_org uuid, _priority text)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select p.minutes from public.sla_policies p where p.org_id = _org and p.priority = _priority),
    case _priority when 'immediate' then 60 when 'urgent' then 240 when 'high' then 480 when 'medium' then 1440 else 4320 end
  );
$$;
revoke all on function private.sla_minutes(uuid, text) from public;
grant execute on function private.sla_minutes(uuid, text) to authenticated;

-- ── Categories ───────────────────────────────────────────────
create table public.ticket_categories (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  created_at timestamptz not null default now(),
  primary key (org_id, name)
);
alter table public.ticket_categories enable row level security;
revoke all on public.ticket_categories from anon, authenticated;
grant select, insert (org_id, name), delete on public.ticket_categories to authenticated;
create policy "Members see categories" on public.ticket_categories for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Admins add categories" on public.ticket_categories for insert to authenticated
  with check (private.has_role(org_id, 'admin'));
create policy "Admins remove unused categories" on public.ticket_categories for delete to authenticated
  using (private.has_role(org_id, 'admin'));

-- Every workspace starts with the same SLA times and categories.
create function private.default_ticket_setup(_org uuid)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.sla_policies (org_id, priority, minutes)
  values (_org, 'immediate', 60), (_org, 'urgent', 240), (_org, 'high', 480), (_org, 'medium', 1440), (_org, 'low', 4320)
  on conflict do nothing;
  insert into public.ticket_categories (org_id, name)
  select _org, c from unnest(array['Change Management', 'Follow up', 'Incident', 'Installation', 'Preventative Maintenance', 'Problem']) as c
  on conflict do nothing;
$$;
create function private.new_org_ticket_setup()
returns trigger
language plpgsql security definer set search_path = ''
as $$ begin perform private.default_ticket_setup(new.id); return new; end; $$;
create trigger organizations_ticket_setup after insert on public.organizations for each row execute function private.new_org_ticket_setup();
select private.default_ticket_setup(id) from public.organizations;
revoke all on function private.default_ticket_setup(uuid), private.new_org_ticket_setup() from public;

-- ── Tickets: five priorities, a category ─────────────────────
alter table public.tickets drop constraint tickets_priority_check;
alter table public.tickets alter column priority drop default;
alter table public.tickets alter column priority type text using (case priority when 1 then 'urgent' when 2 then 'high' else 'medium' end);
alter table public.tickets alter column priority set default 'medium';
alter table public.tickets add constraint tickets_priority_check check (priority in ('low', 'medium', 'high', 'urgent', 'immediate'));

alter table public.tickets add column category text;
update public.tickets set category = case desk when 'support' then 'Incident' when 'field' then 'Installation' else 'Problem' end;
alter table public.tickets add constraint tickets_category_on_list foreign key (org_id, category) references public.ticket_categories (org_id, name) on update cascade;
grant insert (category) on public.tickets to authenticated;
grant update (category) on public.tickets to authenticated;

-- Old history entries spoke in numbers; keep them readable.
update public.ticket_events
set detail = detail
  || case when detail ? 'priority' then jsonb_build_object('priority', case detail->>'priority' when '1' then 'urgent' when '2' then 'high' when '3' then 'medium' else detail->>'priority' end) else '{}'::jsonb end
  || case when kind = 'priority' then jsonb_build_object(
       'from', case detail->>'from' when '1' then 'urgent' when '2' then 'high' when '3' then 'medium' else detail->>'from' end,
       'to',   case detail->>'to'   when '1' then 'urgent' when '2' then 'high' when '3' then 'medium' else detail->>'to' end) else '{}'::jsonb end;

-- The SLA clock now comes from the workspace's policy.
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
  new.sla_due_at := now() + make_interval(mins => private.sla_minutes(new.org_id, new.priority));
  new.sla_paused_at := null;
  new.closed_at := null;
  new.sla_met := null;
  new.title := btrim(new.title);
  return new;
end;
$$;

create or replace function private.guard_ticket()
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
    if new.desk is distinct from old.desk or new.priority is distinct from old.priority or new.category is distinct from old.category then
      raise exception 'Only admins change the desk, category or priority.' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and old.assignee is distinct from me then
      raise exception 'Only the person on the ticket (or an admin) moves its status.' using errcode = '42501';
    end if;
  end if;
  if new.assignee is not null and new.assignee is distinct from old.assignee
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.assignee) then
    raise exception 'That person isn''t in this workspace.' using errcode = '23514';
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
drop function private.sla_hours(smallint);

-- ── Photos and voice notes ───────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-files', 'ticket-files', false, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm', 'audio/3gpp'])
on conflict (id) do nothing;

-- <org>/<ticket>/<file>: the first two folders, as ids (null if malformed).
create function private.path_part(_name text, _i integer)
returns uuid
language sql immutable set search_path = ''
as $$
  select case when split_part(_name, '/', _i) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(_name, '/', _i)::uuid end;
$$;
create function private.ticket_in_org(_ticket uuid, _org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.tickets t where t.id = _ticket and t.org_id = _org); $$;
revoke all on function private.path_part(text, integer), private.ticket_in_org(uuid, uuid) from public;
grant execute on function private.path_part(text, integer), private.ticket_in_org(uuid, uuid) to authenticated;

create policy "Ticket files: workspace (and support with access) read"
  on storage.objects for select to authenticated
  using (bucket_id = 'ticket-files' and (private.is_member(private.path_part(name, 1)) or private.has_support_access(private.path_part(name, 1))));
create policy "Ticket files: members upload to their own workspace's tickets"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-files' and private.is_member(private.path_part(name, 1)) and private.ticket_in_org(private.path_part(name, 2), private.path_part(name, 1)));
-- No update or delete: files stay with the ticket.

create table public.ticket_attachments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  ticket_id   uuid not null references public.tickets (id) on delete cascade,
  kind        text not null check (kind in ('photo', 'voice')),
  path        text not null unique,
  duration_ms integer check (duration_ms is null or duration_ms between 0 and 600000),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index ticket_attachments_ticket on public.ticket_attachments (ticket_id, created_at);
alter table public.ticket_attachments enable row level security;
revoke all on public.ticket_attachments from anon, authenticated;
grant select on public.ticket_attachments to authenticated;
grant insert (org_id, ticket_id, kind, path, duration_ms) on public.ticket_attachments to authenticated;
create policy "Members and granted support see attachments" on public.ticket_attachments for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members attach to their own workspace's tickets" on public.ticket_attachments for insert to authenticated
  with check (
    private.is_member(org_id) and created_by = (select auth.uid())
    and private.ticket_in_org(ticket_id, org_id)
    and path like org_id::text || '/' || ticket_id::text || '/%'
  );

create function private.prepare_attachment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;
create trigger ticket_attachments_prepare before insert on public.ticket_attachments for each row execute function private.prepare_attachment();

create function private.record_attachment_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  select new.org_id, new.ticket_id, new.created_by, 'attachment',
         jsonb_build_object('number', t.number, 'title', t.title, 'what', new.kind)
  from public.tickets t where t.id = new.ticket_id;
  return new;
end;
$$;
create trigger ticket_attachments_history after insert on public.ticket_attachments for each row execute function private.record_attachment_event();
revoke all on function private.prepare_attachment(), private.record_attachment_event() from public;

alter publication supabase_realtime add table public.ticket_attachments;
