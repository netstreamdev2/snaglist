-- ─────────────────────────────────────────────────────────────
-- A third workspace role, Operations (2026-12-08, the client asked)
--
-- Between User and Admin: private.has_role(org, 'operations') is true for
-- Operations and Admins, has_role(org, 'admin') stays Admins only, so
-- every existing admin check is unchanged. This migration only adds the
-- value: Postgres can't use a new enum value in the transaction that adds
-- it, so the rules that use it are in the next migration.
-- ─────────────────────────────────────────────────────────────
alter type public.member_role add value if not exists 'operations' before 'admin';
