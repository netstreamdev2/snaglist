-- ─────────────────────────────────────────────────────────────
-- Email notifications and SLA warnings (2026-11-28).
--
--   • SLA warnings: private.scan_sla() marks open, unpaused tickets that
--     are about to breach (the last hour, or the last quarter of a shorter
--     SLA) and ones that have just breached (within six hours), once per
--     due time, as ticket_events 'sla_risk' / 'sla_breached'. The phone and
--     the console alert on those events like any other. It runs every
--     minute with pg_cron when the database has it, and on every email run.
--   • Email: a trigger on ticket_events queues emails in email_outbox for
--     the right people, by their settings (notification_settings):
--       assigned      → the people put on the ticket (emailAssigned)
--       created       → admins, and anyone who asked (emailNew)
--       sla_risk      → the ticket's team, else its admins (emailSla)
--       sla_breached  → the team and the admins (emailSla)
--     The Snaglist server sends them (Resend), through email_claim /
--     email_done, which need a dispatch key whose hash lives in
--     private.dispatch_keys (set outside the repo). Nothing else, not even
--     a signed-in admin, can read the queue or anyone's email address.
-- ─────────────────────────────────────────────────────────────

-- ── Settings: the new switches ──────────────────────────────
create or replace function public.save_notification_settings(_settings jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  allowed text[] := array['ticketAssigned', 'ticketUpdates', 'ticketNew', 'slaAlerts', 'chatDm', 'chatMention', 'chatAll', 'support', 'popup', 'emailAssigned', 'emailNew', 'emailSla'];
  clean jsonb := '{}'::jsonb;
  k text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if jsonb_typeof(_settings) <> 'object' then
    raise exception 'Settings must be a list of switches.' using errcode = '22023';
  end if;
  foreach k in array allowed loop
    if jsonb_typeof(_settings -> k) = 'boolean' then
      clean := clean || jsonb_build_object(k, _settings -> k);
    end if;
  end loop;
  insert into public.notification_settings (user_id, settings, updated_at)
  values (auth.uid(), clean, now())
  on conflict (user_id) do update set settings = public.notification_settings.settings || excluded.settings, updated_at = now();
  return (select s.settings from public.notification_settings s where s.user_id = auth.uid());
end;
$$;

-- What someone wants, with the app's default when they haven't chosen.
create function private.wants(_user uuid, _key text, _default boolean)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (s.settings ->> _key)::boolean from public.notification_settings s where s.user_id = _user), _default);
$$;

-- ── SLA warnings ─────────────────────────────────────────────
create table public.sla_alerts (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  kind      text not null check (kind in ('risk', 'breached')),
  due_at    timestamptz not null,
  at        timestamptz not null default now(),
  primary key (ticket_id, kind, due_at)
);
alter table public.sla_alerts enable row level security;
revoke all on public.sla_alerts from anon, authenticated;

create function private.scan_sla()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  with due as (
    select t.id, t.org_id, t.number, t.title, t.sla_due_at,
           case
             when now() >= t.sla_due_at and now() - t.sla_due_at < interval '6 hours' then 'breached'
             when now() < t.sla_due_at and now() >= t.sla_due_at - least(interval '60 minutes', (t.sla_due_at - t.created_at) * 0.25) then 'risk'
           end as kind
    from public.tickets t
    where t.status <> 'done' and t.closed_at is null and t.sla_paused_at is null
  ), fresh as (
    insert into public.sla_alerts (ticket_id, kind, due_at)
    select d.id, d.kind, d.sla_due_at from due d where d.kind is not null
    on conflict do nothing
    returning ticket_id, kind
  )
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  select d.org_id, d.id, null, 'sla_' || f.kind, jsonb_build_object('number', d.number, 'title', d.title, 'due', d.sla_due_at)
  from fresh f join due d on d.id = f.ticket_id;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ── The email queue ──────────────────────────────────────────
create table public.email_outbox (
  id         bigint generated always as identity primary key,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('assigned', 'created', 'sla_risk', 'sla_breached')),
  ticket_id  uuid not null references public.tickets (id) on delete cascade,
  actor      uuid references auth.users (id) on delete set null,
  status     text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts   integer not null default 0,
  error      text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at    timestamptz
);
create index email_outbox_waiting on public.email_outbox (id) where status in ('pending', 'sending', 'failed');
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

