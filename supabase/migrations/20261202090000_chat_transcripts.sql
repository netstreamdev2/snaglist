-- Voice note transcripts in chat.
--
--   • Anyone who can hear a voice note can ask for its transcript (the
--     "Transcribe" button under the player). Snag AI writes out what was
--     said, in the language it was said, plus an English version when it
--     wasn't English.
--   • It's done once per voice note and kept, so everyone in the
--     conversation sees the same words (and nobody pays for it twice).
--   • Only our server writes transcripts: save_chat_transcript needs the
--     server's dispatch key AND a signed-in person who can see that
--     conversation and post in it (so never support, never a DM outsider).
--     Nobody can type a "transcript" into someone else's voice note.
--   • Read with the conversation (the same rule as its messages), so
--     direct messages stay between the two people.
--   • Deleting the message deletes its transcripts.

create table public.chat_transcripts (
  message_id   uuid not null references public.chat_messages (id) on delete cascade,
  path         text not null check (char_length(path) <= 400),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  channel_id   uuid not null references public.chat_channels (id) on delete cascade,
  language     text check (char_length(language) <= 40),
  body         text not null check (char_length(body) <= 8000),
  english      text check (char_length(english) <= 8000),
  provider     text check (provider in ('gemini', 'openai')),
  requested_by uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (message_id, path)
);
create index chat_transcripts_path on public.chat_transcripts (path);
create index chat_transcripts_channel on public.chat_transcripts (channel_id);

alter table public.chat_transcripts enable row level security;
revoke all on public.chat_transcripts from anon, authenticated;
grant select on public.chat_transcripts to authenticated;

create policy "People who can see the conversation read its transcripts"
  on public.chat_transcripts for select to authenticated
  using (private.can_see_channel(channel_id));
-- No insert, update or delete through the API: only save_chat_transcript writes.

-- The server's door: the dispatch key proves it's our server; auth.uid() proves who asked.
create function public.save_chat_transcript(_key text, _path text, _language text, _body text, _english text, _provider text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  m record;
  saved public.chat_transcripts;
begin
  if not private.dispatch_ok(_key) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if (select auth.uid()) is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  -- The voice note: a live message whose files include this path as audio.
  select cm.id, cm.org_id, cm.channel_id into m
    from public.chat_messages cm
   where cm.files @> jsonb_build_array(jsonb_build_object('path', _path, 'kind', 'audio'))
     and cm.deleted_at is null
   order by cm.created_at
   limit 1;
  if not found then
    raise exception 'That voice note isn''t there any more.' using errcode = 'P0002';
  end if;
  -- Asked by someone in the conversation (members; never support, never outside a DM).
  if not private.can_post_channel(m.channel_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  insert into public.chat_transcripts (message_id, path, org_id, channel_id, language, body, english, provider, requested_by)
  values (m.id, _path, m.org_id, m.channel_id,
          nullif(left(btrim(coalesce(_language, '')), 40), ''),
          left(btrim(coalesce(_body, '')), 8000),
          nullif(left(btrim(coalesce(_english, '')), 8000), ''),
          case when _provider in ('gemini', 'openai') then _provider end,
          (select auth.uid()))
  on conflict (message_id, path) do nothing
  returning * into saved;

  if saved.message_id is null then
    -- Someone else got there first: hand back theirs.
    select * into saved from public.chat_transcripts t where t.message_id = m.id and t.path = _path;
  else
    -- Tell everyone watching the conversation (travels as a message update, like reactions).
    update public.chat_messages set reacted_at = now() where id = m.id;
  end if;

  return jsonb_build_object('path', saved.path, 'language', saved.language, 'body', saved.body, 'english', saved.english);
end;
$$;
revoke all on function public.save_chat_transcript(text, text, text, text, text, text) from public, anon;
grant execute on function public.save_chat_transcript(text, text, text, text, text, text) to authenticated;

-- A deleted message takes its transcripts with it.
create function private.drop_deleted_transcripts()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.chat_transcripts where message_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.drop_deleted_transcripts() from public;
create trigger chat_messages_drop_transcripts after update of deleted_at on public.chat_messages
  for each row execute function private.drop_deleted_transcripts();
