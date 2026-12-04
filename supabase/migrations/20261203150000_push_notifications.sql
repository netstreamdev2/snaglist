-- Push notifications that arrive with the app closed. The database sends them
-- itself, right after the change commits: pg_net posts to Expo's push service,
-- which hands them to the phone (FCM on Android). Same rules and the same
-- per-person settings (notification_settings) as the in-app alerts in
-- apps/mobile/src/app/(tabs)/_layout.tsx: keep the two in step.
--
--   * push_tokens: one row per phone. Nobody reads it through the API; a phone
--     registers with save_push_token() and leaves with drop_push_token().
--   * Recipients are always current members of the workspace; a DM only ever
--     goes to the other person in it.
--   * A push that fails never blocks the change that caused it.

create extension if not exists pg_net;

create table public.push_tokens (
  token      text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$'),
  user_id    uuid not null references auth.users (id) on delete cascade,
  platform   text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
-- No one reads or writes it directly; this says so out loud.
create policy "No direct access" on public.push_tokens for all to authenticated using (false) with check (false);

-- This phone belongs to whoever is signed in on it now.
create function public.save_push_token(_token text, _platform text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.push_tokens (token, user_id, platform) values (_token, auth.uid(), _platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- Keep the ten most recent phones.
  delete from public.push_tokens p where p.user_id = auth.uid() and p.token not in (
    select k.token from public.push_tokens k where k.user_id = auth.uid() order by k.updated_at desc limit 10
  );
end;
$$;

create function public.drop_push_token(_token text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_tokens where token = _token and user_id = auth.uid();
$$;

-- What was sent in which request, so dead phones can be forgotten.
create table private.push_sent (
  request_id bigint primary key,
  tokens     text[] not null,
  at         timestamptz not null default now()
);

create function private.push(_users uuid[], _title text, _body text, _kind text, _url text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  batch record;
  req bigint;
begin
  for batch in
    select array_agg(x.token order by x.n) as tokens,
           jsonb_agg(jsonb_build_object(
             'to', x.token, 'title', left(_title, 120), 'body', left(coalesce(_body, ''), 180),
             'sound', 'default', 'priority', 'high', 'channelId', 'snaglist',
             'data', jsonb_build_object('kind', _kind, 'url', _url, 'push', true)
           ) order by x.n) as messages
    from (
      select p.token, row_number() over (order by p.token) as n
      from public.push_tokens p where p.user_id = any (_users)
    ) x
    group by (x.n - 1) / 100
  loop
    req := net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch.messages,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
    insert into private.push_sent (request_id, tokens) values (req, batch.tokens) on conflict do nothing;
  end loop;
end;
$$;

-- ── Tickets ──────────────────────────────────────────────────
create function private.push_ticket_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  code text;
  who uuid[];
  title text;
  body text;
  d jsonb := new.detail;
begin
  if new.kind not in ('assigned', 'created', 'sla_risk', 'sla_breached', 'customer_message', 'status', 'priority', 'attachment', 'update') then
    return null;
  end if;
  if new.kind = 'customer_message' and not coalesce((d ->> 'from_customer')::boolean, false) then
    return null;
  end if;
  select k.number, k.title, k.created_by into t from public.tickets k where k.id = new.ticket_id;
  code := 'SNG-' || t.number;

  select array_agg(m.user_id) into who
  from public.memberships m
  cross join lateral (
    select exists (select 1 from public.ticket_assignees a where a.ticket_id = new.ticket_id and a.user_id = m.user_id) as on_it
  ) s
  where m.org_id = new.org_id
    and m.user_id is distinct from new.actor
    and case
      when new.kind = 'assigned' then coalesce(d -> 'added', '[]'::jsonb) ? m.user_id::text and private.wants(m.user_id, 'ticketAssigned', true)
      when new.kind = 'created' then private.wants(m.user_id, 'ticketNew', m.role = 'admin')
      when new.kind in ('sla_risk', 'sla_breached') then (m.role = 'admin' or s.on_it) and private.wants(m.user_id, 'slaAlerts', true)
      when new.kind = 'customer_message' then (m.role = 'admin' or s.on_it or m.user_id = t.created_by) and private.wants(m.user_id, 'ticketUpdates', true)
      else s.on_it and private.wants(m.user_id, 'ticketUpdates', true)
    end;
  if who is null then return null; end if;

  body := t.title;
  case new.kind
    when 'assigned' then title := 'You''re on a ticket'; body := code || ' · ' || t.title;
    when 'created' then title := 'New ticket logged'; body := code || ' · ' || t.title;
    when 'sla_risk' then title := code || ' is about to breach'; body := t.title || '. Update it now, or pause it if you''re waiting on a third party.';
    when 'sla_breached' then title := code || ' has breached its SLA'; body := t.title || '. Update the ticket and the client.';
    when 'customer_message' then title := code || ': ' || coalesce(d ->> 'name', 'The customer') || ' wrote'; body := d ->> 'body';
    when 'update' then title := code || ': new update'; body := d ->> 'body';
    when 'priority' then title := code || ': priority changed';
    when 'attachment' then title := code || ': new photo or voice note';
    else title := code || ': ' || case
      when coalesce((d ->> 'reopened')::boolean, false) then 'reopened'
      else 'now ' || case d ->> 'to'
        when 'new' then 'new' when 'in_progress' then 'in progress' when 'en_route' then 'on the way' when 'on_site' then 'on site'
        when 'waiting_client' then 'waiting on the client' when 'third_party' then 'waiting on a third party' when 'done' then 'closed'
        else 'updated' end
      end;
  end case;

  perform private.push(who, title, body, case when new.kind like 'sla%' then 'sla' else 'ticket' end, '/ticket/' || new.ticket_id);
  return null;
exception when others then
  raise warning 'push (ticket event): %', sqlerrm;
  return null;
end;
$$;
create trigger ticket_events_push after insert on public.ticket_events for each row execute function private.push_ticket_event();

-- ── Chat ─────────────────────────────────────────────────────
create function private.push_chat_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  author text;
  tags text[];
  who uuid[];
  said text;
begin
  if new.author is null then return null; end if;
  select k.kind, k.name, k.dm_a, k.dm_b into c from public.chat_channels k where k.id = new.channel_id;
  select coalesce(nullif(btrim(p.full_name), ''), 'Someone') into author from public.profiles p where p.id = new.author;
  author := coalesce(author, 'Someone');
  -- "@Thandi", "@ThandiNkosi", "@here" (the same names chat-core.ts reads).
  select coalesce(array_agg(lower(m[1])), '{}') into tags from regexp_matches(coalesce(new.body, ''), '@([A-Za-z][A-Za-z''’-]*)', 'g') m;

  select array_agg(m.user_id) into who
  from public.memberships m
  left join public.profiles p on p.id = m.user_id
  where m.org_id = new.org_id
    and m.user_id <> new.author
    and case when c.kind = 'dm' then
      m.user_id in (c.dm_a, c.dm_b) and private.wants(m.user_id, 'chatDm', true)
    else
      private.wants(m.user_id, 'chatAll', false)
      or (private.wants(m.user_id, 'chatMention', true) and (
        'here' = any (tags)
        or lower(split_part(btrim(p.full_name), ' ', 1)) = any (tags)
        or lower(regexp_replace(p.full_name, '\s+', '', 'g')) = any (tags)
      ))
    end;
  if who is null then return null; end if;

  said := coalesce(nullif(btrim(regexp_replace(coalesce(new.body, ''), '@SNG-(\d+)', 'SNG-\1', 'g')), ''), 'Sent an attachment');
  perform private.push(who, case when c.kind = 'dm' then author else split_part(author, ' ', 1) || ' in #' || c.name end, said, 'chat', '/chat/' || new.channel_id);
  return null;
exception when others then
  raise warning 'push (chat): %', sqlerrm;
  return null;
end;
$$;
create trigger chat_messages_push after insert on public.chat_messages for each row execute function private.push_chat_message();

-- ── Support asking to look inside (admins) ───────────────────
create function private.push_support_request()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  who uuid[];
begin
  select array_agg(m.user_id) into who from public.memberships m
  where m.org_id = new.org_id and m.role = 'admin' and private.wants(m.user_id, 'support', true);
  if who is not null then
    perform private.push(who, 'Support is asking to look inside', new.requester_name || ': “' || new.reason || '”. Tap to answer.', 'support', '/support');
  end if;
  return null;
exception when others then
  raise warning 'push (support): %', sqlerrm;
  return null;
end;
$$;
create trigger support_requests_push after insert on public.support_requests for each row execute function private.push_support_request();

-- Forget phones that uninstalled the app (Expo answers DeviceNotRegistered).
create function private.push_cleanup()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  with answers as (
    select s.tokens, r.content::jsonb -> 'data' as data
    from private.push_sent s join net._http_response r on r.id = s.request_id
    where r.status_code = 200 and r.content like '{%'
  ), dead as (
    select a.tokens[x.i] as token
    from answers a cross join lateral jsonb_array_elements(case when jsonb_typeof(a.data) = 'array' then a.data else '[]'::jsonb end) with ordinality as x (item, i)
    where x.item -> 'details' ->> 'error' = 'DeviceNotRegistered'
  )
  delete from public.push_tokens p using dead where p.token = dead.token;
  get diagnostics n = row_count;
  delete from private.push_sent where at < now() - interval '6 hours';
  return n;
end;
$$;

revoke all on function private.push(uuid[], text, text, text, text), private.push_ticket_event(), private.push_chat_message(), private.push_support_request(), private.push_cleanup() from public, anon, authenticated;
revoke all on function public.save_push_token(text, text), public.drop_push_token(text) from public, anon;
grant execute on function public.save_push_token(text, text), public.drop_push_token(text) to authenticated;

select cron.schedule('snaglist-push-cleanup', '*/15 * * * *', 'select private.push_cleanup()');
