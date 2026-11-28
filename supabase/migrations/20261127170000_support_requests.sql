-- ─────────────────────────────────────────────────────────────
-- Support access, the whole flow:
--   1. Snaglist support asks a workspace for access (support_requests).
--   2. That workspace's admins approve (optionally shorter, or without
--      chat) or decline. Approving opens a normal support grant.
--   3. Support looks, read only. Every visit is logged.
--   4. It ends when the admins end it or the time runs out.
-- Also: support access becomes strictly read-only in the database.
-- Until now a live grant also let platform admins change members,
-- invitations, titles and the workspace name. It no longer does.
-- ─────────────────────────────────────────────────────────────

-- ── 1. Read-only support ─────────────────────────────────────
drop policy "Admins add members" on public.memberships;
drop policy "Admins change members" on public.memberships;
drop policy "Admins remove members" on public.memberships;
create policy "Admins add members" on public.memberships for insert to authenticated
  with check (private.has_role(org_id, 'admin'));
create policy "Admins change members" on public.memberships for update to authenticated
  using (private.has_role(org_id, 'admin'))
  with check (private.has_role(org_id, 'admin'));
create policy "Admins remove members" on public.memberships for delete to authenticated
  using (private.has_role(org_id, 'admin'));

-- A brand-new, empty workspace may still be set up by the platform (its first admin's invite and titles).
drop policy "Admins add titles" on public.job_titles;
drop policy "Admins remove unused titles" on public.job_titles;
create policy "Admins add titles" on public.job_titles for insert to authenticated
  with check (private.has_role(org_id, 'admin') or (private.is_platform_admin() and private.workspace_is_empty(org_id)));
create policy "Admins remove unused titles" on public.job_titles for delete to authenticated
  using (private.has_role(org_id, 'admin'));

drop policy "Admins invite, as themselves" on public.invitations;
drop policy "Admins withdraw invitations" on public.invitations;
create policy "Admins invite, as themselves" on public.invitations for insert to authenticated
  with check (
    (private.has_role(org_id, 'admin') or (private.is_platform_admin() and private.workspace_is_empty(org_id)))
    and invited_by = (select auth.uid()) and accepted_at is null
  );
create policy "Admins withdraw invitations" on public.invitations for delete to authenticated
  using (private.has_role(org_id, 'admin'));

drop policy "Admins rename their workspace" on public.organizations;
create policy "Admins rename their workspace" on public.organizations for update to authenticated
  using (private.has_role(id, 'admin'))
  with check (private.has_role(id, 'admin'));

-- ── 2. Requests ──────────────────────────────────────────────
create table public.support_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  requested_by   uuid references auth.users (id) on delete set null default auth.uid(),
  -- Workspace admins can't read platform staff profiles, so the name travels with the request.
  requester_name text not null default 'Snaglist support',
  reason         text not null check (char_length(btrim(reason)) between 3 and 200),
  hours          integer not null check (hours in (1, 8, 24, 72, 168)),
  include_chat   boolean not null default false,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '3 days',
  status         text not null default 'open' check (status in ('open', 'approved', 'declined', 'withdrawn', 'expired')),
  decided_by     uuid references auth.users (id) on delete set null,
  decided_at     timestamptz,
  grant_id       uuid references public.support_grants (id) on delete set null,
  check ((status = 'open') = (decided_at is null))
);
create unique index support_requests_one_open on public.support_requests (org_id) where status = 'open';
create index support_requests_org on public.support_requests (org_id, created_at desc);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;
grant select on public.support_requests to authenticated;
-- Only these columns can be written by a request; everything else is set by defaults and triggers.
grant insert (org_id, reason, hours, include_chat) on public.support_requests to authenticated;
-- No update or delete grant: answers go through the functions below.

create policy "Admins and platform admins see requests"
  on public.support_requests for select to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Platform admins ask for access"
  on public.support_requests for insert to authenticated
  with check (private.is_platform_admin() and requested_by = (select auth.uid()) and status = 'open');

