-- The "about to breach" window: the last quarter of the SLA, but never less than
-- 15 minutes or more than an hour (a 1-hour SLA warns at 15 minutes left; 4 hours
-- and longer at an hour left). Otherwise the same as 20261128140000.
create or replace function private.scan_sla()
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
             when now() < t.sla_due_at
              and now() >= t.sla_due_at - least(interval '60 minutes', greatest(interval '15 minutes', (t.sla_due_at - t.created_at) * 0.25)) then 'risk'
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
revoke all on function private.scan_sla() from public;
