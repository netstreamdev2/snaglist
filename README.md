# Snaglist

Support, field and dev tickets in one place, from the first report to the customer's sign-off.

## Repo layout

```
apps/
  web/        Next.js 16 dashboard (App Router, Tailwind 4, Cache Components)
  mobile/     Expo app (planned)
packages/     Shared code: types, validation, Supabase client (planned)
brand/        Logo source files
```

## Run the web app

Requires Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000, opens on the sign-in page
npm run build      # production build
npm run lint
```

Sign-in isn't connected yet. Any work email and password opens the dashboard. All data comes from
`apps/web/src/lib/mock-data.ts`, which is shaped like the planned Supabase tables.

## Design system

Everything visual is ours, defined in `apps/web/src/app/globals.css`.

House rules:

- **Sharp corners, always.** The radius scale is removed from the theme. The only curves are punched
  ticket notches.
- **Never pills.** Statuses are printed tags (`Tag`), filters are underline tabs, avatars are squares.
- **No generic AI sparkles.** AI features use the Snaglist AI mark (`components/brand/ai-mark.tsx`): a
  ticket stub with a constellation of punched holes.

The building blocks:

- **Ticket utilities:**
  - `ticket`: a stub, perforation and folded corner, used for list tickets, fields and the workspace stub.
  - `ticket-card`: cards torn across under their header.
  - `notch-x`: the notched sides on primary buttons.
  - `perf-edge-*`: torn-off edges.
- **Colour:** forest green (`forest-700` = logo `#1A4F43`), sand beige, paper white. Three desk colours
  (Support green, Field brass, Dev slate) are checked for colour-blind separation and contrast.
- **Type:**
  - Fraunces (soft cut) for headings.
  - Hanken Grotesk for the interface.
  - Martian Mono for codes, kilometres, times and printed labels (`print-label`).
- **Icons:** our own set in `components/icons.tsx`. They use a 24px grid, a 1.6 stroke, square caps,
  mitred corners and one soft accent fill each. Routes and branches run at right angles.
- **Logo:** `components/brand/logo.tsx` is generated from the SVG in `brand/` and recolours with `text-*`.
