-- Clients, their contacts and their sites (CRM phase 1).
--   • clients: who we look after (status, account manager, phone, email,
--     address, notes, tags). client_contacts: the people there (one primary).
--     client_sites: their addresses, pinned on the map, with access notes.
--   • Every member of the workspace reads them (needed to log tickets) and
--     may add one while logging a call; only admins edit or archive. Nothing
--     is deleted: archived records keep their history. Support reads only
--     with live access. Customers never log in.
--   • Composite foreign keys keep a contact, a site and a ticket's links in
--     the same workspace as the client they belong to.
--   • Tickets gain client_id, site_id and contact_id. The old client/site
--     text stays as the display name, kept in step by a trigger; text
--     without an id is matched to an existing client and site by name, so
--     anything still sending names (an older phone build) links itself.
--   • Existing tickets: a client is made for each name they use, a site for
--     each client/site pair, and the tickets are linked.

create table public.clients (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  industry    text check (industry is null or char_length(industry) <= 60),
  status      text not null default 'active' check (status in ('active', 'prospect', 'on_hold', 'former')),
  manager     uuid references auth.users (id) on delete set null,
  phone       text check (phone is null or char_length(phone) <= 40),
  email       text check (email is null or (char_length(email) <= 160 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  address     text check (address is null or char_length(address) <= 240),
  notes       text not null default '' check (char_length(notes) <= 4000),
  tags        text[] not null default '{}' check (cardinality(tags) <= 12),
  since       date,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  archived_at timestamptz,
  unique (id, org_id)
);
create unique index clients_org_name on public.clients (org_id, lower(btrim(name)));
alter table public.clients enable row level security;
revoke all on public.clients from anon, authenticated;
grant select on public.clients to authenticated;
grant insert (org_id, name, industry, status, manager, phone, email, address, notes, tags, since) on public.clients to authenticated;
grant update (name, industry, status, manager, phone, email, address, notes, tags, since, archived_at) on public.clients to authenticated;

create table public.client_contacts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  client_id   uuid not null,
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  role        text check (role is null or char_length(role) <= 80),
  phone       text check (phone is null or char_length(phone) <= 40),
  email       text check (email is null or (char_length(email) <= 160 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  notes       text not null default '' check (char_length(notes) <= 1000),
  is_primary  boolean not null default false,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  archived_at timestamptz,
  unique (id, org_id),
  foreign key (client_id, org_id) references public.clients (id, org_id) on delete cascade
);
create unique index client_contacts_one_primary on public.client_contacts (client_id) where is_primary and archived_at is null;
create index client_contacts_client on public.client_contacts (client_id);
alter table public.client_contacts enable row level security;
revoke all on public.client_contacts from anon, authenticated;
grant select on public.client_contacts to authenticated;
grant insert (org_id, client_id, name, role, phone, email, notes, is_primary) on public.client_contacts to authenticated;
grant update (name, role, phone, email, notes, is_primary, archived_at) on public.client_contacts to authenticated;

create table public.client_sites (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  client_id    uuid not null,
  name         text not null check (char_length(btrim(name)) between 2 and 120),
  address      text check (address is null or char_length(address) <= 240),
  suburb       text check (suburb is null or char_length(suburb) <= 80),
  lat          double precision check (lat is null or lat between -90 and 90),
  lng          double precision check (lng is null or lng between -180 and 180),
  hours        text check (hours is null or char_length(hours) <= 120),
  access_notes text not null default '' check (char_length(access_notes) <= 1000),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  archived_at  timestamptz,
  unique (id, org_id),
  foreign key (client_id, org_id) references public.clients (id, org_id) on delete cascade
);
create unique index client_sites_client_name on public.client_sites (client_id, lower(btrim(name)));
alter table public.client_sites enable row level security;
revoke all on public.client_sites from anon, authenticated;
grant select on public.client_sites to authenticated;
grant insert (org_id, client_id, name, address, suburb, lat, lng, hours, access_notes) on public.client_sites to authenticated;
grant update (name, address, suburb, lat, lng, hours, access_notes, archived_at) on public.client_sites to authenticated;

-- Read: members, and support with live access. Add: members. Change: admins.
create policy "Members and granted support see clients" on public.clients for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members add clients" on public.clients for insert to authenticated
  with check (private.is_member(org_id) and archived_at is null);
create policy "Admins change clients" on public.clients for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

create policy "Members and granted support see contacts" on public.client_contacts for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members add contacts" on public.client_contacts for insert to authenticated
  with check (private.is_member(org_id) and archived_at is null);
create policy "Admins change contacts" on public.client_contacts for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

create policy "Members and granted support see client sites" on public.client_sites for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members add client sites" on public.client_sites for insert to authenticated
  with check (private.is_member(org_id) and archived_at is null);
create policy "Admins change client sites" on public.client_sites for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

-- Tidy text, stamp who and when, keep one primary contact.
create function private.prepare_client_record()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if tg_table_name = 'clients' then
    new.updated_at := now();
    new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
    new.phone := nullif(btrim(coalesce(new.phone, '')), '');
    new.tags := coalesce((select array_agg(distinct t) from (select btrim(x) t from unnest(new.tags) x) y where t <> '' and char_length(t) <= 30), '{}');
    if new.manager is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.manager) then
      raise exception 'The account manager must be in this workspace.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'client_contacts' then
    new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
    new.phone := nullif(btrim(coalesce(new.phone, '')), '');
    -- A new primary takes over from the old one.
    if new.is_primary and new.archived_at is null then
      update public.client_contacts set is_primary = false
      where client_id = new.client_id and id <> new.id and is_primary;
    end if;
  end if;
  return new;
end;
$$;
create trigger clients_prepare before insert or update on public.clients for each row execute function private.prepare_client_record();
create trigger client_contacts_prepare before insert or update on public.client_contacts for each row execute function private.prepare_client_record();
create trigger client_sites_prepare before insert or update on public.client_sites for each row execute function private.prepare_client_record();

-- ── Tickets link to them ─────────────────────────────────────
alter table public.tickets
  add column client_id  uuid,
  add column site_id    uuid,
  add column contact_id uuid,
  add foreign key (client_id, org_id) references public.clients (id, org_id),
  add foreign key (site_id, org_id) references public.client_sites (id, org_id),
  add foreign key (contact_id, org_id) references public.client_contacts (id, org_id);
create index tickets_client on public.tickets (client_id);
create index tickets_site on public.tickets (site_id);
grant insert (client_id, site_id, contact_id) on public.tickets to authenticated;
grant update (client_id, site_id, contact_id) on public.tickets to authenticated;

-- The site and contact must be the client's; the names follow the ids;
-- names without ids are matched to existing records.
create function private.link_ticket_client()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c public.clients;
  s public.client_sites;
  k public.client_contacts;
begin
  if new.client_id is null and new.site_id is not null then
    select client_id into new.client_id from public.client_sites where id = new.site_id and org_id = new.org_id;
  end if;
  if new.client_id is null and new.contact_id is not null then
    select client_id into new.client_id from public.client_contacts where id = new.contact_id and org_id = new.org_id;
  end if;
  -- A typed name that matches a client (and site) links itself.
  if new.client_id is null and nullif(btrim(coalesce(new.client, '')), '') is not null
     and (tg_op = 'INSERT' or new.client is distinct from old.client) then
    select id into new.client_id from public.clients
    where org_id = new.org_id and lower(btrim(name)) = lower(btrim(new.client)) and archived_at is null;
  end if;

  if new.client_id is null then
    new.site_id := null;
    new.contact_id := null;
    if tg_op = 'UPDATE' and old.client_id is not null and new.client is not distinct from old.client then
      new.client := null;
      new.site := null;
    end if;
    return new;
  end if;

  select * into c from public.clients where id = new.client_id and org_id = new.org_id;
  if c.id is null then
    raise exception 'That client isn''t in this workspace.' using errcode = '23503';
  end if;
  new.client := c.name;

  if new.site_id is null and nullif(btrim(coalesce(new.site, '')), '') is not null
     and (tg_op = 'INSERT' or new.site is distinct from old.site or new.client_id is distinct from old.client_id) then
    select id into new.site_id from public.client_sites
    where client_id = c.id and lower(btrim(name)) = lower(btrim(new.site)) and archived_at is null;
  end if;
  if new.site_id is not null then
    select * into s from public.client_sites where id = new.site_id;
    if s.client_id is distinct from c.id then
      if tg_op = 'UPDATE' and new.client_id is distinct from old.client_id and new.site_id is not distinct from old.site_id then
        new.site_id := null;  -- the client changed: the old site doesn't come along
      else
        raise exception 'That site belongs to another client.' using errcode = '23514';
      end if;
    else
      new.site := s.name;
    end if;
  end if;
  if new.site_id is null and tg_op = 'UPDATE' and old.site_id is not null and new.site is not distinct from old.site then
    new.site := null;
  end if;

  if new.contact_id is not null then
    select * into k from public.client_contacts where id = new.contact_id;
    if k.client_id is distinct from c.id then
      if tg_op = 'UPDATE' and new.client_id is distinct from old.client_id and new.contact_id is not distinct from old.contact_id then
        new.contact_id := null;
      else
        raise exception 'That contact works for another client.' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger tickets_link_client before insert or update of client_id, site_id, contact_id, client, site on public.tickets
  for each row execute function private.link_ticket_client();

-- Renaming a client or a site renames it on its tickets.
create function private.rename_on_tickets()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    if tg_table_name = 'clients' then
      update public.tickets set client = new.name where client_id = new.id;
    else
      update public.tickets set site = new.name where site_id = new.id;
    end if;
  end if;
  return null;
end;
$$;
create trigger clients_rename after update of name on public.clients for each row execute function private.rename_on_tickets();
create trigger client_sites_rename after update of name on public.client_sites for each row execute function private.rename_on_tickets();

-- ── Existing tickets: a client per name, a site per client/site pair ──
insert into public.clients (org_id, name, created_by)
select distinct on (t.org_id, lower(btrim(t.client))) t.org_id, btrim(t.client), null::uuid
from public.tickets t
where nullif(btrim(coalesce(t.client, '')), '') is not null and char_length(btrim(t.client)) >= 2
order by t.org_id, lower(btrim(t.client)), t.created_at
on conflict do nothing;

insert into public.client_sites (org_id, client_id, name, created_by)
select distinct on (c.id, lower(btrim(t.site))) t.org_id, c.id, btrim(t.site), null::uuid
from public.tickets t
join public.clients c on c.org_id = t.org_id and lower(btrim(c.name)) = lower(btrim(t.client))
where nullif(btrim(coalesce(t.site, '')), '') is not null and char_length(btrim(t.site)) >= 2
order by c.id, lower(btrim(t.site)), t.created_at
on conflict do nothing;

-- Linking runs as the migration (no signed-in user), so the ticket guard lets it through.
update public.tickets t set client_id = c.id
from public.clients c
where c.org_id = t.org_id and lower(btrim(c.name)) = lower(btrim(t.client)) and t.client_id is null;
update public.tickets t set site_id = s.id
from public.client_sites s
where s.client_id = t.client_id and lower(btrim(s.name)) = lower(btrim(t.site)) and t.site_id is null;

alter publication supabase_realtime add table public.clients, public.client_contacts, public.client_sites;
