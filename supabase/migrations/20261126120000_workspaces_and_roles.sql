-- ─────────────────────────────────────────────────────────────
-- Workspaces (tenants), people, and roles.
--
-- Roles inside a workspace, highest first: Super Admin → Admin → User.
-- A job title ("Developer", "Field technician") is a label on the
-- membership, not a role, so it never grants access by itself.
--
-- Every table has row-level security. Nobody sees a workspace they
-- don't belong to.
-- ─────────────────────────────────────────────────────────────

-- Declared lowest → highest so `role >= 'admin'` means "admin or above".
create type public.member_role as enum ('user', 'admin', 'super_admin');

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  slug       text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'),
  plan       text not null default 'business',
  created_at timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '' check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.member_role not null default 'user',
  title      text check (char_length(title) <= 80),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create index memberships_user_id_idx on public.memberships (user_id);

-- Signed-out visitors get nothing, even before RLS runs.
revoke all on public.organizations, public.profiles, public.memberships from anon;

-- ─────────────────────────────────────────────────────────────
-- Helpers, in a schema the API does not expose. SECURITY DEFINER
-- lets policies ask "is this person in that workspace?" without
-- the memberships policy recursing into itself.
-- ─────────────────────────────────────────────────────────────
create schema if not exists private;
grant usage on schema private to authenticated, supabase_auth_admin;

create function private.is_member(_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = _org and m.user_id = (select auth.uid())
  );
$$;

create function private.has_role(_org uuid, _at_least public.member_role)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = _org and m.user_id = (select auth.uid()) and m.role >= _at_least
  );
$$;

create function private.shares_workspace_with(_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.org_id = mine.org_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = _user
  );
$$;

revoke all on function private.is_member(uuid), private.has_role(uuid, public.member_role), private.shares_workspace_with(uuid) from public;
grant execute on function private.is_member(uuid), private.has_role(uuid, public.member_role), private.shares_workspace_with(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Row-level security
-- ─────────────────────────────────────────────────────────────
alter table public.organizations enable row level security;
alter table public.profiles      enable row level security;
alter table public.memberships   enable row level security;

-- Workspaces: members can see theirs; only a super admin can change it.
-- No insert policy: new workspaces are created by onboarding on the server.
create policy "Members see their workspace"
  on public.organizations for select to authenticated
  using (private.is_member(id));

create policy "Super admins edit their workspace"
  on public.organizations for update to authenticated
  using (private.has_role(id, 'super_admin'))
  with check (private.has_role(id, 'super_admin'));

-- Profiles: see yourself and your teammates; edit only yourself.
create policy "See yourself and your teammates"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace_with(id));

create policy "Edit your own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Memberships: members see the team. Admins manage Users;
-- Super Admins manage everyone, including other admins.
create policy "Members see their team"
  on public.memberships for select to authenticated
  using (private.is_member(org_id));

create policy "Admins add users, super admins add anyone"
  on public.memberships for insert to authenticated
  with check (private.has_role(org_id, 'super_admin') or (role = 'user' and private.has_role(org_id, 'admin')));

create policy "Admins edit users, super admins edit anyone"
  on public.memberships for update to authenticated
  using (private.has_role(org_id, 'super_admin') or (role = 'user' and private.has_role(org_id, 'admin')))
  with check (private.has_role(org_id, 'super_admin') or (role = 'user' and private.has_role(org_id, 'admin')));

create policy "Admins remove users, super admins remove anyone"
  on public.memberships for delete to authenticated
  using (private.has_role(org_id, 'super_admin') or (role = 'user' and private.has_role(org_id, 'admin')));

-- ─────────────────────────────────────────────────────────────
-- Every new sign-up gets a profile row.
-- ─────────────────────────────────────────────────────────────
create function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();
