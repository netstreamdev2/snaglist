-- The push bookkeeping is in the unexposed private schema already; lock it the same way as every other table.
alter table private.push_sent enable row level security;
revoke all on private.push_sent from public, anon, authenticated;
