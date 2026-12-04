-- Accounts are created for people by an admin, so someone else knows the first
-- password. Whoever is listed here must choose their own before anything else
-- opens (web: /new-password, phone: app/new-password.tsx). The row goes only
-- when the password really changes, and no one can remove it through the API.
create table public.first_passwords (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since   timestamptz not null default now()
);
alter table public.first_passwords enable row level security;
revoke all on public.first_passwords from anon, authenticated;
grant select on public.first_passwords to authenticated;
create policy "See your own" on public.first_passwords for select to authenticated using (user_id = (select auth.uid()));

create function private.track_first_password()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.first_passwords (user_id) values (new.id) on conflict do nothing;
  else
    delete from public.first_passwords where user_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.track_first_password() from public, anon, authenticated;

create trigger on_auth_user_first_password after insert on auth.users
  for each row when (coalesce(new.encrypted_password, '') <> '') execute function private.track_first_password();
create trigger on_auth_user_password_changed after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password) execute function private.track_first_password();

-- Everyone here now was given their password.
insert into public.first_passwords (user_id) select id from auth.users on conflict do nothing;
