-- ─────────────────────────────────────────────────────────────
-- Trips by odometer (2026-11-27). Replaces "pick the destination on the
-- map, road-route distance": technicians type (or photograph) the
-- odometer when they set off and when they arrive, and the distance is
-- the difference. Spontaneous trips with no ticket are fine.
--   • A trip belongs to the person who drove it; only they add, change or
--     delete it. Their workspace's admins can read everyone's trips
--     (claims, reports); support only with live access.
--   • One trip on the road at a time per person.
--   • Odometer photos live in the private trip-photos bucket under
--     <org>/<user>/…, readable by that person and their admins.
-- Still no GPS, ever.
-- ─────────────────────────────────────────────────────────────

create table public.trips (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  ticket_id   uuid references public.tickets (id) on delete set null,
  purpose     text not null default 'Trip' check (char_length(btrim(purpose)) between 2 and 120),
  client      text check (client is null or char_length(client) between 1 and 120),
  start_km    numeric(9, 1) not null check (start_km >= 0 and start_km < 10000000),
  end_km      numeric(9, 1) check (end_km is null or end_km >= start_km),
  distance_km numeric(9, 1) generated always as (end_km - start_km) stored,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  start_photo text,
  end_photo   text,
  note        text check (note is null or char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((end_km is null) = (ended_at is null)),
  check (end_km is null or end_km - start_km <= 3000),
  check (ended_at is null or ended_at >= started_at)
);
create unique index trips_one_on_the_road on public.trips (user_id) where ended_at is null;
create index trips_org_user_started on public.trips (org_id, user_id, started_at desc);
alter table public.trips enable row level security;
revoke all on public.trips from anon, authenticated;
grant select, delete on public.trips to authenticated;
grant insert (org_id, ticket_id, purpose, client, start_km, start_photo, note) on public.trips to authenticated;
grant update (ticket_id, purpose, client, start_km, end_km, ended_at, start_photo, end_photo, note) on public.trips to authenticated;

create policy "Your trips; admins see the workspace's; support with access"
  on public.trips for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role(org_id, 'admin') or private.has_support_access(org_id));
create policy "Members log their own trips"
  on public.trips for insert to authenticated
  with check (private.is_member(org_id) and user_id = (select auth.uid()));
create policy "Only the driver changes a trip"
  on public.trips for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(org_id))
  with check (user_id = (select auth.uid()));
create policy "Only the driver deletes a trip"
  on public.trips for delete to authenticated
  using (user_id = (select auth.uid()));

-- Stamp the driver and times; a linked ticket must be in the same workspace; photos must be the driver's own.
create function private.prepare_trip()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.started_at := now();
    new.created_at := now();
  end if;
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  if (new.start_photo is not null and new.start_photo not like new.org_id::text || '/' || new.user_id::text || '/%')
     or (new.end_photo is not null and new.end_photo not like new.org_id::text || '/' || new.user_id::text || '/%') then
    raise exception 'Odometer photos must be your own.' using errcode = '23514';
  end if;
  new.purpose := btrim(new.purpose);
  new.updated_at := now();
  return new;
end;
$$;
create trigger trips_prepare before insert or update on public.trips for each row execute function private.prepare_trip();
revoke all on function private.prepare_trip() from public;

-- ── Odometer photos ──────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "Trip photos: the driver and their admins read"
  on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos' and (private.path_part(name, 2) = (select auth.uid()) or private.has_role(private.path_part(name, 1), 'admin') or private.has_support_access(private.path_part(name, 1))));
create policy "Trip photos: members upload to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-photos' and private.is_member(private.path_part(name, 1)) and private.path_part(name, 2) = (select auth.uid()));

alter publication supabase_realtime add table public.trips;
