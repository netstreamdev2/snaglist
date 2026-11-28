-- Mark a conversation read up to now (one call from the phone or the console).
-- An upsert through the API would need update rights on channel_id; this
-- checks you can see the conversation and only ever moves your own marker.
create function public.mark_chat_read(_channel uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.can_see_channel(_channel) then
    raise exception 'You can''t see that conversation.' using errcode = '42501';
  end if;
  insert into public.chat_reads (channel_id, user_id, last_read_at)
  values (_channel, auth.uid(), now())
  on conflict (channel_id, user_id) do update set last_read_at = now();
end;
$$;
revoke all on function public.mark_chat_read(uuid) from public, anon;
grant execute on function public.mark_chat_read(uuid) to authenticated;
