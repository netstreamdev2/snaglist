"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { demoNow, isClosed, people } from "@/lib/mock-data";
import { assetsOf, clientById, clients, openTicketsAt, siteHealth, sitesOf, slaMetRate, ticketsOf, type Client, type Tier } from "@/lib/places";
import { useFlip } from "@/lib/use-flip";
import { useUrlSelection } from "@/lib/use-url-selection";
import { IconArrowRight, IconPhone, IconPlus, IconSearch } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, StatusChip } from "@/components/ui/primitives";
import { ASSET_KINDS, HealthTag, KindTile, Monogram, TierTag, healthDot, kindMeta } from "./meta";
import { SiteMap, type MapPoint } from "./site-map";

/* ─────────────────────────────────────────────────────────────
   Clients: everyone we look after. A searchable list on the left;
   the chosen client's profile on the right with their contract,
   contact, live numbers, their own map, sites, kit and tickets.
   Switching clients re-drops their pins and re-frames the map.
   ───────────────────────────────────────────────────────────── */

type Summary = { client: Client; sites: number; assets: number; open: number; faults: number; slaMet: number | null };

const summaries: Summary[] = clients.map((client) => ({
  client,
  sites: sitesOf(client.id).length,
  assets: assetsOf(client.id).length,
  open: ticketsOf(client).filter((t) => !isClosed(t.status)).length,
  faults: assetsOf(client.id).filter((x) => x.health === "fault").length,
  slaMet: slaMetRate(client),
}));

const TIERS: ("All" | Tier)[] = ["All", "Gold", "Silver", "Bronze"];

function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-4 py-3.5">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
    </div>
  );
}

function ClientRow({ s, selected, onPick }: { s: Summary; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn("card-lift group relative flex w-full items-center gap-3.5 p-3.5 text-left hover:-translate-y-0.5", selected ? "bg-forest-50" : "bg-paper")}
    >
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}
      <Monogram text={s.client.monogram} size={42} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[14.5px] font-semibold text-ink">{s.client.name}</span>
          <TierTag tier={s.client.tier} className="h-5 px-1 text-[9px]" />
        </span>
        <span className="mt-0.5 block truncate text-xs text-ink-3">
          {s.client.industry} · since {s.client.since}
        </span>
        <span className="code-tag mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-ink-3">
          <span>{s.sites} {s.sites === 1 ? "site" : "sites"}</span>
          <span className={cn(s.open > 0 && "font-semibold text-ink")}>{s.open} open</span>
          {s.faults > 0 && <span className="font-semibold text-breach">{s.faults} faults</span>}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="print-label block text-ink-3">SLA met</span>
        <span className={cn("code-tag mt-1 block text-[15px] font-semibold", s.slaMet === null ? "text-ink-3" : s.slaMet >= 90 ? "text-forest-700" : "text-risk")}>
          {s.slaMet === null ? "—" : `${s.slaMet}%`}
        </span>
      </span>
    </button>
  );
}

