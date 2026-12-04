-- Only admins add clients (2026-12-04). Everyone still logs tickets: one for a
-- company that isn't on the list keeps the name as text, and joins the client
-- when an admin adds it. Members still add sites and contacts to a client.

drop policy "Members add clients" on public.clients;
create policy "Admins add clients" on public.clients for insert to authenticated
  with check (private.has_role(org_id, 'admin') and archived_at is null);

-- Tickets that already name this client link to it (link_ticket_client() does the site).
create function private.link_waiting_tickets()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.tickets t set client_id = new.id
  where t.org_id = new.org_id and t.client_id is null and lower(btrim(t.client)) = lower(btrim(new.name));
  return null;
end;
$$;
revoke all on function private.link_waiting_tickets() from public, anon, authenticated;
create trigger clients_link_waiting after insert on public.clients for each row execute function private.link_waiting_tickets();
