-- Customer links: a private, unguessable link per ticket that the customer opens
-- without an account. It shows that one ticket and nothing else: its status, the
-- steps it went through (no internal notes), who's on it (first names), the
-- resolution and sign-off once closed, and a thread with the team. The customer
-- can reply in that thread. Internal updates never leave the workspace: the
-- thread is its own table, and staff write to it on purpose ("the customer sees this").
--
-- Security:
--   * Only a SHA-256 hash of the token is stored; the raw token is shown once.
--   * One live link per ticket; a new link kills the old one. Staff can stop it.
--   * A link stops working 14 days after the ticket closes.
--   * anon can only call public_ticket() and public_ticket_reply(); no table is
--     readable or writable by anon.
--   * Customer replies are capped per link (12 an hour) and by length.

create table public.ticket_links (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  ticket_id      uuid not null references public.tickets (id) on delete cascade,
  token_hash     text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  hint           text not null check (char_length(hint) = 4),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  revoked_at     timestamptz,
  revoked_by     uuid references auth.users (id) on delete set null,
  opened_count   integer not null default 0,
  last_opened_at timestamptz
);
create index ticket_links_ticket on public.ticket_links (ticket_id, created_at desc);
create unique index ticket_links_one_live on public.ticket_links (ticket_id) where revoked_at is null;
alter table public.ticket_links enable row level security;
revoke all on public.ticket_links from anon, authenticated;
-- Never the hash.
grant select (id, org_id, ticket_id, hint, created_by, created_at, revoked_at, revoked_by, opened_count, last_opened_at) on public.ticket_links to authenticated;
create policy "Members and granted support see customer links" on public.ticket_links for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));

create table public.ticket_messages (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  ticket_id     uuid not null references public.tickets (id) on delete cascade,
  link_id       uuid references public.ticket_links (id) on delete set null,
  from_customer boolean not null default false,
  author        uuid references auth.users (id) on delete set null default auth.uid(),
  name          text not null check (char_length(name) between 1 and 80),
  body          text not null check (char_length(btrim(body)) between 1 and 2000),
  at            timestamptz not null default now(),
  check (not from_customer or author is null)
);
create index ticket_messages_ticket on public.ticket_messages (ticket_id, at);
alter table public.ticket_messages enable row level security;
revoke all on public.ticket_messages from anon, authenticated;
grant select, insert on public.ticket_messages to authenticated;
create policy "Members and granted support read the customer thread" on public.ticket_messages for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
-- Staff write as themselves, never as the customer; the ticket's people, whoever logged it, or an admin.
create policy "The ticket's people answer the customer" on public.ticket_messages for insert to authenticated
  with check (
    not from_customer
    and author = (select auth.uid())
    and private.is_member(org_id)
    and private.ticket_in_org(ticket_id, org_id)
    and (
      private.is_ticket_assignee(ticket_id)
      or private.has_role(org_id, 'admin')
      or exists (select 1 from public.tickets t where t.id = ticket_id and t.created_by = (select auth.uid()))
    )
  );

-- Staff messages: tidy, stamp the time, sign with the author's first name.
create function private.prepare_ticket_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.body := btrim(new.body);
  new.at := now();
  if not new.from_customer then
    new.author := auth.uid();
    select coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'The team') into new.name
    from public.profiles p where p.id = new.author;
    new.name := coalesce(new.name, 'The team');
    new.link_id := (select l.id from public.ticket_links l where l.ticket_id = new.ticket_id and l.revoked_at is null);
  end if;
  return new;
end;
$$;
create trigger ticket_messages_prepare before insert on public.ticket_messages for each row execute function private.prepare_ticket_message();

-- History (and so the live alerts): the customer wrote, or someone answered them.
create function private.record_ticket_message_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  values (new.org_id, new.ticket_id, new.author, 'customer_message', jsonb_build_object(
    'message', new.id, 'from_customer', new.from_customer, 'name', new.name, 'body', left(new.body, 400)
  ));
  return new;
end;
$$;
create trigger ticket_messages_event after insert on public.ticket_messages for each row execute function private.record_ticket_message_event();

-- May this person share or answer for this ticket?
create function private.can_share_ticket(_ticket uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tickets t
    where t.id = _ticket
      and private.is_member(t.org_id)
      and (
        private.is_ticket_assignee(t.id)
        or private.has_role(t.org_id, 'admin')
        or t.created_by = (select auth.uid())
      )
  );
$$;

