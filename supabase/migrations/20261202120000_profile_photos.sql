-- Profile photos, still in the person's kit colours.
--
--   • Everyone may add a real photo of themselves. The app frames it in
--     their kit (a kit-coloured edge and the slanted second-kit corner), so
--     colour still means who it is.
--   • Photos are private: the bucket "avatars" lets you read a photo only
--     if it's yours, the person shares a workspace with you, or (for
--     platform admins) the same people they may already see by name.
--   • You upload only into your own folder (<your id>/<file>), and only
--     set_avatar() changes profiles.avatar_path: it must be a file of
--     yours that exists. The server crops and shrinks every photo first
--     (a ~30 KB square WebP), so nothing huge ends up in lists.
--   • clear_avatar() goes back to initials.

alter table public.profiles
  add column avatar_path text
  check (avatar_path is null or avatar_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.webp$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/webp'])
on conflict (id) do nothing;

create policy "Avatars: yours, your teammates', or people support may see"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and (private.path_part(name, 1) = (select auth.uid())
              or private.shares_workspace_with(private.path_part(name, 1))
              or private.platform_can_see_person(private.path_part(name, 1))));
create policy "Avatars: upload into your own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.path_part(name, 1) = (select auth.uid()));
-- No update or delete through the API.

create function public.set_avatar(_path text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if _path is null or _path !~ ('^' || me::text || '/[0-9a-f-]{36}\.webp$') then
    raise exception 'That isn''t your photo.' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = _path) then
    raise exception 'The photo didn''t finish uploading. Try again.' using errcode = '23514';
  end if;
  update public.profiles set avatar_path = _path where id = me;
  return _path;
end;
$$;

create function public.clear_avatar()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set avatar_path = null where id = auth.uid();
$$;

revoke all on function public.set_avatar(text), public.clear_avatar() from public, anon;
grant execute on function public.set_avatar(text), public.clear_avatar() to authenticated;
