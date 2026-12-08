-- ─────────────────────────────────────────────────────────────
-- Feature switches per workspace (2026-12-08)
--
-- The client asked for a simpler app: whole areas a workspace doesn't use
-- are switched off rather than deleted. They live in workspace_settings
-- under "modules": { field, dev, sales, operations } (true/false; a missing
-- key means on, except operations, which starts off until it's used).
-- Switching off only hides: nothing is deleted, and turning it back on
-- shows everything as it was. It is not a security boundary (row-level
-- security still decides what anyone reads).
--
-- save_workspace_settings() learns the new key: only known switches, only
-- true/false, merged with the ones already saved (so one switch can change
-- on its own).
-- ─────────────────────────────────────────────────────────────

create or replace function public.save_workspace_settings(_org uuid, _settings jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  clean jsonb := '{}'::jsonb;
  mods jsonb := '{}'::jsonb;
  rate numeric;
  k text;
begin
  if auth.uid() is null or not private.has_role(_org, 'admin') then
    raise exception 'Only this workspace''s admins can change its settings.' using errcode = '42501';
  end if;
  if jsonb_typeof(_settings) <> 'object' then raise exception 'Settings must be an object.' using errcode = '22023'; end if;
  if jsonb_typeof(_settings -> 'mileageRate') = 'number' then
    rate := (_settings ->> 'mileageRate')::numeric;
    if rate < 0 or rate > 100 then raise exception 'The rate must be between 0 and 100 per km.' using errcode = '22023'; end if;
    clean := clean || jsonb_build_object('mileageRate', round(rate, 2));
  elsif _settings ? 'mileageRate' and _settings -> 'mileageRate' = 'null'::jsonb then
    clean := clean || jsonb_build_object('mileageRate', null);
  end if;
  if _settings ->> 'currency' ~ '^[A-Z]{3}$' then clean := clean || jsonb_build_object('currency', _settings ->> 'currency'); end if;

  if jsonb_typeof(_settings -> 'modules') = 'object' then
    foreach k in array array['field', 'dev', 'sales', 'operations'] loop
      if jsonb_typeof(_settings -> 'modules' -> k) = 'boolean' then
        mods := mods || jsonb_build_object(k, (_settings -> 'modules' ->> k)::boolean);
      end if;
    end loop;
    if mods <> '{}'::jsonb then
      clean := clean || jsonb_build_object('modules',
        coalesce((select w.settings -> 'modules' from public.workspace_settings w where w.org_id = _org and jsonb_typeof(w.settings -> 'modules') = 'object'), '{}'::jsonb) || mods);
    end if;
  end if;

  insert into public.workspace_settings (org_id, settings, updated_at, updated_by)
  values (_org, clean, now(), auth.uid())
  on conflict (org_id) do update set settings = public.workspace_settings.settings || excluded.settings, updated_at = now(), updated_by = auth.uid();
  return (select w.settings from public.workspace_settings w where w.org_id = _org);
end;
$$;
revoke all on function public.save_workspace_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_workspace_settings(uuid, jsonb) to authenticated;
