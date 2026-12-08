-- ─────────────────────────────────────────────────────────────
-- Tasks (2026-12-07): a personal task list for everyone, on the console
-- and the phone. Most tasks aren't stored at all: the apps work them out
-- from your open tickets, SLAs, follow-ups and trips (lib/smart-tasks.ts).
-- This table holds what can't be worked out:
--   • tasks you add for yourself (private: nobody else sees them, not even
--     admins);
--   • tasks an admin gives to someone in their workspace (the person sees
--     who gave it; the admin sees how it's going). Only the giver changes
--     the task; the person it's for ticks it off;
--   • what you did with a smart suggestion: kept it on your list, ticked it
--     off, or "not now" (`smart_key` names the suggestion and includes what
--     it depends on, e.g. the due time, so it comes back if that changes).
-- Support and platform admins never see tasks: they're personal.
-- ─────────────────────────────────────────────────────────────

create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  owner       uuid not null references auth.users (id) on delete cascade,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  title       text not null check (char_length(btrim(title)) between 2 and 200),
  notes       text check (notes is null or char_length(notes) <= 2000),
  priority    text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  due_at      timestamptz,
  ticket_id   uuid references public.tickets (id) on delete set null,
  client_id   uuid references public.clients (id) on delete set null,
  smart_key   text check (smart_key is null or char_length(smart_key) between 3 and 200),
  done_at     timestamptz,
  done_by     uuid references auth.users (id) on delete set null,
  dismissed   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (not dismissed or done_at is not null)
);
create unique index tasks_one_per_suggestion on public.tasks (owner, smart_key) where smart_key is not null;
create index tasks_owner_open on public.tasks (org_id, owner, done_at);
create index tasks_given on public.tasks (org_id, created_by) where created_by is not null;
alter table public.tasks enable row level security;
revoke all on public.tasks from anon, authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (org_id, owner, title, notes, priority, due_at, ticket_id, client_id, smart_key, done_at, dismissed) on public.tasks to authenticated;
grant update (title, notes, priority, due_at, ticket_id, client_id, done_at, dismissed) on public.tasks to authenticated;

create policy "Tasks for you, and tasks you gave"
  on public.tasks for select to authenticated
  using ((owner = (select auth.uid()) or created_by = (select auth.uid())) and private.is_member(org_id));
create policy "Add tasks for yourself; admins give them to their workspace"
  on public.tasks for insert to authenticated
  with check (
    private.is_member(org_id)
    and created_by = (select auth.uid())
    and (owner = (select auth.uid()) or private.has_role(org_id, 'admin'))
  );
create policy "The person it's for and whoever gave it change it"
  on public.tasks for update to authenticated
  using ((owner = (select auth.uid()) or created_by = (select auth.uid())) and private.is_member(org_id))
  with check ((owner = (select auth.uid()) or created_by = (select auth.uid())) and private.is_member(org_id));
create policy "Whoever added a task removes it"
  on public.tasks for delete to authenticated
  using (created_by = (select auth.uid()));

-- Stamp who and when; the person must be in the workspace; links stay in the
-- workspace; only the giver edits a given task; ticking off is stamped here.
create function private.prepare_task()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := me;
    new.created_at := now();
    if not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.owner) then
      raise exception 'That person isn''t in this workspace.' using errcode = '23514';
    end if;
    if new.owner <> me and not private.has_role(new.org_id, 'admin') then
      raise exception 'Only admins give tasks to other people.' using errcode = '42501';
    end if;
    if new.done_at is not null then
      new.done_at := now();
      new.done_by := me;
    else
      new.dismissed := false;
    end if;
  else
    if (new.title, new.notes, new.priority, new.due_at, new.ticket_id, new.client_id)
       is distinct from (old.title, old.notes, old.priority, old.due_at, old.ticket_id, old.client_id)
       and old.created_by is distinct from me then
      raise exception 'Only whoever gave this task changes it; you can tick it off.' using errcode = '42501';
    end if;
    if new.done_at is not null and old.done_at is null then
      new.done_at := now();
      new.done_by := me;
    elsif new.done_at is null then
      new.done_by := null;
      new.dismissed := false;
    else
      new.done_at := old.done_at;
      new.done_by := old.done_by;
    end if;
  end if;
  if new.ticket_id is not null and not private.ticket_in_org(new.ticket_id, new.org_id) then
    raise exception 'That ticket isn''t in this workspace.' using errcode = '23514';
  end if;
  if new.client_id is not null and not exists (select 1 from public.clients c where c.id = new.client_id and c.org_id = new.org_id) then
    raise exception 'That client isn''t in this workspace.' using errcode = '23514';
  end if;
  new.title := btrim(new.title);
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  new.updated_at := now();
  return new;
end;
$$;
create trigger tasks_prepare before insert or update on public.tasks for each row execute function private.prepare_task();
revoke all on function private.prepare_task() from public;

alter publication supabase_realtime add table public.tasks;