-- A new link for the customer. Returns the raw token once; only its hash is kept.
-- Any earlier live link for the ticket stops working.
create function public.create_ticket_link(_ticket uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  token text;
  had boolean;
begin
  select tk.id, tk.org_id, tk.status, tk.closed_at into t from public.tickets tk where tk.id = _ticket;
  if not found or not private.can_share_ticket(_ticket) then
    raise exception 'Only the people on this ticket, whoever logged it, or an admin can share it.' using errcode = '42501';
  end if;
  if t.status = 'done' and t.closed_at < now() - interval '14 days' then
    raise exception 'This ticket closed more than 14 days ago.' using errcode = '22023';
  end if;
  -- 244 random bits, URL-safe.
  token := rtrim(translate(encode(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/', '-_'), '=');
  update public.ticket_links set revoked_at = now(), revoked_by = auth.uid() where ticket_id = _ticket and revoked_at is null;
  had := found;
  insert into public.ticket_links (org_id, ticket_id, token_hash, hint, created_by)
  values (t.org_id, _ticket, encode(sha256(convert_to(token, 'UTF8')), 'hex'), right(token, 4), auth.uid());
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  values (t.org_id, _ticket, auth.uid(), 'customer_link', jsonb_build_object('action', case when had then 'renewed' else 'created' end, 'hint', right(token, 4)));
  return token;
end;
$$;

-- Stop the live link (the customer's page says the link has ended).
create function public.revoke_ticket_link(_ticket uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o uuid;
begin
  if not private.can_share_ticket(_ticket) then
    raise exception 'Only the people on this ticket, whoever logged it, or an admin can stop its link.' using errcode = '42501';
  end if;
  update public.ticket_links set revoked_at = now(), revoked_by = auth.uid()
  where ticket_id = _ticket and revoked_at is null
  returning org_id into o;
  if o is not null then
    insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
    values (o, _ticket, auth.uid(), 'customer_link', jsonb_build_object('action', 'revoked'));
  end if;
end;
$$;

-- The live link behind a token, if any.
create function private.live_link(_token text)
returns public.ticket_links
language sql stable security definer set search_path = ''
as $$
  select l.* from public.ticket_links l
  join public.tickets t on t.id = l.ticket_id
  where _token ~ '^[A-Za-z0-9_-]{30,60}$'
    and l.token_hash = encode(sha256(convert_to(_token, 'UTF8')), 'hex')
    and l.revoked_at is null
    and (t.status <> 'done' or t.closed_at is null or t.closed_at > now() - interval '14 days')
  limit 1;
$$;

-- What the customer sees. Only customer-safe fields: no notes, no internal updates,
-- no full names, no SLA figures, nothing about other tickets.
create function public.public_ticket(_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  l public.ticket_links;
  out jsonb;
begin
  l := private.live_link(_token);
  if l.id is null then
    return null;
  end if;
  update public.ticket_links set opened_count = opened_count + 1, last_opened_at = now() where id = l.id;

  select jsonb_build_object(
    'workspace', o.name,
    'code', 'SNG-' || t.number,
    'title', t.title,
    'status', t.status,
    'priority', t.priority::text,
    'desk', t.desk,
    'client', t.client,
    'site', t.site,
    'logged_at', t.created_at,
    'closed_at', t.closed_at,
    'resolution', case when t.status = 'done' then t.resolution end,
    'waiting', case when t.status = 'waiting_client' then 'client' when t.status = 'third_party' then 'third_party' end,
    'expires_at', case when t.status = 'done' and t.closed_at is not null then t.closed_at + interval '14 days' end,
    'team', coalesce((
      select jsonb_agg(coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Someone') order by a.is_lead desc, a.added_at)
      from public.ticket_assignees a join public.profiles p on p.id = a.user_id
      where a.ticket_id = t.id
    ), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('to', e.detail ->> 'to', 'reopened', coalesce((e.detail ->> 'reopened')::boolean, false), 'at', e.at) order by e.at)
      from public.ticket_events e where e.ticket_id = t.id and e.kind = 'status'
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('from_customer', m.from_customer, 'name', m.name, 'body', m.body, 'at', m.at) order by m.at)
      from public.ticket_messages m where m.ticket_id = t.id
    ), '[]'::jsonb),
    'signoff', (
      select jsonb_build_object('name', s.signed_name, 'signature', s.signature, 'rating', s.rating, 'at', s.signed_at, 'no_signature', s.no_signature is not null)
      from public.ticket_signoffs s where s.ticket_id = t.id order by s.signed_at desc limit 1
    )
  ) into out
  from public.tickets t join public.organizations o on o.id = t.org_id
  where t.id = l.ticket_id;
  return out;
end;
$$;

-- The customer writes to the team through their link.
create function public.public_ticket_reply(_token text, _name text, _body text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  l public.ticket_links;
begin
  l := private.live_link(_token);
  if l.id is null then
    raise exception 'This link has ended.' using errcode = 'P0002';
  end if;
  if coalesce(char_length(btrim(_name)), 0) not between 1 and 80 then
    raise exception 'Add your name.' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(_body)), 0) not between 1 and 2000 then
    raise exception 'Write a message (up to 2 000 characters).' using errcode = '22023';
  end if;
  if (select count(*) from public.ticket_messages m where m.link_id = l.id and m.from_customer and m.at > now() - interval '1 hour') >= 12 then
    raise exception 'That''s a lot of messages: please wait a little, or phone us.' using errcode = '54000';
  end if;
  insert into public.ticket_messages (org_id, ticket_id, link_id, from_customer, author, name, body)
  values (l.org_id, l.ticket_id, l.id, true, null, btrim(_name), btrim(_body));
  return true;
end;
$$;

revoke all on function private.prepare_ticket_message(), private.record_ticket_message_event(), private.can_share_ticket(uuid), private.live_link(text) from public, anon;
grant execute on function private.can_share_ticket(uuid) to authenticated;
revoke all on function public.create_ticket_link(uuid), public.revoke_ticket_link(uuid) from public, anon;
grant execute on function public.create_ticket_link(uuid), public.revoke_ticket_link(uuid) to authenticated;
revoke all on function public.public_ticket(text), public.public_ticket_reply(text, text, text) from public;
grant execute on function public.public_ticket(text), public.public_ticket_reply(text, text, text) to anon, authenticated;

alter publication supabase_realtime add table public.ticket_links, public.ticket_messages;
