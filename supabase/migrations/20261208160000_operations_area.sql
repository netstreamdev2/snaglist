-- ─────────────────────────────────────────────────────────────
-- The Operations area (2026-12-08): suppliers, deliveries, stock
--
-- The client's Operations role looks after equipment deliveries and
-- supplier relations. Everyone in the workspace reads these (a technician
-- needs to know a router is on its way); Operations and Admins write them.
-- Members may also record stock they used (on a ticket); only Operations
-- and Admins receive or adjust stock.
--
--   suppliers     who we buy from or wait on: name, kind, contact, phone,
--                 email, our account number with them, notes; archived, not
--                 deleted.
--   deliveries    an order on its way: supplier, their reference, what it
--                 is, for which client/site/ticket (or the office), when
--                 it's expected; ordered → on the way → delivered (or
--                 cancelled), each step stamped. Delivered asks who received
--                 it. Optionally tied to a stock item and a quantity, which
--                 is added to stock when it's delivered.
--   stock_items   what we keep: name, code, unit, on hand, reorder level,
--                 where it's kept, usual supplier.
--   stock_moves   every change to what's on hand (received, used, adjusted),
--                 with who, when, why, and the ticket or delivery; a trigger
--                 keeps stock_items.on_hand equal to the sum. Never edited or
--                 deleted: a mistake is put right with another move.
-- Support with a live grant reads everything here, like the rest.
-- ─────────────────────────────────────────────────────────────

create table public.suppliers (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 2 and 120),
  kind         text not null default 'supplier' check (kind in ('supplier', 'isp', 'vendor', 'courier', 'contractor', 'other')),
  contact_name text check (contact_name is null or char_length(contact_name) <= 120),
  phone        text check (phone is null or char_length(phone) <= 40),
  email        text check (email is null or char_length(email) <= 200),
  account_ref  text check (account_ref is null or char_length(account_ref) <= 80),
  notes        text check (notes is null or char_length(notes) <= 4000),
  archived_at  timestamptz,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, org_id)
);
create unique index suppliers_name_once on public.suppliers (org_id, lower(btrim(name))) where archived_at is null;

create table public.stock_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 2 and 160),
  sku          text check (sku is null or char_length(sku) <= 60),
  unit         text not null default 'each' check (char_length(unit) between 1 and 20),
  on_hand      numeric(12, 2) not null default 0,
  reorder_at   numeric(12, 2) check (reorder_at is null or reorder_at >= 0),
  location     text check (location is null or char_length(location) <= 120),
  supplier_id  uuid,
  notes        text check (notes is null or char_length(notes) <= 2000),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, org_id),
  foreign key (supplier_id, org_id) references public.suppliers (id, org_id)
);

create table public.deliveries (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  supplier_id   uuid,
  what          text not null check (char_length(btrim(what)) between 2 and 300),
  reference     text check (reference is null or char_length(reference) <= 80),
  status        text not null default 'ordered' check (status in ('ordered', 'on_the_way', 'delivered', 'cancelled')),
  client_id     uuid references public.clients (id) on delete set null,
  site_id       uuid references public.client_sites (id) on delete set null,
  ticket_id     uuid references public.tickets (id) on delete set null,
  expected_on   date,
  stock_item_id uuid,
  quantity      numeric(12, 2) check (quantity is null or quantity > 0),
  notes         text check (notes is null or char_length(notes) <= 4000),
  ordered_at    timestamptz not null default now(),
  shipped_at    timestamptz,
  delivered_at  timestamptz,
  received_by   text check (received_by is null or char_length(received_by) <= 120),
  cancelled_at  timestamptz,
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (supplier_id, org_id) references public.suppliers (id, org_id),
  foreign key (stock_item_id, org_id) references public.stock_items (id, org_id),
  check (status <> 'delivered' or received_by is not null)
);
create index deliveries_open on public.deliveries (org_id, status, expected_on);

