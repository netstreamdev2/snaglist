-- Restores "the arrival reading can't be below the start", which the
-- previous migration dropped by its automatic name, and removes the
-- now-duplicate distance check (trips_reasonable_distance covers it).
alter table public.trips add constraint trips_arrival_not_below_start check (end_km is null or start_km is null or end_km >= start_km);
alter table public.trips drop constraint if exists trips_check2;
