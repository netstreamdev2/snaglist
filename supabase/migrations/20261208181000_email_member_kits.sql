-- Emails draw people in their own kit colours too (2026-12-08, after
-- 20261208180000_member_kits.sql): each claimed job's ticket carries the
-- workspace's kits (user id → index into KITS), which the sender hands to
-- kitFor(). Same function as before otherwise; the return shape is unchanged.

create or replace function public.email_claim(_key text, _limit integer default 25)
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
                             from public.ticket_assignees a left join public.profiles pp on pp.id = a.user_id where a.ticket_id = t.id), '[]'::jsonb),
           'kits', coalesce((select jsonb_object_agg(m.user_id, m.kit) from public.memberships m where m.org_id = took.org_id and m.kit is not null), '{}'::jsonb)
         )
  from took
  join auth.users u on u.id = took.user_id
  left join public.profiles p on p.id = took.user_id
  join public.organizations org on org.id = took.org_id
  join public.tickets t on t.id = took.ticket_id
  left join public.profiles ap on ap.id = took.actor;
end;
$$;
