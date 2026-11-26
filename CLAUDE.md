# Snaglist

Our own multi-tenant ticketing / snag-list product, built from scratch: a web dashboard now, iOS and Android (Expo) next. It's meant to be rented to other companies later (SaaS), so **security and tenant isolation are core requirements, not polish**.

First customer: **Netstream Integrated Solutions**, an IT / software company that also does site work. It needs three kinds of work in one system: support calls from its customers, field jobs (technicians visiting sites), and internal dev bugs linked to GitHub. Technicians log kilometres by picking the destination on a map (road-route distance). **No GPS tracking.**

**Customers never use the system.** A customer phones in; an operations admin logs the ticket and assigns it to a technician or whoever it's for. No customer portal, no email or QR self-reporting, no triage inbox. Customers may still be notified (e.g. "fix released") and sign off on the technician's device on site.

## Repo

- `apps/web`: Next.js 16 (App Router, Cache Components, Turbopack), React 19, Tailwind 4. Run `npm run dev` from the root (port 3000).
- `supabase/migrations`: SQL schema, applied in order. Every table has row-level security.
- `supabase/seed/*.local.sql`: test logins with passwords. **Git-ignored. Never commit: the GitHub repo is public.**
- `brand/`: logo source. The logo is the user's own file; don't redraw it.
- Read `apps/web/AGENTS.md` first. **This Next.js has breaking changes.** Check `node_modules/next/dist/docs/` before writing framework code. Middleware is called **proxy** (`src/proxy.ts`).

Checks before saying something works: `npx tsc --noEmit -p apps/web` and `npm run lint`.

## Stack

Supabase (Postgres, Auth, Storage, Realtime), Vercel, Expo for mobile, Firebase only as the FCM credential behind Expo push (not a second backend). Always use the latest versions.

- Env: `apps/web/.env.local` (git-ignored) holds `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. See `.env.example`. **Never** put the secret / service_role key in a `NEXT_PUBLIC_` variable or in the repo.
- Supabase clients: `src/lib/supabase/{server,client}.ts`. Who's signed in: `getViewer()` in `src/lib/viewer.ts` (cached per request). Sign in/out: `src/app/actions/auth.ts`.
- With Cache Components on, anything that reads cookies or the session must sit behind `<Suspense>`, or the segment sets `export const instant = false` (the `(app)` layout does, for now).

## Data and security rules

- Every table is tenant-aware (`org_id`) with RLS on from the first migration. No table without policies.
- Roles per workspace, highest first: **Super Admin → Admin → User** (`member_role` enum, ordered so `role >= 'admin'` works). A **job title** ("Developer", "Field technician") is a label on the membership and never grants access.
- Admins (operations) log tickets and assign them. Admins manage Users; Super Admins manage everyone. New workspaces aren't created through the public API.
- Policy helpers live in the unexposed `private` schema as `security definer` functions with `set search_path = ''`.
- Validate input again on the server in every Server Action; never trust the client. Redirect targets are same-site paths only.

## Design rules (user's own, firm)

- **Sharp corners are the signature.** No rounded corners on buttons, inputs, cards or tiles. The radius scale is removed in `globals.css`.
- **Never pills.** Use sharp tags, or underline tabs.
- **No ticket motifs.** No notches, perforations, folded corners, stub columns, punched holes, torn edges or ticket-shaped patterns. It made the app look like an arcade or stadium ticket app. Surfaces are plain sharp rectangles with a hairline (`paper-edge`, `card-lift`). "Ticket" is still the word for a work item.
- **No generic sparkle/AI icons.** AI uses our own `AiMark` (a frame open at the top-right, with a check made of three square nodes).
- **Custom only:** our own SVG icons in `components/icons.tsx` (24px grid, 1.6 stroke, square caps, mitred joins). No icon libraries or UI kits.
- Palette: forest green (`forest-700` = #1A4F43, the logo colour), sand (beige), paper (white). Fonts: Fraunces (display), Hanken Grotesk (UI), Martian Mono (codes and numbers). Tokens live in `apps/web/src/app/globals.css`.
- Motion is a headline feature (the user's top priority), always custom, and always respects `prefers-reduced-motion` (loops stop; everything shows its final frame).

## Motion system

- No animation library: CSS keyframes and utilities in `globals.css` ("Signature motion" section), SVG strokes, and small hooks in `src/lib/motion.ts` (`useReducedMotion`, `useInView`, `usePageVisible`).
- Knobs on every utility: `--d` (delay), `--dur` (duration), `--i` (stagger index). Pen strokes use `draw` with `pathLength={1}`.
- Pieces: `AnimatedLogo` (mark wipes in, check ticks, letters rise), `RevealHeadline` (words rise, signature stroke under the accent), `SnagStory` / `SnagTicker` (a live ticket walking call → assigned → en route → on site → signed off), `Odometer` (rolling digits), `BrandPanel` (pointer-driven `--px`/`--py` for spotlight and 3D tilt).
- Sign-in hand-off: on success the button floods the screen green (`SuccessFlood`), sets the `snaglist:entrance` sessionStorage flag, then `EntryCurtain` in the `(app)` layout folds that green into the sidebar (desktop) or lifts it away (phone) while `.rise` content comes in behind.
- Loops pause when off screen or when the tab is hidden. Decorative motion is `aria-hidden`; the words beside it carry the meaning.

## Git

- Repo: https://github.com/netstreamdev2/snaglist (public). Owner and commit author: **netstreamdev2** (repo-local git config uses its GitHub no-reply email).
- **Never add `Co-Authored-By: Claude`, "Generated with Claude Code", or any AI attribution** to commits or PRs. Claude must not show up as an author or contributor.
- Commit and push only when asked. Before committing, check no secrets or `*.local.sql` files are staged.

## Plan

From the user's notes (2026-11-26), in priority order:

1. **Animations: the most important item**, on both the mobile app and the web dashboard. The sign-in page and its hand-off into the app are done (2026-11-26). Next: the dashboard itself (counters, charts drawing, live updates), then the Expo app.
2. **Roles:** Super Admin → Admin → Users with titles (e.g. Chris → Developer, John → Technician). Schema and test logins are done; a members/roles screen in Settings is next.
3. **Group chats** between users.
4. ~~Remove "External Support"~~ Done 2026-11-26: customers don't access the system, so the Inbox (portal / email / QR intake) and the QR stickers button are gone. The Support desk stays, for tickets logged from calls.
5. Open question: can Users (developers, technicians) log tickets themselves, or only admins? Ask before building ticket creation permissions.

Also queued:

- Replace mock data (`src/lib/mock-data.ts`) with real tickets, clients, sites and technicians tables, all tenant-scoped with RLS.
- Stream the signed-in user behind `<Suspense>` so app navigations are instant, then drop `instant = false`.
- Before real customers: delete the test accounts, turn on MFA for admins, set up custom SMTP, and review the Supabase security advisor.

## Decisions log

- 2026-11-25: Stack chosen; sharp corners, no pills, own AI mark; first customer defined; no GPS tracking.
- 2026-11-26: Ticket motifs removed everywhere. Supabase auth wired (email + password). Roles modelled per workspace. Repo moved to netstreamdev2; no Claude attribution in git. Customers have no access: the Inbox and QR intake were removed. The demo workspace is Netstream Integrated Solutions.
