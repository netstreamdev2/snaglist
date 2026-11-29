-- CRM phase 3: the sales pipeline.
--   • deals: a piece of work being sold to a client (a prospect is simply a
--     client whose status is 'prospect'): title, value and billing, stage
--     lead → qualified → quote → negotiation → won / lost, probability,
--     owner, expected close date, the contact, notes, and why it was lost.
--   • Commercial, like contract values: admins only (read and write).
--   • Moving a deal stamps stage_changed_at; won or lost stamps closed_at
--     (lost needs a reason); reopening clears it. Winning a deal for a
--     prospect makes the client active. Each move is kept in deal_moves.

create table public.deals (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  client_id        uuid not null,
  contact_id       uuid,
  title            text not null check (char_length(btrim(title)) between 2 and 140),
  stage            text not null default 'lead' check (stage in ('lead', 'qualified', 'quote', 'negotiation', 'won', 'lost')),
  value_cents      bigint not null default 0 check (value_cents between 0 and 100000000000),
  billing          text not null default 'once' check (billing in ('monthly', 'annual', 'once')),
  probability      integer check (probability is null or probability between 0 and 100),
  owner            uuid references auth.users (id) on delete set null,
  expected_close   date,
  lost_reason      text check (lost_reason is null or char_length(lost_reason) <= 500),
  notes            text not null default '' check (char_length(notes) <= 4000),
  stage_changed_at timestamptz not null default now(),
  closed_at        timestamptz,
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  archived_at      timestamptz,
  foreign key (client_id, org_id) references public.clients (id, org_id) on delete cascade,
  foreign key (contact_id, org_id) references public.client_contacts (id, org_id)
);
create index deals_org_stage on public.deals (org_id, stage);
create index deals_client on public.deals (client_id);
alter table public.deals enable row level security;
revoke all on public.deals from anon, authenticated;
grant select on public.deals to authenticated;
grant insert (org_id, client_id, contact_id, title, stage, value_cents, billing, probability, owner, expected_close, lost_reason, notes) on public.deals to authenticated;
grant update (contact_id, title, stage, value_cents, billing, probability, owner, expected_close, lost_reason, notes, archived_at) on public.deals to authenticated;

create policy "Admins and granted support see deals" on public.deals for select to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));
create policy "Admins add deals" on public.deals for insert to authenticated
  with check (private.has_role(org_id, 'admin'));
create policy "Admins change deals" on public.deals for update to authenticated
  using (private.has_role(org_id, 'admin')) with check (private.has_role(org_id, 'admin'));

-- Every move, for the funnel and the history.
create table public.deal_moves (
  id      bigint generated always as identity primary key,
  org_id  uuid not null references public.organizations (id) on delete cascade,
  deal_id uuid not null references public.deals (id) on delete cascade,
  actor   uuid references auth.users (id) on delete set null,
  from_stage text,
  to_stage   text not null,
  at      timestamptz not null default now()
);
create index deal_moves_deal on public.deal_moves (deal_id, at);
alter table public.deal_moves enable row level security;
revoke all on public.deal_moves from anon, authenticated;
grant select on public.deal_moves to authenticated;  -- written only by the trigger
create policy "Admins and granted support see deal moves" on public.deal_moves for select to authenticated
  using (private.has_role(org_id, 'admin') or private.has_support_access(org_id));

create function private.prepare_deal()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  new.title := btrim(regexp_replace(new.title, '\s+', ' ', 'g'));
  new.lost_reason := nullif(btrim(coalesce(new.lost_reason, '')), '');
  if new.owner is not null and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.owner) then
    raise exception 'The owner must be in this workspace.' using errcode = '23514';
  end if;
  if new.contact_id is not null and not exists (select 1 from public.client_contacts k where k.id = new.contact_id and k.client_id = new.client_id) then
    raise exception 'That contact works for another client.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.stage_changed_at := now();
    if me is not null then new.created_by := me; end if;
    new.owner := coalesce(new.owner, me);
  else
    new.client_id := old.client_id;
    new.org_id := old.org_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if new.stage is distinct from old.stage then new.stage_changed_at := now(); end if;
  end if;
  -- Won and lost close the deal; anything else is open.
  if new.stage in ('won', 'lost') then
    if tg_op = 'INSERT' or old.stage not in ('won', 'lost') then new.closed_at := now(); end if;
    if new.stage = 'lost' and new.lost_reason is null then
      raise exception 'Say why it was lost.' using errcode = '23514';
    end if;
    new.probability := case when new.stage = 'won' then 100 else 0 end;
  else
    new.closed_at := null;
    new.lost_reason := null;
  end if;
  return new;
end;
$$;
create trigger deals_prepare before insert or update on public.deals for each row execute function private.prepare_deal();

create function private.record_deal_move()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.deal_moves (org_id, deal_id, actor, from_stage, to_stage)
    values (new.org_id, new.id, auth.uid(), case when tg_op = 'UPDATE' then old.stage end, new.stage);
  end if;
  -- A won deal turns a prospect into a client.
  if new.stage = 'won' and (tg_op = 'INSERT' or old.stage <> 'won') then
    update public.clients set status = 'active' where id = new.client_id and status = 'prospect';
  end if;
  return null;
end;
$$;
create trigger deals_moves after insert or update on public.deals for each row execute function private.record_deal_move();

alter publication supabase_realtime add table public.deals;
