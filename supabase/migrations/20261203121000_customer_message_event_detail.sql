-- Customer-thread history events carry the ticket's number and title, like the
-- other events, so the console and phone alerts can show which ticket it was.
create or replace function private.record_ticket_message_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  select new.org_id, new.ticket_id, new.author, 'customer_message', jsonb_build_object(
    'message', new.id, 'from_customer', new.from_customer, 'name', new.name, 'body', left(new.body, 400),
    'number', t.number, 'title', t.title
  )
  from public.tickets t where t.id = new.ticket_id;
  return new;
end;
$$;
revoke all on function private.record_ticket_message_event() from public, anon;
