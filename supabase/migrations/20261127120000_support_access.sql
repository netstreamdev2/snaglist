-- ─────────────────────────────────────────────────────────────
-- Support access: the customer holds the key.
--
-- • By default a platform super admin sees each workspace's account
--   only: its name and plan, how many people, and who its admins are.
-- • To look inside, a workspace admin grants Snaglist support access
--   for a set time (at most 7 days), with a reason, and chooses whether
--   chat is included. They can end it at any moment; it also expires.
-- • Every support visit is written to the workspace's own audit log.
-- • Platform super admins can never grant, extend or un-end access.
-- ─────────────────────────────────────────────────────────────

create table public.support_grants (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  granted_by   uuid references auth.users (id) on delete set null default auth.uid(),
  reason       text not null check (char_length(btrim(reason)) between 3 and 200),
  include_chat boolean not null default false,
  starts_at    timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  revoked_by   uuid references auth.users (id) on delete set null,
  check (expires_at > starts_at and expires_at <= starts_at + interval '7 days 1 minute'),
  check ((revoked_at is null) = (revoked_by is null))
);
create index support_grants_org on public.support_grants (org_id, expires_at desc);
alter table public.support_grants enable row level security;
revoke all on public.support_grants from anon, authenticated;
grant select, insert on public.support_grants to authenticated;
grant update (revoked_at, revoked_by) on public.support_grants to authenticated;

-- Is there live access for this workspace, and is the caller a platform super admin?
create function private.has_support_access(_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin() and exists (
    select 1 from public.support_grants g
    where g.org_id = _org and g.revoked_at is null and now() >= g.starts_at and now() < g.expires_at
  );
$$;

-- Platform super admins may see a person if they're a workspace admin (the account contact)
-- or if they belong to a workspace that has granted support access.
create function private.platform_can_see_person(_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin() and exists (
    select 1 from public.memberships m
    where m.user_id = _user and (m.role = 'admin' or private.has_support_access(m.org_id))
  );
$$;

-- A brand-new workspace has nobody in it yet; platform admins may invite its first admin.
create function private.workspace_is_empty(_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.memberships where org_id = _org);
$$;

revoke all on function private.has_support_access(uuid), private.platform_can_see_person(uuid), private.workspace_is_empty(uuid) from public;
grant execute on function private.has_support_access(uuid), private.platform_can_see_person(uuid), private.workspace_is_empty(uuid) to authenticated;

-- ── Grants: admins of the workspace grant and end; platform admins only see ──
create policy "Admins and platform admins see grants"
  on public.support_grants for select to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins grant access, as themselves"
  on public.support_grants for insert to authenticated
  with check (private.has_role(org_id, 'admin') and granted_by = (select auth.uid()) and revoked_at is null and starts_at <= now() + interval '1 minute');

create policy "Admins end live access, as themselves"
  on public.support_grants for update to authenticated
  using (private.has_role(org_id, 'admin') and revoked_at is null)
  with check (private.has_role(org_id, 'admin') and revoked_at is not null and revoked_by = (select auth.uid()));

-- A new grant replaces any live one, so there is only ever one.
create function private.one_live_grant()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.support_grants
  set revoked_at = now(), revoked_by = new.granted_by
  where org_id = new.org_id and revoked_at is null and expires_at > now();
  return new;
end;
$$;
create trigger support_grants_one_live before insert on public.support_grants for each row execute function private.one_live_grant();

-- Grants and endings go in the workspace's audit log.
create function private.audit_support_grant()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, new.granted_by, 'support.granted', jsonb_build_object('until', new.expires_at, 'reason', new.reason, 'include_chat', new.include_chat));
  elsif new.revoked_at is not null and old.revoked_at is null then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, new.revoked_by, 'support.ended', jsonb_build_object('reason', new.reason));
  end if;
  return new;
end;
$$;
create trigger support_grants_audit after insert or update on public.support_grants for each row execute function private.audit_support_grant();

