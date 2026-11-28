-- ─────────────────────────────────────────────────────────────
-- Chat, the whole of it (2026-11-28), for the phone and the console alike:
--   • Direct messages between two people in the same workspace
--     (public.open_dm). Only those two can read them: not admins, and
--     not Snaglist support, whatever the grant.
--   • Replies, edits and deletes of your own messages (soft delete:
--     the text and files go, a "deleted" line stays).
--   • Reactions (an emoji per person per message).
--   • Read markers, for unread counts (public.chat_unread).
--   • Attachments: images (10 MB), short videos (25 MB) and voice notes
--     (10 MB, 3 minutes) in the private bucket chat-files, under
--     <org>/<channel>/<author>/<file>. The database checks each file
--     really is there, is the author's own, and fits its kind.
--   • Commands (/assign, /status, /log, /sla) post a "command" line.
-- Realtime: new and changed messages, new channels. A reaction touches
-- its message (reacted_at), so reaction changes travel as message
-- updates, which Realtime filters through row-level security.
-- ─────────────────────────────────────────────────────────────

-- ── Channels and direct messages ────────────────────────────
alter table public.chat_channels
  add column kind text not null default 'channel' check (kind in ('channel', 'dm')),
  add column dm_a uuid references auth.users (id) on delete cascade,
  add column dm_b uuid references auth.users (id) on delete cascade,
  add constraint chat_channels_dm_pair check (
    (kind = 'channel' and dm_a is null and dm_b is null)
    or (kind = 'dm' and dm_a is not null and dm_b is not null and dm_a < dm_b)
  );
create unique index chat_channels_dm_unique on public.chat_channels (org_id, dm_a, dm_b) where kind = 'dm';

-- Who can read a conversation, and who can write in it.
create function private.can_see_channel(_channel uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = _channel and (
      (c.kind = 'channel' and (private.is_member(c.org_id) or private.has_support_chat_access(c.org_id)))
      or (c.kind = 'dm' and (select auth.uid()) in (c.dm_a, c.dm_b) and private.is_member(c.org_id))
    )
  );
$$;

create function private.can_post_channel(_channel uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = _channel and private.is_member(c.org_id)
      and (c.kind = 'channel' or (select auth.uid()) in (c.dm_a, c.dm_b))
  );
$$;

create function private.channel_in_org(_channel uuid, _org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.chat_channels c where c.id = _channel and c.org_id = _org);
$$;

revoke all on function private.can_see_channel(uuid), private.can_post_channel(uuid), private.channel_in_org(uuid, uuid) from public;
grant execute on function private.can_see_channel(uuid), private.can_post_channel(uuid), private.channel_in_org(uuid, uuid) to authenticated;

drop policy "Members (and support with chat) see channels" on public.chat_channels;
create policy "Channels for the workspace; direct messages for the two people"
  on public.chat_channels for select to authenticated
  using (
    (kind = 'channel' and (private.is_member(org_id) or private.has_support_chat_access(org_id)))
    or (kind = 'dm' and (select auth.uid()) in (dm_a, dm_b) and private.is_member(org_id))
  );
-- (Inserting stays limited to org_id, name, topic: new rows are always channels. DMs come from open_dm.)