-- Before a request goes in: name it, retire stale ones, and refuse if access is already open.
create function private.prepare_support_request()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.requested_by := auth.uid();
  new.requester_name := coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'Snaglist support');
  new.status := 'open';
  new.created_at := now();
  new.expires_at := now() + interval '3 days';
  new.decided_by := null;
  new.decided_at := null;
  new.grant_id := null;
  update public.support_requests
  set status = 'expired', decided_at = now()
  where org_id = new.org_id and status = 'open' and expires_at <= now();
  if exists (select 1 from public.support_grants g where g.org_id = new.org_id and g.revoked_at is null and now() < g.expires_at) then
    raise exception 'Support access is already open for this workspace.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger support_requests_prepare before insert on public.support_requests for each row execute function private.prepare_support_request();

-- Requests and their answers go in the workspace's audit log. (Approval shows as the grant itself.)
create function private.audit_support_request()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, new.requested_by, 'support.requested',
            jsonb_build_object('by', new.requester_name, 'reason', new.reason, 'hours', new.hours, 'include_chat', new.include_chat));
  elsif old.status = 'open' and new.status = 'declined' then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, new.decided_by, 'support.declined', jsonb_build_object('by_support', new.requester_name, 'reason', new.reason));
  elsif old.status = 'open' and new.status = 'withdrawn' then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, new.requested_by, 'support.withdrawn', jsonb_build_object('by', new.requester_name, 'reason', new.reason));
  end if;
  return new;
end;
$$;
create trigger support_requests_audit after insert or update on public.support_requests for each row execute function private.audit_support_request();

-- Any new grant answers the open request, whether it came from "Approve" or from "Grant support access".
create function private.grant_answers_request()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.support_requests
  set status = 'approved', decided_by = new.granted_by, decided_at = now(), grant_id = new.id
  where org_id = new.org_id and status = 'open';
  return new;
end;
$$;
create trigger support_grants_answer_request after insert on public.support_grants for each row execute function private.grant_answers_request();

revoke all on function private.prepare_support_request(), private.audit_support_request(), private.grant_answers_request() from public;

-- ── 3. Answers ───────────────────────────────────────────────
-- A workspace admin approves (optionally shorter, optionally without chat) or declines.
-- Approving can never widen the request: no longer than asked, no chat unless asked.
create function public.answer_support_request(_request uuid, _approve boolean, _hours integer default null, _include_chat boolean default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  r public.support_requests;
  h integer;
  g uuid;
begin
  select * into r from public.support_requests where id = _request for update;
  if r.id is null or not private.has_role(r.org_id, 'admin') then
    raise exception 'Only this workspace''s admins can answer support requests.' using errcode = '42501';
  end if;
  if r.status <> 'open' or r.expires_at <= now() then
    raise exception 'That request is no longer open.' using errcode = 'P0001';
  end if;

  if not _approve then
    update public.support_requests set status = 'declined', decided_by = auth.uid(), decided_at = now() where id = r.id;
    return null;
  end if;

  h := coalesce(_hours, r.hours);
  if h not in (1, 8, 24, 72, 168) or h > r.hours then
    raise exception 'Choose a time up to what support asked for.' using errcode = '22023';
  end if;
  insert into public.support_grants (org_id, granted_by, reason, include_chat, expires_at)
  values (r.org_id, auth.uid(), r.reason, r.include_chat and coalesce(_include_chat, r.include_chat), now() + make_interval(hours => h))
  returning id into g;
  return g;
end;
$$;
revoke all on function public.answer_support_request(uuid, boolean, integer, boolean) from public, anon;
grant execute on function public.answer_support_request(uuid, boolean, integer, boolean) to authenticated;

-- The person who asked can withdraw their own open request.
create function public.withdraw_support_request(_request uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.support_requests
  set status = 'withdrawn', decided_by = auth.uid(), decided_at = now()
  where id = _request and status = 'open' and requested_by = auth.uid() and private.is_platform_admin();
  if not found then
    raise exception 'That request is no longer open.' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.withdraw_support_request(uuid) from public, anon;
grant execute on function public.withdraw_support_request(uuid) to authenticated;

-- ── 4. Live updates ──────────────────────────────────────────
-- Realtime sends changes only to people whose select policy lets them see the row.
alter publication supabase_realtime add table public.support_grants, public.support_requests;
