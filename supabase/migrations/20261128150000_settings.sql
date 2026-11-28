-- ─────────────────────────────────────────────────────────────
-- Settings (2026-11-28): personal preferences, and workspace settings.
--
--   user_preferences      one row per person, only theirs. Saved through
--                         save_user_preferences(), which keeps only known
--                         keys with allowed values:
--                           motion     'system' | 'reduced'
--                           startPage  'dashboard' | 'tickets' | 'chat' | 'mileage'   (console)
--                           startTab   'index' | 'tickets' | 'chat'                    (phone)
--                           chatEnter  'send' | 'newline'   (what Enter does in chat)
--                           haptics    true | false         (phone vibration)
--   workspace_settings    one row per workspace. Members (and support with
--                         access) read it; admins save it through
--                         save_workspace_settings():
--                           mileageRate  rand per km for mileage claims (0–100)
--                           currency     three capital letters (ZAR)
--   Also: admins rename a chat channel's topic through set_channel_topic().
-- ─────────────────────────────────────────────────────────────

create table public.user_preferences (
  user_id    uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  prefs      jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;
grant select on public.user_preferences to authenticated;
create policy "Your own preferences"
  on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()));

create function public.save_user_preferences(_prefs jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  clean jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if jsonb_typeof(_prefs) <> 'object' then raise exception 'Preferences must be an object.' using errcode = '22023'; end if;
  if _prefs ->> 'motion' in ('system', 'reduced') then clean := clean || jsonb_build_object('motion', _prefs ->> 'motion'); end if;
  if _prefs ->> 'startPage' in ('dashboard', 'tickets', 'chat', 'mileage') then clean := clean || jsonb_build_object('startPage', _prefs ->> 'startPage'); end if;
  if _prefs ->> 'startTab' in ('index', 'tickets', 'chat') then clean := clean || jsonb_build_object('startTab', _prefs ->> 'startTab'); end if;
  if _prefs ->> 'chatEnter' in ('send', 'newline') then clean := clean || jsonb_build_object('chatEnter', _prefs ->> 'chatEnter'); end if;
  if jsonb_typeof(_prefs -> 'haptics') = 'boolean' then clean := clean || jsonb_build_object('haptics', _prefs -> 'haptics'); end if;
  insert into public.user_preferences (user_id, prefs, updated_at)
  values (auth.uid(), clean, now())
  on conflict (user_id) do update set prefs = public.user_preferences.prefs || excluded.prefs, updated_at = now();
  return (select p.prefs from public.user_preferences p where p.user_id = auth.uid());
end;
$$;
revoke all on function public.save_user_preferences(jsonb) from public, anon;
grant execute on function public.save_user_preferences(jsonb) to authenticated;

create table public.workspace_settings (
  org_id     uuid primary key references public.organizations (id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.workspace_settings enable row level security;
revoke all on public.workspace_settings from anon, authenticated;
grant select on public.workspace_settings to authenticated;
create policy "Members (and support with access) read workspace settings"
  on public.workspace_settings for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));

create function public.save_workspace_settings(_org uuid, _settings jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  clean jsonb := '{}'::jsonb;
  rate numeric;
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
  insert into public.workspace_settings (org_id, settings, updated_at, updated_by)
  values (_org, clean, now(), auth.uid())
  on conflict (org_id) do update set settings = public.workspace_settings.settings || excluded.settings, updated_at = now(), updated_by = auth.uid();
  return (select w.settings from public.workspace_settings w where w.org_id = _org);
end;
$$;
revoke all on function public.save_workspace_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_workspace_settings(uuid, jsonb) to authenticated;

-- Admins change a channel's topic (its name stays, so links and @mentions keep working).
create function public.set_channel_topic(_channel uuid, _topic text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  org uuid;
begin
  select c.org_id into org from public.chat_channels c where c.id = _channel and c.kind = 'channel';
  if org is null or not private.has_role(org, 'admin') then
    raise exception 'Only admins can change a channel''s topic.' using errcode = '42501';
  end if;
  update public.chat_channels set topic = nullif(left(btrim(coalesce(_topic, '')), 160), '') where id = _channel;
end;
$$;
revoke all on function public.set_channel_topic(uuid, text) from public, anon;
grant execute on function public.set_channel_topic(uuid, text) to authenticated;

alter publication supabase_realtime add table public.user_preferences, public.workspace_settings;
