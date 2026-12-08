-- Every person in a workspace wears their own kit colour (2026-12-08).
-- Until now the kit came from a hash of the user id, so two people could
-- land on the same colour (three did in Netstream). Now each membership
-- holds its kit, chosen when they join: the colour their id would have
-- given them if nobody in the workspace wears it yet, else the least-worn
-- one. With more people than kits, colours repeat as evenly as they can.
-- The value is an index into KITS in lib/kits.ts (web and phone); the
-- house colours Forest (0) and Sand (9) are never worn.
-- Not updatable through the API (no column grant): only this trigger sets it.

alter table public.memberships
  add column kit smallint check (kit in (1, 2, 3, 4, 5, 6, 7, 8, 10));

-- The colour the old rule gave this id (FNV-1a over the id's text, as kitFor() did).
create or replace function private.kit_from_id(_id uuid)
returns smallint
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := _id::text;
  h bigint := 2166136261;
  i int;
  worn smallint[] := array[1, 2, 3, 4, 5, 6, 7, 8, 10];
  k int;
begin
  for i in 1 .. length(s) loop
    h := ((h # ascii(substr(s, i, 1))) * 16777619) & 4294967295;
  end loop;
  k := (h % 11)::int;
  if k in (0, 9) then
    return worn[(h % 9)::int + 1];
  end if;
  return k::smallint;
end;
$$;

-- The kit for someone joining a workspace: theirs if it's free, else the least worn.
create or replace function private.pick_kit(_org uuid, _user uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  with worn(kit, pos) as (
    select k, p from unnest(array[1, 2, 3, 4, 5, 6, 7, 8, 10]::smallint[]) with ordinality as w(k, p)
  ),
  used as (
    select w.kit, w.pos, count(m.user_id) as n
    from worn w
    left join public.memberships m on m.org_id = _org and m.kit = w.kit and m.user_id <> _user
    group by w.kit, w.pos
  )
  select kit from used
  order by n, (kit = private.kit_from_id(_user)) desc, pos
  limit 1;
$$;

create or replace function private.prepare_membership_kit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kit is null then
    new.kit := private.pick_kit(new.org_id, new.user_id);
  end if;
  return new;
end;
$$;

create trigger memberships_kit
  before insert on public.memberships
  for each row execute function private.prepare_membership_kit();

-- Everyone already in a workspace, in the order they joined.
do $$
declare
  r record;
begin
  for r in select org_id, user_id from public.memberships order by org_id, created_at, user_id loop
    update public.memberships
      set kit = private.pick_kit(r.org_id, r.user_id)
      where org_id = r.org_id and user_id = r.user_id;
  end loop;
end;
$$;

revoke all on function private.kit_from_id(uuid) from public;
revoke all on function private.pick_kit(uuid, uuid) from public;
revoke all on function private.prepare_membership_kit() from public;