function Profile({ s, selectedSite, onSelectSite }: { s: Summary; selectedSite: string | null; onSelectSite: (id: string | null) => void }) {
  const { client } = s;
  const clientSites = sitesOf(client.id);
  const kit = assetsOf(client.id);
  const clientTickets = ticketsOf(client).toSorted((a, b) => Number(isClosed(a.status)) - Number(isClosed(b.status)) || b.openedAt.localeCompare(a.openedAt));
  // One map for every client: only the pins change, so it glides instead of reloading.
  const points: MapPoint[] = useMemo(
    () =>
      sitesOf(client.id).map((site) => ({
        id: site.id,
        lat: site.lat,
        lng: site.lng,
        title: site.name,
        subtitle: site.suburb,
        health: siteHealth(site),
        open: openTicketsAt(site).length,
      })),
    [client.id],
  );

  const kinds = ASSET_KINDS.map((k) => ({ k, n: kit.filter((x) => x.kind === k).length })).filter((x) => x.n > 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <section key={`head-${client.id}`} className="paper-edge panel-in bg-paper">
        <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
          <Monogram text={client.monogram} size={60} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <TierTag tier={client.tier} />
              <span className="code-tag text-[11px] text-ink-3">Urgent response within {client.slaHours}h</span>
            </div>
            <h2 className="mt-2 font-display text-[30px] leading-[1.1] font-[440] text-ink">{client.name}</h2>
            <p className="mt-1 text-[13.5px] text-ink-3">
              {client.industry} · client since {client.since}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-sand-300/70 px-5 py-4 sm:px-6">
          <span className="grid size-9 place-items-center bg-sand-100 text-[13px] font-semibold text-ink-2">
            {client.contact.name
              .split(" ")
              .map((w) => w[0])
              .join("")
              .slice(0, 2)}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[14px] font-semibold text-ink">{client.contact.name}</span>
            <span className="block text-xs text-ink-3">
              {client.contact.role} · <span className="code-tag">{client.contact.phone}</span>
            </span>
          </span>
          <button type="button" className="inline-flex h-9 items-center gap-2 border border-sand-300 px-3.5 text-[13px] font-medium text-ink transition hover:border-forest-700">
            <IconPhone size={15} className="text-forest-700" />
            Call
          </button>
          <button type="button" className="inline-flex h-9 items-center gap-2 bg-forest-700 px-3.5 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
            <IconPlus size={15} strokeWidth={2} />
            Log a call
          </button>
        </div>
        <div className="grid grid-cols-2 divide-sand-300/70 border-t border-sand-300/70 max-sm:divide-y sm:grid-cols-5 sm:divide-x">
          <Kpi label="Open tickets" value={String(s.open)} />
          <Kpi label="SLAs met" value={s.slaMet === null ? "—" : `${s.slaMet}%`} tone="text-forest-700" />
          <Kpi label="Sites" value={String(s.sites)} />
          <Kpi label="Assets" value={String(s.assets)} />
          <Kpi label="Faults" value={String(s.faults)} tone={s.faults ? "text-breach" : undefined} />
        </div>
      </section>

      {/* Their map */}
      <section className="paper-edge rise overflow-hidden bg-paper [--i:1]" aria-label={`${client.name} on the map`}>
        <SiteMap points={points} selectedId={selectedSite} onSelect={onSelectSite} className="h-[300px] sm:h-[340px]" label={`Map of ${client.name}'s sites`} padding={{ top: 70, right: 60, bottom: 50, left: 60 }} />
        <ul className="divide-y divide-sand-300/70 border-t border-sand-300/70">
          {clientSites.map((site) => {
            const health = siteHealth(site);
            const open = openTicketsAt(site).length;
            const active = selectedSite === site.id;
            return (
              <li key={site.id}>
                <div className={cn("flex items-center gap-3 px-5 py-3 transition-colors", active && "bg-forest-50")}>
                  <button type="button" onClick={() => onSelectSite(active ? null : site.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className={cn("size-2.5 shrink-0", healthDot[health])} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">{site.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {site.address}, {site.suburb}
                      </span>
                    </span>
                    <span className="code-tag shrink-0 text-[11px] text-ink-3">{open ? `${open} open` : "clear"}</span>
                  </button>
                  <Link href={`/sites?site=${site.id}`} aria-label={`Open ${site.name} in Sites & assets`} className="grid size-8 shrink-0 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-forest-700">
                    <IconArrowRight size={16} />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div key={`more-${client.id}`} className="grid gap-5 2xl:grid-cols-2">
        {/* Their kit */}
        <section className="paper-edge rise bg-paper p-5 [--i:2]" aria-labelledby="kit-title">
          <div className="flex items-baseline justify-between">
            <h3 id="kit-title" className="font-display text-[20px] font-[450] text-ink">
              What we look after
            </h3>
            <span className="code-tag text-[11px] text-ink-3">{kit.length} assets</span>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {kinds.map(({ k, n }, i) => (
              <li key={k} className="pop-in flex items-center gap-2.5 border border-sand-300/80 p-2.5" style={{ "--d": `${0.15 + i * 0.06}s` } as React.CSSProperties}>
                <KindTile kind={k} size={30} />
                <span className="min-w-0 leading-tight">
                  <span className="code-tag block text-[15px] font-semibold text-ink">{n}</span>
                  <span className="block truncate text-[11.5px] text-ink-3">{kindMeta[k].plural}</span>
                </span>
              </li>
            ))}
          </ul>
          {kit.some((x) => x.health !== "ok") && (
            <ul className="mt-4 space-y-2">
              {kit
                .filter((x) => x.health !== "ok")
                .map((x) => (
                  <li key={x.id} className="flex items-start gap-2.5 text-[13px]">
                    <HealthTag health={x.health} className="mt-px" />
                    <span className="min-w-0">
                      <span className="font-semibold text-ink">{x.name}</span>
                      {x.note && <span className="block text-xs text-ink-3">{x.note}</span>}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </section>

        {/* Their tickets */}
        <section className="paper-edge rise bg-paper p-5 [--i:3]" aria-labelledby="client-tickets-title">
          <div className="flex items-baseline justify-between">
            <h3 id="client-tickets-title" className="font-display text-[20px] font-[450] text-ink">
              Tickets
            </h3>
            <Link href="/tickets" className="text-[12.5px] font-medium text-forest-700 underline-offset-4 hover:underline">
              All tickets
            </Link>
          </div>
          {clientTickets.length ? (
            <ul className="mt-3 divide-y divide-sand-300/70">
              {clientTickets.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <Link href={`/tickets?ticket=${t.code}`} className="group flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="code-tag block text-[10.5px] font-semibold text-ink-3">
                        {t.code} · {formatWhen(t.openedAt, demoNow)}
                      </span>
                      <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{t.title}</span>
                    </span>
                    <StatusChip status={t.status} />
                    <Avatar id={t.assignee} size={24} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-3">No tickets yet.</p>
          )}
          <p className="sr-only">Assigned people: {[...new Set(clientTickets.map((t) => people[t.assignee]?.name))].join(", ")}</p>
        </section>
      </div>
    </div>
  );
}

export function ClientsExplorer() {
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState<"All" | Tier>("All");
  const [selectedId, setSelectedId] = useState<string>(summaries.toSorted((a, b) => b.open - a.open)[0]?.client.id ?? clients[0]!.id);
  const [siteId, setSiteId] = useState<string | null>(null);
  const pick = (id: string) => {
    setSelectedId(id);
    setSiteId(null);
  };

  useUrlSelection("client", selectedId, (id) => {
    if (clientById(id)) pick(id);
  });

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = summaries
    .filter((s) => tier === "All" || s.client.tier === tier)
    .filter((s) => {
      if (!words.length) return true;
      const hay = [s.client.name, s.client.industry, s.client.contact.name, ...sitesOf(s.client.id).flatMap((x) => [x.name, x.suburb])].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .toSorted((a, b) => b.open - a.open || a.client.name.localeCompare(b.client.name));
  const flipRef = useFlip(shown.map((s) => s.client.id).join("|"));
  const selected = summaries.find((s) => s.client.id === selectedId) ?? summaries[0]!;

  const totalOpen = summaries.reduce((n, s) => n + s.open, 0);
  const rated = summaries.filter((s) => s.slaMet !== null);
  const avgMet = rated.length ? Math.round(rated.reduce((n, s) => n + (s.slaMet ?? 0), 0) / rated.length) : 0;

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Our <span className="display-italic text-forest-700">clients.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Who we look after, what they have, and how we&rsquo;re doing for them.</p>
        </div>
        <button type="button" className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800">
          <IconPlus size={18} strokeWidth={2} />
          Add a client
        </button>
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="Clients" value={String(clients.length)} />
        <Kpi label="Sites" value={String(summaries.reduce((n, s) => n + s.sites, 0))} />
        <Kpi label="Open tickets" value={String(totalOpen)} />
        <Kpi label="SLAs met, average" value={`${avgMet}%`} tone="text-forest-700" />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        {/* The list */}
        <section aria-label="Clients" className="rise space-y-3 [--i:2] xl:sticky xl:top-24">
          <label className="group relative flex h-11 items-center border border-sand-300 bg-paper transition-colors focus-within:border-forest-700 hover:border-sand-500 hover:focus-within:border-forest-700">
            <span className="sr-only">Search clients</span>
            <span className="grid w-11 shrink-0 place-items-center text-ink-3 transition-colors group-focus-within:text-forest-700">
              <IconSearch size={18} />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, industry, contact or suburb…"
              className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[14px] text-ink outline-none placeholder:text-ink-3/80"
            />
          </label>
          <div role="tablist" aria-label="Contract tier" className="flex border-b border-sand-300">
            {TIERS.map((t) => {
              const active = tier === t;
              const count = t === "All" ? summaries.length : summaries.filter((s) => s.client.tier === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTier(t)}
                  className={cn("relative flex h-10 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors first:pl-0", active ? "text-ink" : "text-ink-3 hover:text-ink")}
                >
                  {t}
                  <span className={cn("code-tag text-[10.5px]", active ? "text-forest-700" : "text-ink-3")}>{count}</span>
                  <span aria-hidden="true" className={cn("absolute right-3 bottom-[-1px] h-[2px] origin-left bg-forest-700 transition-transform duration-300", active ? "scale-x-100" : "scale-x-0", t === "All" ? "left-0" : "left-3")} />
                </button>
              );
            })}
          </div>
          {shown.length ? (
            <ol className="flex flex-col gap-2">
              {shown.map((s) => (
                <li key={s.client.id} ref={flipRef(s.client.id)}>
                  <ClientRow s={s} selected={s.client.id === selected.client.id} onPick={() => pick(s.client.id)} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="pop-in border border-dashed border-sand-400 bg-paper/60 px-5 py-8 text-center text-sm text-ink-3">No clients match that.</p>
          )}
        </section>

        {/* The profile */}
        <Profile s={selected} selectedSite={siteId} onSelectSite={setSiteId} />
      </div>
    </div>
  );
}