create function private.queue_emails()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind = 'assigned' then
    insert into public.email_outbox (org_id, user_id, kind, ticket_id, actor)
    select new.org_id, a.id, 'assigned', new.ticket_id, new.actor
    from (select distinct (jsonb_array_elements_text(coalesce(new.detail -> 'added', '[]'::jsonb)))::uuid as id) a
    where a.id is distinct from new.actor
      and exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = a.id)
      and private.wants(a.id, 'emailAssigned', true);
  elsif new.kind = 'created' then
    insert into public.email_outbox (org_id, user_id, kind, ticket_id, actor)
    select new.org_id, m.user_id, 'created', new.ticket_id, new.actor
    from public.memberships m
    where m.org_id = new.org_id and m.user_id is distinct from new.actor
      and private.wants(m.user_id, 'emailNew', m.role = 'admin');
  elsif new.kind in ('sla_risk', 'sla_breached') then
    insert into public.email_outbox (org_id, user_id, kind, ticket_id, actor)
    select new.org_id, r.user_id, new.kind, new.ticket_id, null
    from (
      select a.user_id from public.ticket_assignees a where a.ticket_id = new.ticket_id
      union
      select m.user_id from public.memberships m
      where m.org_id = new.org_id and m.role = 'admin'
        and (new.kind = 'sla_breached' or not exists (select 1 from public.ticket_assignees a2 where a2.ticket_id = new.ticket_id))
    ) r
    where private.wants(r.user_id, 'emailSla', true);
  end if;
  return null;
end;
$$;
create trigger ticket_events_queue_emails after insert on public.ticket_events for each row execute function private.queue_emails();

-- ── The sender's door: only with the dispatch key ────────────
create table private.dispatch_keys (
  hash       text primary key,
  label      text,
  created_at timestamptz not null default now()
);

create function private.dispatch_ok(_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select _key is not null and length(_key) >= 32
     and exists (select 1 from private.dispatch_keys k where k.hash = encode(sha256(convert_to(_key, 'UTF8')), 'hex'));
$$;

-- Run the SLA check (for databases without pg_cron, and to be quick).
create function public.email_scan(_key text)
returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.dispatch_ok(_key) then raise exception 'Not allowed.' using errcode = '42501'; end if;
  return private.scan_sla();
end;
$$;

-- Take the next emails to send, with everything needed to write them.
create function public.email_claim(_key text, _limit integer default 25)
returns table (id bigint, kind text, to_email text, to_name text, to_id uuid, org_name text, actor_id uuid, actor_name text, ticket jsonb)
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.dispatch_ok(_key) then raise exception 'Not allowed.' using errcode = '42501'; end if;
  return query
  with picked as (
    select o.id from public.email_outbox o
    where o.status = 'pending'
       or (o.status = 'failed' and o.attempts < 3)
       or (o.status = 'sending' and o.claimed_at < now() - interval '10 minutes' and o.attempts < 3)
    order by o.id
    limit greatest(1, least(_limit, 100))
    for update skip locked
  ), took as (
    update public.email_outbox o set status = 'sending', attempts = o.attempts + 1, claimed_at = now()
    from picked where o.id = picked.id
    returning o.*
  )
  select took.id, took.kind, u.email::text, coalesce(p.full_name, split_part(u.email, '@', 1)), took.user_id, org.name,
         took.actor, ap.full_name,
         jsonb_build_object(
           'id', t.id, 'number', t.number, 'title', t.title, 'details', t.details, 'desk', t.desk, 'priority', t.priority,
           'category', t.category, 'status', t.status, 'client', t.client, 'site', t.site,
           'due', t.sla_due_at, 'paused', t.sla_paused_at, 'created', t.created_at,
           'team', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', coalesce(pp.full_name, 'Someone'), 'lead', a.is_lead) order by a.is_lead desc)
                             from public.ticket_assignees a left join public.profiles pp on pp.id = a.user_id where a.ticket_id = t.id), '[]'::jsonb)
         )
  from took
  join auth.users u on u.id = took.user_id
  left join public.profiles p on p.id = took.user_id
  join public.organizations org on org.id = took.org_id
  join public.tickets t on t.id = took.ticket_id
  left join public.profiles ap on ap.id = took.actor;
end;
$$;

create function public.email_done(_key text, _id bigint, _ok boolean, _error text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.dispatch_ok(_key) then raise exception 'Not allowed.' using errcode = '42501'; end if;
  update public.email_outbox
  set status = case when _ok then 'sent' else 'failed' end,
      sent_at = case when _ok then now() else sent_at end,
      error = case when _ok then null else left(_error, 500) end
  where id = _id;
end;
$$;

revoke all on function private.wants(uuid, text, boolean), private.scan_sla(), private.queue_emails(), private.dispatch_ok(text) from public;
revoke all on function public.email_scan(text), public.email_claim(text, integer), public.email_done(text, bigint, boolean, text) from public;
grant execute on function public.email_scan(text), public.email_claim(text, integer), public.email_done(text, bigint, boolean, text) to anon, authenticated;

-- Every minute, if pg_cron is there (best effort: the email run does it too).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('snaglist-sla-scan', '* * * * *', 'select private.scan_sla()');
exception when others then
  raise notice 'pg_cron is not available here (%); the SLA check runs with each email run instead.', sqlerrm;
end $$;
