-- ─────────────────────────────────────────────────────────────
-- Four ways to log a trip (2026-11-28):
--   odometer  – start and arrival readings, typed or read from a photo
--   photo     – odometer photos at the start and the end, each with the
--               place and time the photo was taken (location only at
--               those two moments, with the person's consent; never
--               tracked in between). Distance is still the odometer
--               difference, so detours and petrol stops count.
--   route     – pick the destination on a Mapbox map; the distance is
--               the road route from where you are (or a chosen start)
--   manual    – kilometres entered directly (e.g. a forgotten trip)
-- Every trip keeps its method so claims can see how it was logged.
-- ─────────────────────────────────────────────────────────────

alter table public.trips
  add column method       text not null default 'odometer' check (method in ('odometer', 'photo', 'route', 'manual')),
  add column start_lat    double precision check (start_lat is null or start_lat between -90 and 90),
  add column start_lng    double precision check (start_lng is null or start_lng between -180 and 180),
  add column start_place  text check (start_place is null or char_length(start_place) <= 200),
  add column end_lat      double precision check (end_lat is null or end_lat between -90 and 90),
  add column end_lng      double precision check (end_lng is null or end_lng between -180 and 180),
  add column end_place    text check (end_place is null or char_length(end_place) <= 200),
  add column route_km     numeric(9, 1) check (route_km is null or (route_km >= 0 and route_km <= 3000)),
  add column photo_read_by text check (photo_read_by is null or photo_read_by in ('device', 'gemini', 'openai', 'person'));

-- Route and manual trips have no odometer: their distance is route_km.
alter table public.trips alter column start_km drop not null;
alter table public.trips drop column distance_km;
alter table public.trips add column distance_km numeric(9, 1) generated always as (
  case when method in ('route', 'manual') then route_km else end_km - start_km end
) stored;
alter table public.trips add constraint trips_readings_fit_method check (
  (method in ('odometer', 'photo') and start_km is not null)
  or (method in ('route', 'manual') and route_km is not null)
);

grant insert (method, start_lat, start_lng, start_place, end_lat, end_lng, end_place, route_km, photo_read_by, end_km, ended_at) on public.trips to authenticated;
grant update (start_lat, start_lng, start_place, end_lat, end_lng, end_place, route_km, photo_read_by) on public.trips to authenticated;

-- A route or manual trip is logged whole (it's never "on the road"); the one-open-trip rule stays for the others.
create or replace function private.prepare_trip()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.started_at := now();
    new.created_at := now();
    if new.method in ('route', 'manual') then
      new.ended_at := now();
      new.end_km := null;
    else
      new.end_km := null;
      new.ended_at := null;
    end if;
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

-- The "readings" checks from before now apply only to odometer and photo trips.
alter table public.trips drop constraint if exists trips_check;
alter table public.trips drop constraint if exists trips_check1;
alter table public.trips add constraint trips_end_reading_fits check (method in ('route', 'manual') or (end_km is null) = (ended_at is null));
alter table public.trips add constraint trips_reasonable_distance check (method in ('route', 'manual') or end_km is null or end_km - start_km <= 3000);
