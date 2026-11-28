-- ─────────────────────────────────────────────────────────────
-- Management titles. Roles stay Admin and User. A workspace's admins
-- can mark job titles (e.g. "Operations director") as management, so
-- People → Management & Admins can list Admins plus anyone holding a
-- management title. Like every title, it's a label: it grants nothing.
-- ─────────────────────────────────────────────────────────────

alter table public.job_titles add column is_management boolean not null default false;

-- Only the flag can change; names stay fixed (members' titles point at them).
grant update (is_management) on public.job_titles to authenticated;

create policy "Admins mark management titles"
  on public.job_titles for update to authenticated
  using (private.has_role(org_id, 'admin'))
  with check (private.has_role(org_id, 'admin'));

-- Sensible starting point; each workspace's admins can change it.
update public.job_titles set is_management = true where name in ('Operations director', 'Service desk lead');

-- Flag changes go in the workspace's audit log.
create function private.audit_title_flag()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.is_management is distinct from old.is_management then
    insert into public.audit_events (org_id, actor, action, detail)
    values (new.org_id, auth.uid(), case when new.is_management then 'title.management_on' else 'title.management_off' end, jsonb_build_object('title', new.name));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_title_flag() from public;
create trigger job_titles_audit_flag after update on public.job_titles for each row execute function private.audit_title_flag();
