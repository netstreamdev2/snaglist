-- ─────────────────────────────────────────────────────────────
-- Notification settings, per person (2026-11-28). Which alerts you get
-- (tickets, chat, support access) and whether the in-app pop-up shows.
-- One row per person; only you read or change it. The phone and the
-- console both follow it, and server push will too. Settings are a flat
-- object of true/false switches; anything not set uses the app's default.
-- ─────────────────────────────────────────────────────────────

create table public.notification_settings (
  user_id    uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  settings   jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from anon, authenticated;
grant select on public.notification_settings to authenticated;

create policy "Your own notification settings"
  on public.notification_settings for select to authenticated
  using (user_id = (select auth.uid()));

-- Saving goes through this function: it keeps only known switches, and only true/false.
create function public.save_notification_settings(_settings jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  allowed text[] := array['ticketAssigned', 'ticketUpdates', 'ticketNew', 'chatDm', 'chatMention', 'chatAll', 'support', 'popup'];
  clean jsonb := '{}'::jsonb;
  k text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if jsonb_typeof(_settings) <> 'object' then
    raise exception 'Settings must be a list of switches.' using errcode = '22023';
  end if;
  foreach k in array allowed loop
    if jsonb_typeof(_settings -> k) = 'boolean' then
      clean := clean || jsonb_build_object(k, _settings -> k);
    end if;
  end loop;
  insert into public.notification_settings (user_id, settings, updated_at)
  values (auth.uid(), clean, now())
  on conflict (user_id) do update set settings = public.notification_settings.settings || excluded.settings, updated_at = now();
  return (select s.settings from public.notification_settings s where s.user_id = auth.uid());
end;
$$;
revoke all on function public.save_notification_settings(jsonb) from public, anon;
grant execute on function public.save_notification_settings(jsonb) to authenticated;

alter publication supabase_realtime add table public.notification_settings;
