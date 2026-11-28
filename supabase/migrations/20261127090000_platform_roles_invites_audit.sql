-- ─────────────────────────────────────────────────────────────
-- Roles, tightened.
--
-- • Platform super admins (the people who run Snaglist) sit above
--   every workspace. Granted only here in SQL, never through the API.
-- • Inside a workspace there are two roles: Admin and User.
--   Admins invite people, set Admin or User, and pick a job title.
-- • Job titles are a per-workspace list; a member's title must be on it.
-- • Invitations are accepted by the database itself, and only once the
--   invited email address has been confirmed.
-- • Every membership and invitation change lands in an audit log that
--   no one can edit or delete through the API.
-- • Updates are limited to the columns that are meant to change.
-- ─────────────────────────────────────────────────────────────

-- 1. Platform super admins ────────────────────────────────────
create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant select on public.platform_admins to authenticated;

create function private.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

-- You can see whether you are one; platform admins can see each other. No writes via the API.
create policy "See your own platform role"
  on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()) or private.is_platform_admin());

-- 2. Workspace roles are Admin and User ───────────────────────
update public.memberships set role = 'admin' where role = 'super_admin';
alter table public.memberships add constraint memberships_role_in_workspace check (role in ('user', 'admin'));

-- 3. Job titles ───────────────────────────────────────────────
create table public.job_titles (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  created_at timestamptz not null default now(),
  primary key (org_id, name)
);
alter table public.job_titles enable row level security;
revoke all on public.job_titles from anon;
revoke update on public.job_titles from authenticated;

insert into public.job_titles (org_id, name)
select o.id, t
from public.organizations o
cross join unnest(array['Operations director', 'Operations admin', 'Service desk lead', 'Support engineer', 'Field technician', 'Developer']) as t
on conflict do nothing;

insert into public.job_titles (org_id, name)
select distinct org_id, title from public.memberships where title is not null
on conflict do nothing;

alter table public.memberships
  add constraint memberships_title_on_list foreign key (org_id, title) references public.job_titles (org_id, name) on update cascade;

-- 4. Invitations ──────────────────────────────────────────────
create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  email       text not null check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        public.member_role not null default 'user' check (role in ('user', 'admin')),
  title       text not null,
  invited_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  foreign key (org_id, title) references public.job_titles (org_id, name) on update cascade
);
create unique index invitations_one_open_per_email on public.invitations (org_id, email) where accepted_at is null;
alter table public.invitations enable row level security;
revoke all on public.invitations from anon;
revoke update on public.invitations from authenticated;

-- 5. Audit log ────────────────────────────────────────────────
create table public.audit_events (
  id            bigint generated always as identity primary key,
  org_id        uuid references public.organizations (id) on delete cascade,
  actor         uuid references auth.users (id) on delete set null,
  action        text not null,
  subject_user  uuid references auth.users (id) on delete set null,
  subject_email text,
  detail        jsonb not null default '{}'::jsonb,
  at            timestamptz not null default now()
);
create index audit_events_org_at on public.audit_events (org_id, at desc);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;
grant select on public.audit_events to authenticated;

-- 6. Policies, rewritten for Admin / User / platform ──────────
drop policy "Members see their workspace" on public.organizations;
drop policy "Super admins edit their workspace" on public.organizations;
drop policy "See yourself and your teammates" on public.profiles;
drop policy "Members see their team" on public.memberships;
drop policy "Admins add users, super admins add anyone" on public.memberships;
drop policy "Admins edit users, super admins edit anyone" on public.memberships;
drop policy "Admins remove users, super admins remove anyone" on public.memberships;

create policy "Members and platform admins see a workspace"
  on public.organizations for select to authenticated
  using (private.is_member(id) or private.is_platform_admin());

create policy "Admins rename their workspace"
  on public.organizations for update to authenticated
  using (private.has_role(id, 'admin') or private.is_platform_admin())
  with check (private.has_role(id, 'admin') or private.is_platform_admin());

create policy "Platform admins create workspaces"
  on public.organizations for insert to authenticated
  with check (private.is_platform_admin());

create policy "See yourself, your teammates, or everyone if platform admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace_with(id) or private.is_platform_admin());