-- ── Platform admins: account level by default, inside only with access ──
drop policy "See yourself, your teammates, or everyone if platform admin" on public.profiles;
create policy "See yourself, your teammates, and account contacts"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace_with(id) or private.platform_can_see_person(id));

drop policy "Members see their team" on public.memberships;
create policy "Members see their team; platform sees admins, or everyone with access"
  on public.memberships for select to authenticated
  using (private.is_member(org_id) or (private.is_platform_admin() and role = 'admin') or private.has_support_access(org_id));

drop policy "Admins add members" on public.memberships;
drop policy "Admins change members" on public.memberships;
drop policy "Admins remove members" on public.memberships;
create policy "Admins add members" on public.memberships for insert to authenticated
  with check (private.has_role(org_id, 'admin') or private.has_support_access(org_id));
create policy "Admins change members" on public.memberships for update to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id))
  with check (private.has_role(org_id, 'admin') or private.has_support_access(org_id));
create policy "Admins remove members" on public.memberships for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));

drop policy "Members see their workspace's titles" on public.job_titles;
drop policy "Admins add titles" on public.job_titles;
drop policy "Admins remove unused titles" on public.job_titles;
create policy "Members see their workspace's titles" on public.job_titles for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id) or (private.is_platform_admin() and private.workspace_is_empty(org_id)));
create policy "Admins add titles" on public.job_titles for insert to authenticated
  with check (private.has_role(org_id, 'admin') or private.has_support_access(org_id) or (private.is_platform_admin() and private.workspace_is_empty(org_id)));
create policy "Admins remove unused titles" on public.job_titles for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));

drop policy "Admins see invitations" on public.invitations;
drop policy "Admins invite, as themselves" on public.invitations;
drop policy "Admins withdraw invitations" on public.invitations;
create policy "Admins see invitations" on public.invitations for select to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id) or (private.is_platform_admin() and private.workspace_is_empty(org_id)));
create policy "Admins invite, as themselves" on public.invitations for insert to authenticated
  with check (
    (private.has_role(org_id, 'admin') or private.has_support_access(org_id) or (private.is_platform_admin() and private.workspace_is_empty(org_id)))
    and invited_by = (select auth.uid()) and accepted_at is null
  );
create policy "Admins withdraw invitations" on public.invitations for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));

drop policy "Admins read their workspace's audit log" on public.audit_events;
create policy "Admins read their workspace's audit log" on public.audit_events for select to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));

drop policy "Admins rename their workspace" on public.organizations;
create policy "Admins rename their workspace" on public.organizations for update to authenticated
  using (private.has_role(id, 'admin') or private.has_support_access(id))
  with check (private.has_role(id, 'admin') or private.has_support_access(id));

-- ── Counts without contents, for the platform overview ──
create function public.workspace_summaries()
returns table (org_id uuid, people bigint, admins bigint, invites_open bigint)
language sql stable security definer set search_path = ''
as $$
  select o.id,
         (select count(*) from public.memberships m where m.org_id = o.id),
         (select count(*) from public.memberships m where m.org_id = o.id and m.role = 'admin'),
         (select count(*) from public.invitations i where i.org_id = o.id and i.accepted_at is null and i.expires_at > now())
  from public.organizations o
  where private.is_platform_admin();
$$;
revoke all on function public.workspace_summaries() from public, anon;
grant execute on function public.workspace_summaries() to authenticated;

-- ── Log a support visit into the workspace's own audit log ──
create function public.log_support_view(_org uuid, _what text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_support_access(_org) then
    raise exception 'No support access to this workspace.' using errcode = '42501';
  end if;
  insert into public.audit_events (org_id, actor, action, detail)
  values (_org, auth.uid(), 'support.viewed', jsonb_build_object('what', left(coalesce(_what, ''), 80)));
end;
$$;
revoke all on function public.log_support_view(uuid, text) from public, anon;
grant execute on function public.log_support_view(uuid, text) to authenticated;