-- The direct conversation with someone in the same workspace, made the first time.
create function public.open_dm(_org uuid, _other uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  a uuid;
  b uuid;
  dm_id uuid;
begin
  if me is null or not private.is_member(_org) then
    raise exception 'You''re not in this workspace.' using errcode = '42501';
  end if;
  if _other is null or _other = me then
    raise exception 'Pick someone else to message.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.memberships m where m.org_id = _org and m.user_id = _other) then
    raise exception 'They aren''t in this workspace.' using errcode = '42501';
  end if;
  a := least(me, _other);
  b := greatest(me, _other);
  select c.id into dm_id from public.chat_channels c where c.org_id = _org and c.kind = 'dm' and c.dm_a = a and c.dm_b = b;
  if dm_id is null then
    insert into public.chat_channels (org_id, name, topic, created_by, kind, dm_a, dm_b)
    values (_org, 'dm-' || substr(md5(a::text || b::text), 1, 26), null, me, 'dm', a, b)
    on conflict do nothing
    returning id into dm_id;
    if dm_id is null then
      select c.id into dm_id from public.chat_channels c where c.org_id = _org and c.kind = 'dm' and c.dm_a = a and c.dm_b = b;
    end if;
  end if;
  return dm_id;
end;
$$;
revoke all on function public.open_dm(uuid, uuid) from public, anon;
grant execute on function public.open_dm(uuid, uuid) to authenticated;

-- ── Messages: replies, kinds, files, edits, deletes ──────────
alter table public.chat_messages
  add column reply_to   uuid references public.chat_messages (id) on delete set null,
  add column kind       text not null default 'text' check (kind in ('text', 'command')),
  add column files      jsonb not null default '[]'::jsonb,
  add column edited_at  timestamptz,
  add column deleted_at timestamptz,
  add column reacted_at timestamptz;

-- The old "body can't be empty" rule: a message may now be only a photo or a voice note.
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.chat_messages'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%body%' loop
    execute format('alter table public.chat_messages drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.chat_messages
  add constraint chat_messages_body_fits check (char_length(body) <= 4000),
  add constraint chat_messages_files_list check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 6),
  add constraint chat_messages_has_something check (deleted_at is not null or char_length(btrim(body)) > 0 or jsonb_array_length(files) > 0);
create index chat_messages_reply on public.chat_messages (reply_to) where reply_to is not null;

grant insert (reply_to, kind, files) on public.chat_messages to authenticated;
grant update (body, deleted_at) on public.chat_messages to authenticated;

drop policy "Members (and support with chat) read messages" on public.chat_messages;
create policy "People who can see the conversation read it"
  on public.chat_messages for select to authenticated
  using (private.can_see_channel(channel_id));
drop policy "Members post, as themselves" on public.chat_messages;
create policy "People in the conversation post, as themselves"
  on public.chat_messages for insert to authenticated
  with check (private.can_post_channel(channel_id) and author = (select auth.uid()));
create policy "Authors edit or delete their own messages"
  on public.chat_messages for update to authenticated
  using (author = (select auth.uid()) and private.can_post_channel(channel_id))
  with check (author = (select auth.uid()));

-- Every message is checked here: who wrote it, where, what it replies to, and its files.
create or replace function private.prepare_chat_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  f jsonb;
  kind text;
  path text;
  obj record;
  limit_bytes bigint;
begin
  if tg_op = 'UPDATE' then
    -- Reactions only touch reacted_at (from chat_reactions' trigger); nothing else to check.
    if new.body is not distinct from old.body and new.deleted_at is not distinct from old.deleted_at then
      return new;
    end if;
    if old.deleted_at is not null then
      raise exception 'That message was deleted.' using errcode = '23514';
    end if;
    if new.deleted_at is not null then
      new.deleted_at := now();
      new.body := '';
      new.files := '[]'::jsonb;
    elsif new.body is distinct from old.body then
      if old.kind = 'command' then
        raise exception 'Command lines can''t be edited.' using errcode = '23514';
      end if;
      new.body := btrim(new.body);
      new.edited_at := now();
    end if;
    return new;
  end if;

  new.author := auth.uid();
  new.created_at := now();
  new.body := btrim(coalesce(new.body, ''));
  new.edited_at := null;
  new.deleted_at := null;
  new.reacted_at := null;
  if not exists (select 1 from public.chat_channels c where c.id = new.channel_id and c.org_id = new.org_id) then
    raise exception 'That conversation isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.reply_to is not null and not exists (select 1 from public.chat_messages m where m.id = new.reply_to and m.channel_id = new.channel_id) then
    raise exception 'You can only reply to a message in the same conversation.' using errcode = '23514';
  end if;

  -- Files: each must be uploaded by this person to this conversation, and fit its kind.
  for f in select * from jsonb_array_elements(new.files) loop
    kind := f ->> 'kind';
    path := f ->> 'path';
    if kind not in ('image', 'video', 'audio') or path is null
       or path not like new.org_id::text || '/' || new.channel_id::text || '/' || new.author::text || '/%' then
      raise exception 'Attachments must be your own uploads to this conversation.' using errcode = '23514';
    end if;
    select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size into obj
      from storage.objects o where o.bucket_id = 'chat-files' and o.name = path;
    if not found then
      raise exception 'An attachment didn''t finish uploading. Try again.' using errcode = '23514';
    end if;
    limit_bytes := case kind when 'image' then 10485760 when 'video' then 26214400 else 10485760 end;
    if obj.size > limit_bytes or obj.mime not like kind || '/%' then
      raise exception 'That file is too big or not a %.', kind using errcode = '23514';
    end if;
    if kind = 'audio' and coalesce((f ->> 'duration_ms')::numeric, 0) > 185000 then
      raise exception 'Voice notes are up to 3 minutes.' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;
drop trigger chat_messages_prepare on public.chat_messages;
create trigger chat_messages_prepare before insert or update on public.chat_messages for each row execute function private.prepare_chat_message();

-- ── Reactions ────────────────────────────────────────────────
create table public.chat_reactions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  emoji      text not null check (char_length(emoji) between 1 and 16),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index chat_reactions_channel on public.chat_reactions (channel_id);
alter table public.chat_reactions enable row level security;
revoke all on public.chat_reactions from anon, authenticated;
grant select, delete on public.chat_reactions to authenticated;
grant insert (message_id, emoji) on public.chat_reactions to authenticated;

create policy "People who can see the conversation see its reactions"
  on public.chat_reactions for select to authenticated
  using (private.can_see_channel(channel_id));
create policy "People in the conversation react, as themselves"
  on public.chat_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_post_channel(channel_id));
create policy "Take back your own reaction"
  on public.chat_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create function private.prepare_chat_reaction()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.user_id := auth.uid();
  new.created_at := now();
  select m.org_id, m.channel_id into new.org_id, new.channel_id from public.chat_messages m where m.id = new.message_id and m.deleted_at is null;
  if new.channel_id is null then
    raise exception 'That message is gone.' using errcode = '23514';
  end if;
  if (select count(distinct r.emoji) from public.chat_reactions r where r.message_id = new.message_id) >= 12
     and not exists (select 1 from public.chat_reactions r where r.message_id = new.message_id and r.emoji = new.emoji) then
    raise exception 'That message has enough different reactions.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger chat_reactions_prepare before insert on public.chat_reactions for each row execute function private.prepare_chat_reaction();

-- A reaction touches its message, so everyone sees it over Realtime (filtered by RLS).
create function private.touch_reacted_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_messages set reacted_at = now() where id = coalesce(new.message_id, old.message_id);
  return null;
end;
$$;
create trigger chat_reactions_touch after insert or delete on public.chat_reactions for each row execute function private.touch_reacted_message();

-- ── Read markers and unread counts ───────────────────────────
create table public.chat_reads (
  channel_id   uuid not null references public.chat_channels (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade default auth.uid(),
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);
alter table public.chat_reads enable row level security;
revoke all on public.chat_reads from anon, authenticated;
grant select on public.chat_reads to authenticated;
grant insert (channel_id, last_read_at), update (last_read_at) on public.chat_reads to authenticated;

create policy "Your own read markers"
  on public.chat_reads for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Mark what you've read"
  on public.chat_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_channel(channel_id));
create policy "Move your read marker"
  on public.chat_reads for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function private.prepare_chat_read()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.user_id := auth.uid();
  new.last_read_at := now();
  return new;
end;
$$;
create trigger chat_reads_prepare before insert or update on public.chat_reads for each row execute function private.prepare_chat_read();

-- Unread messages per conversation, and when each last had a message (for ordering). Runs as you: RLS applies.
create function public.chat_unread(_org uuid)
returns table (channel_id uuid, unread bigint, last_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select c.id,
         count(m.id) filter (where m.author is distinct from (select auth.uid()) and m.deleted_at is null
                               and m.created_at > coalesce(r.last_read_at, now() - interval '3 days')),
         max(m.created_at)
  from public.chat_channels c
  left join public.chat_reads r on r.channel_id = c.id and r.user_id = (select auth.uid())
  left join public.chat_messages m on m.channel_id = c.id
  where c.org_id = _org
  group by c.id;
$$;
revoke all on function public.chat_unread(uuid) from public, anon;
grant execute on function public.chat_unread(uuid) to authenticated;

-- ── Attachments: the private bucket ──────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-files', 'chat-files', false, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic',
              'video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp',
              'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/3gpp'])
on conflict (id) do nothing;

create policy "Chat files: people who can see the conversation read"
  on storage.objects for select to authenticated
  using (bucket_id = 'chat-files'
         and private.channel_in_org(private.path_part(name, 2), private.path_part(name, 1))
         and private.can_see_channel(private.path_part(name, 2)));
create policy "Chat files: people in the conversation upload, as themselves"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files'
              and private.path_part(name, 3) = (select auth.uid())
              and private.channel_in_org(private.path_part(name, 2), private.path_part(name, 1))
              and private.can_post_channel(private.path_part(name, 2)));
-- No update or delete through the API.

revoke all on function private.prepare_chat_reaction(), private.touch_reacted_message(), private.prepare_chat_read() from public;

-- ── Live ─────────────────────────────────────────────────────
alter publication supabase_realtime add table public.chat_channels;
