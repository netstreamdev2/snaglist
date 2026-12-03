-- Client sign-off on site.
--
--   • When a job is done, the technician hands their phone to the client:
--     the client sees what was done, types their name, signs with a finger
--     and may rate the job (1–5) and leave a comment. Or the technician
--     records why there's no signature (nobody there, refused…).
--   • The signature is kept as vector path data on a fixed 600 × 220 pad
--     (only M/L commands and numbers), so it's crisp anywhere and needs no
--     file storage.
--   • Who may take one: the same people who may close the ticket (anyone
--     on it, whoever logged it, an admin). Members and support with access
--     read them. Nothing is changed or deleted afterwards.
--   • sign_off_ticket() records it and closes the ticket in one go, as the
--     person (security invoker: RLS and the ticket guard decide). History
--     gets a "signoff" event.

create table public.ticket_signoffs (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  ticket_id    uuid not null references public.tickets (id) on delete cascade,
  signed_name  text check (signed_name is null or char_length(btrim(signed_name)) between 2 and 120),
  contact_id   uuid references public.client_contacts (id) on delete set null,
  signature    text check (signature is null or (char_length(signature) between 10 and 40000 and signature ~ '^M[0-9MLml .,-]+$')),
  rating       smallint check (rating is null or rating between 1 and 5),
  comment      text check (comment is null or char_length(comment) <= 1000),
  no_signature text check (no_signature is null or char_length(btrim(no_signature)) between 3 and 300),
  summary      text check (summary is null or char_length(summary) <= 2000),
  collected_by uuid not null default auth.uid() references auth.users (id) on delete set null,
  signed_at    timestamptz not null default now(),
  -- Either the client signed (name + signature), or there's a reason why not.
  constraint signed_or_why check ((signature is not null and signed_name is not null and no_signature is null) or (signature is null and no_signature is not null))
);
create index ticket_signoffs_ticket on public.ticket_signoffs (ticket_id, signed_at desc);
create index ticket_signoffs_org on public.ticket_signoffs (org_id, signed_at desc);
alter table public.ticket_signoffs enable row level security;
revoke all on public.ticket_signoffs from anon, authenticated;
grant select, insert on public.ticket_signoffs to authenticated;

create policy "Members and granted support see sign-offs" on public.ticket_signoffs for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "The ticket's people take sign-offs" on public.ticket_signoffs for insert to authenticated
  with check (
    collected_by = (select auth.uid())
    and private.is_member(org_id)
    and private.ticket_in_org(ticket_id, org_id)
    and (
      private.is_ticket_assignee(ticket_id)
      or private.has_role(org_id, 'admin')
      or exists (select 1 from public.tickets t where t.id = ticket_id and t.created_by = (select auth.uid()))
    )
  );

-- The contact (if any) must be one of the ticket's client's.
create function private.prepare_signoff()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.signed_name := nullif(btrim(new.signed_name), '');
  new.comment := nullif(btrim(new.comment), '');
  new.no_signature := nullif(btrim(new.no_signature), '');
  new.signed_at := now();
  new.collected_by := auth.uid();
  if new.contact_id is not null and not exists (
    select 1 from public.client_contacts c join public.tickets t on t.client_id = c.client_id
    where c.id = new.contact_id and t.id = new.ticket_id
  ) then
    new.contact_id := null;
  end if;
  return new;
end;
$$;
create trigger ticket_signoffs_prepare before insert on public.ticket_signoffs for each row execute function private.prepare_signoff();

-- History: who signed (or why nobody did), the rating.
create function private.record_signoff_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ticket_events (org_id, ticket_id, actor, kind, detail)
  values (new.org_id, new.ticket_id, new.collected_by, 'signoff', jsonb_strip_nulls(jsonb_build_object(
    'signoff', new.id,
    'name', new.signed_name,
    'signed', new.signature is not null,
    'rating', new.rating,
    'comment', new.comment,
    'no_signature', new.no_signature
  )));
  return new;
end;
$$;
create trigger ticket_signoffs_event after insert on public.ticket_signoffs for each row execute function private.record_signoff_event();

revoke all on function private.prepare_signoff(), private.record_signoff_event() from public;

-- Sign off and close, in one go, as the person.
create function public.sign_off_ticket(
  _ticket uuid,
  _resolution text,
  _name text default null,
  _contact uuid default null,
  _signature text default null,
  _rating smallint default null,
  _comment text default null,
  _no_signature text default null
)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  t record;
  id uuid;
begin
  select tk.id, tk.org_id, tk.status into t from public.tickets tk where tk.id = _ticket;
  if not found then
    raise exception 'Ticket not found.' using errcode = 'P0002';
  end if;
  if t.status <> 'done' and coalesce(btrim(_resolution), '') = '' then
    raise exception 'Say what was done.' using errcode = '22023';
  end if;
  insert into public.ticket_signoffs (org_id, ticket_id, signed_name, contact_id, signature, rating, comment, no_signature, summary)
  values (t.org_id, _ticket, _name, _contact, _signature, _rating, _comment, _no_signature, nullif(btrim(_resolution), ''))
  returning ticket_signoffs.id into id;
  if t.status <> 'done' then
    perform public.move_ticket(_ticket, 'done', null, null, null, _resolution);
  end if;
  return id;
end;
$$;
revoke all on function public.sign_off_ticket(uuid, text, text, uuid, text, smallint, text, text) from public, anon;
grant execute on function public.sign_off_ticket(uuid, text, text, uuid, text, smallint, text, text) to authenticated;

alter publication supabase_realtime add table public.ticket_signoffs;
