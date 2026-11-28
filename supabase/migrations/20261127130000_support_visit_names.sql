-- Support visits name the Snaglist person who looked, inside the log entry itself.
-- A workspace's admins can't read platform staff profiles, so the name travels with the event.
create or replace function public.log_support_view(_org uuid, _what text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_support_access(_org) then
    raise exception 'No support access to this workspace.' using errcode = '42501';
  end if;
  insert into public.audit_events (org_id, actor, action, detail)
  values (
    _org,
    auth.uid(),
    'support.viewed',
    jsonb_build_object(
      'what', left(coalesce(_what, ''), 80),
      'by', coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'Snaglist support')
    )
  );
end;
$$;
revoke all on function public.log_support_view(uuid, text) from public, anon;
grant execute on function public.log_support_view(uuid, text) to authenticated;
