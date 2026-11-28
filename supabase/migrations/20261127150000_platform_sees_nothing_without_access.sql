-- ─────────────────────────────────────────────────────────────
-- Platform super admins see no people until a workspace grants access.
-- Without a live grant they see only each workspace's name and plan
-- (organizations) and numbers (workspace_summaries()). Not its admins,
-- not its members, not its titles, not its audit log, not its chat.
-- ─────────────────────────────────────────────────────────────

-- People: only yourself, your teammates, or a workspace that has granted support access.
create or replace function private.platform_can_see_person(_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin() and exists (
    select 1 from public.memberships m
    where m.user_id = _user and private.has_support_access(m.org_id)
  );
$$;

drop policy "Members see their team; platform sees admins, or everyone with access" on public.memberships;
create policy "Members see their team; platform only with access"
  on public.memberships for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