create policy "Members see their team"
  on public.memberships for select to authenticated
  using (private.is_member(org_id) or private.is_platform_admin());

create policy "Admins add members"
  on public.memberships for insert to authenticated
  with check (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins change members"
  on public.memberships for update to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin())
  with check (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins remove members"
  on public.memberships for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Members see their workspace's titles"
  on public.job_titles for select to authenticated
  using (private.is_member(org_id) or private.is_platform_admin());

create policy "Admins add titles"
  on public.job_titles for insert to authenticated
  with check (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins remove unused titles"
  on public.job_titles for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins see invitations"
  on public.invitations for select to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins invite, as themselves"
  on public.invitations for insert to authenticated
  with check ((private.has_role(org_id, 'admin') or private.is_platform_admin()) and invited_by = (select auth.uid()) and accepted_at is null);

create policy "Admins withdraw invitations"
  on public.invitations for delete to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

create policy "Admins read their workspace's audit log"
  on public.audit_events for select to authenticated
  using (private.has_role(org_id, 'admin') or private.is_platform_admin());

-- 7. Only the columns meant to change can change ──────────────
revoke update on public.organizations from authenticated;
grant update (name) on public.organizations to authenticated;
revoke update on public.memberships from authenticated;
grant update (role, title) on public.memberships to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- 8. Every workspace keeps at least one admin ─────────────────
create function private.keep_an_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and exists (select 1 from public.organizations o where o.id = old.org_id)
     and not exists (
       select 1 from public.memberships m
       where m.org_id = old.org_id and m.role = 'admin' and m.user_id <> old.user_id
     ) then
    raise exception 'A workspace needs at least one admin.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_keep_an_admin
  before update or delete on public.memberships
  for each row execute function private.keep_an_admin();

-- 9. Audit triggers (security definer: the API can't write the log directly) ─
create function private.audit_membership()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_events (org_id, actor, action, subject_user, detail)
    values (new.org_id, auth.uid(), 'member.added', new.user_id, jsonb_build_object('role', new.role, 'title', new.title));
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      insert into public.audit_events (org_id, actor, action, subject_user, detail)
      values (new.org_id, auth.uid(), 'member.role_changed', new.user_id, jsonb_build_object('from', old.role, 'to', new.role));
    end if;
    if new.title is distinct from old.title then
      insert into public.audit_events (org_id, actor, action, subject_user, detail)
      values (new.org_id, auth.uid(), 'member.title_changed', new.user_id, jsonb_build_object('from', old.title, 'to', new.title));
    end if;
  else
    if exists (select 1 from public.organizations o where o.id = old.org_id) then
      insert into public.audit_events (org_id, actor, action, subject_user, detail)
      values (old.org_id, auth.uid(), 'member.removed', old.user_id, jsonb_build_object('role', old.role, 'title', old.title));
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_audit
  after insert or update or delete on public.memberships
  for each row execute function private.audit_membership();

create function private.audit_invitation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_events (org_id, actor, action, subject_email, detail)
    values (new.org_id, auth.uid(), 'invite.sent', new.email, jsonb_build_object('role', new.role, 'title', new.title));
  elsif old.accepted_at is null and exists (select 1 from public.organizations o where o.id = old.org_id) then
    insert into public.audit_events (org_id, actor, action, subject_email, detail)
    values (old.org_id, auth.uid(), 'invite.withdrawn', old.email, '{}'::jsonb);
  end if;
  return coalesce(new, old);
end;
$$;

create trigger invitations_audit
  after insert or delete on public.invitations
  for each row execute function private.audit_invitation();

-- 10. Accept invitations, but only for a confirmed email ─────
create function private.accept_invitations()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email_confirmed_at is null or new.email is null then
    return new;
  end if;
  insert into public.memberships (org_id, user_id, role, title)
  select i.org_id, new.id, i.role, i.title
  from public.invitations i
  where i.email = lower(new.email) and i.accepted_at is null and i.expires_at > now()
  on conflict (org_id, user_id) do nothing;
  update public.invitations
  set accepted_at = now()
  where email = lower(new.email) and accepted_at is null and expires_at > now();
  return new;
end;
$$;

create trigger on_auth_user_confirmed_accept_invites
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.accept_invitations();