create table public.stock_moves (
  id           bigint generated always as identity primary key,
  org_id       uuid not null references public.organizations (id) on delete cascade,
  item_id      uuid not null,
  delta        numeric(12, 2) not null check (delta <> 0),
  reason       text not null check (reason in ('received', 'used', 'adjusted')),
  note         text check (note is null or char_length(note) <= 500),
  ticket_id    uuid references public.tickets (id) on delete set null,
  delivery_id  uuid references public.deliveries (id) on delete set null,
  by_user      uuid references auth.users (id) on delete set null default auth.uid(),
  at           timestamptz not null default now(),
  foreign key (item_id, org_id) references public.stock_items (id, org_id) on delete cascade,
  check (reason <> 'used' or delta < 0),
  check (reason <> 'received' or delta > 0)
);
create index stock_moves_item on public.stock_moves (item_id, at desc);

-- ── Access ──
alter table public.suppliers enable row level security;
alter table public.stock_items enable row level security;
alter table public.deliveries enable row level security;
alter table public.stock_moves enable row level security;
revoke all on public.suppliers, public.stock_items, public.deliveries, public.stock_moves from anon, authenticated;
grant select on public.suppliers, public.stock_items, public.deliveries, public.stock_moves to authenticated;

grant insert (org_id, name, kind, contact_name, phone, email, account_ref, notes) on public.suppliers to authenticated;
grant update (name, kind, contact_name, phone, email, account_ref, notes, archived_at) on public.suppliers to authenticated;
grant insert (org_id, name, sku, unit, reorder_at, location, supplier_id, notes) on public.stock_items to authenticated;
grant update (name, sku, unit, reorder_at, location, supplier_id, notes, archived_at) on public.stock_items to authenticated;
grant insert (org_id, supplier_id, what, reference, status, client_id, site_id, ticket_id, expected_on, stock_item_id, quantity, notes, received_by) on public.deliveries to authenticated;
grant update (supplier_id, what, reference, status, client_id, site_id, ticket_id, expected_on, stock_item_id, quantity, notes, received_by) on public.deliveries to authenticated;
grant insert (org_id, item_id, delta, reason, note, ticket_id) on public.stock_moves to authenticated;

create policy "Members and granted support read suppliers" on public.suppliers for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Operations and admins add suppliers" on public.suppliers for insert to authenticated
  with check (private.has_role(org_id, 'operations'));
create policy "Operations and admins change suppliers" on public.suppliers for update to authenticated
  using (private.has_role(org_id, 'operations')) with check (private.has_role(org_id, 'operations'));

create policy "Members and granted support read stock" on public.stock_items for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Operations and admins add stock items" on public.stock_items for insert to authenticated
  with check (private.has_role(org_id, 'operations'));
create policy "Operations and admins change stock items" on public.stock_items for update to authenticated
  using (private.has_role(org_id, 'operations')) with check (private.has_role(org_id, 'operations'));

create policy "Members and granted support read deliveries" on public.deliveries for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Operations and admins add deliveries" on public.deliveries for insert to authenticated
  with check (private.has_role(org_id, 'operations'));
create policy "Operations and admins change deliveries" on public.deliveries for update to authenticated
  using (private.has_role(org_id, 'operations')) with check (private.has_role(org_id, 'operations'));

create policy "Members and granted support read stock moves" on public.stock_moves for select to authenticated
  using (private.is_member(org_id) or private.has_support_access(org_id));
create policy "Members record stock used; operations and admins receive and adjust" on public.stock_moves for insert to authenticated
  with check (private.is_member(org_id) and (reason = 'used' or private.has_role(org_id, 'operations')));

-- A private ticket's deliveries and stock moves stay with its people.
create policy "Private tickets: only their people" on public.deliveries as restrictive for select to authenticated
  using (ticket_id is null or private.ticket_open_to_me(ticket_id));
create policy "Private tickets: only their people" on public.stock_moves as restrictive for select to authenticated
  using (ticket_id is null or private.ticket_open_to_me(ticket_id));

-- ── Stamps and checks ──
create function private.prepare_ops_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if tg_table_name in ('suppliers', 'deliveries') then new.created_by := auth.uid(); end if;
  end if;
  new.updated_at := now();
  if tg_table_name = 'suppliers' then
    new.name := btrim(new.name);
    new.contact_name := nullif(btrim(coalesce(new.contact_name, '')), '');
    new.phone := nullif(btrim(coalesce(new.phone, '')), '');
    new.email := nullif(btrim(coalesce(new.email, '')), '');
    new.account_ref := nullif(btrim(coalesce(new.account_ref, '')), '');
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  elsif tg_table_name = 'stock_items' then
    new.name := btrim(new.name);
    new.sku := nullif(btrim(coalesce(new.sku, '')), '');
    new.location := nullif(btrim(coalesce(new.location, '')), '');
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
    if tg_op = 'INSERT' then new.on_hand := 0; end if;  -- on_hand isn't granted to anyone: only stock_moves change it
  end if;
  return new;
end;
$$;
create trigger suppliers_prepare before insert or update on public.suppliers for each row execute function private.prepare_ops_row();
create trigger stock_items_prepare before insert or update on public.stock_items for each row execute function private.prepare_ops_row();

create function private.prepare_delivery()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
    new.ordered_at := now();
  else
    new.ordered_at := old.ordered_at;
    new.shipped_at := old.shipped_at;
    new.delivered_at := old.delivered_at;
    new.cancelled_at := old.cancelled_at;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.what := btrim(new.what);
  new.reference := nullif(btrim(coalesce(new.reference, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  new.received_by := nullif(btrim(coalesce(new.received_by, '')), '');

  if tg_op = 'UPDATE' and old.status in ('delivered', 'cancelled') and new.status is distinct from old.status then
    raise exception 'That delivery is already %. Log a new one instead.', replace(old.status, '_', ' ') using errcode = '23514';
  end if;
  -- Stamp each step once.
  if new.status in ('on_the_way', 'delivered') and new.shipped_at is null then new.shipped_at := now(); end if;
  if new.status = 'delivered' and new.delivered_at is null then
    if new.received_by is null then
      raise exception 'Say who received it.' using errcode = '23514';
    end if;
    new.delivered_at := now();
  end if;
  if new.status = 'cancelled' and new.cancelled_at is null then new.cancelled_at := now(); end if;
  if new.status = 'ordered' then new.shipped_at := null; end if;

  -- Links stay in the workspace; a site belongs to the client.
  if new.client_id is not null and not exists (select 1 from public.clients c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'That client isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.site_id is not null and not exists (select 1 from public.client_sites s where s.id = new.site_id and s.org_id = new.org_id and (new.client_id is null or s.client_id = new.client_id)) then
    raise exception 'That site isn''t the client''s.' using errcode = '23514';
  end if;
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.ticket_id is not null and not private.ticket_open_to_me(new.ticket_id) then
    raise exception 'That ticket is private.' using errcode = '42501';
  end if;
  if (new.stock_item_id is null) <> (new.quantity is null) then
    raise exception 'Give the stock item and how many together.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger deliveries_prepare before insert or update on public.deliveries for each row execute function private.prepare_delivery();

-- Delivered with a stock item: it's added to stock, once.
create function private.receive_delivery()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'delivered' and (tg_op = 'INSERT' or old.status <> 'delivered') and new.stock_item_id is not null then
    insert into public.stock_moves (org_id, item_id, delta, reason, note, delivery_id, ticket_id, by_user)
    values (new.org_id, new.stock_item_id, new.quantity, 'received', left('Delivered: ' || new.what, 500), new.id, new.ticket_id, auth.uid());
  end if;
  return null;
end;
$$;
create trigger deliveries_receive after insert or update on public.deliveries for each row execute function private.receive_delivery();

create function private.apply_stock_move()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.at := now();
  new.by_user := coalesce(auth.uid(), new.by_user);
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  update public.stock_items set on_hand = on_hand + new.delta where id = new.item_id and org_id = new.org_id;
  if (select on_hand from public.stock_items where id = new.item_id) < 0 then
    raise exception 'There isn''t that much in stock.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger stock_moves_apply before insert on public.stock_moves for each row execute function private.apply_stock_move();

revoke all on function private.prepare_ops_row(), private.prepare_delivery(), private.receive_delivery(), private.apply_stock_move() from public;

alter publication supabase_realtime add table public.suppliers, public.deliveries, public.stock_items;
