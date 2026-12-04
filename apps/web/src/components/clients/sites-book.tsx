"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { kitFor } from "@/lib/kits";
import { isClosed, type Ticket } from "@/lib/mock-data";
import { useUrlSelection } from "@/lib/use-url-selection";
import { useMediaQuery } from "@/lib/motion";
import { monogramOf, primaryContact, type ClientRecord, type ClientSite } from "@/lib/client-types";
import { useLive } from "@/components/live/live-data";
import { IconArrowRight, IconClose, IconPhone, IconPin, IconPlus, IconSearch } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { StatusChip, slaState } from "@/components/ui/primitives";
import { SiteMap, type MapPoint } from "@/components/places/site-map";
import { AssetRows } from "./client-phase2";
import { Sheet, SiteSheet } from "./client-forms";

/* ─────────────────────────────────────────────────────────────
   Sites: every client's sites on one map (pins only: no routes, no
   distances), coloured by their open tickets' SLAs, with the number
   open on each. Search the list, pick a site: its address, hours, how
   to get in, who to ask for, and what's open there. Equipment per
   site comes in the next phase.
   ───────────────────────────────────────────────────────────── */

type Health = "ok" | "watch" | "fault";
type Row = { site: ClientSite; client: ClientRecord; open: Ticket[]; all: Ticket[]; health: Health };

const healthOf = (open: Ticket[]): Health => {
  const states = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.status !== "third_party").map((t) => slaState(t.slaMinutesLeft!, t.slaTotal!));
  return states.includes("breach") ? "fault" : states.includes("risk") ? "watch" : "ok";
};
const DOT: Record<Health, string> = { ok: "bg-forest-600", watch: "bg-risk", fault: "bg-breach" };

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-4 py-3.5">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
    </div>
  );
}

function Panel({ row, onClose, overlay }: { row: Row; onClose: () => void; overlay: boolean }) {
  const { now } = useLive();
  const { site, client } = row;
  const contact = primaryContact(client);
  const kit = kitFor(client.id);
  return (
    <aside key={site.id} className={cn("panel-in bg-paper", overlay ? "absolute top-3 right-3 bottom-3 z-10 flex w-[400px] flex-col shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_16px_32px_-12px_rgb(10_33_28/0.3)]" : "border-t border-sand-300/70")}>
      <div className="flex items-start gap-3 border-b border-sand-300/70 p-4">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center font-display text-[15px] font-semibold" style={{ background: kit.bg, color: kit.fg }}>
          {monogramOf(client.name)}
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/clients?client=${client.id}`} className="print-label text-ink-3 hover:text-forest-700">
            {client.name}
          </Link>
          <h2 className="font-display text-[22px] leading-tight font-[440] text-ink">{site.name}</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-3">{[site.address, site.suburb].filter(Boolean).join(", ") || "No address yet"}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center text-ink-3 hover:bg-sand-100 hover:text-ink">
          <IconClose size={16} />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {(site.hours || site.access) && (
          <dl className="grid gap-2 text-[13px]">
            {site.hours && (
              <div>
                <dt className="print-label text-ink-3">Hours</dt>
                <dd className="text-ink">{site.hours}</dd>
              </div>
            )}
            {site.access && (
              <div>
                <dt className="print-label text-ink-3">Getting in</dt>
                <dd className="border-l-2 border-sand-400 bg-sand-50 px-2.5 py-1.5 text-ink-2">{site.access}</dd>
              </div>
            )}
          </dl>
        )}
        {contact && (
          <div className="flex items-center gap-3 border border-sand-300/80 p-3">
            <span className="grid size-9 shrink-0 place-items-center text-[12px] font-semibold" style={{ background: kitFor(contact.id).bg, color: kitFor(contact.id).fg }}>
              {monogramOf(contact.name)}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13.5px] font-semibold text-ink">{contact.name}</span>
              <span className="block truncate text-[11.5px] text-ink-3">{contact.role ?? "Contact"}</span>
            </span>
            {contact.phone && (
              <a href={`tel:${contact.phone.replace(/\s+/g, "")}`} className="inline-flex h-8 items-center gap-1.5 border border-sand-300 px-2.5 font-mono text-[11.5px] text-ink hover:border-forest-700">
                <IconPhone size={13} className="text-forest-700" />
                {contact.phone}
              </a>
            )}
          </div>
        )}
        <section>
          <div className="flex items-baseline justify-between">
            <h3 className="print-label text-ink-3">Open here · {row.open.length}</h3>
            <span className="code-tag text-[10.5px] text-ink-3">{row.all.length} in all</span>
          </div>
          {row.open.length ? (
            <ul className="mt-2 divide-y divide-sand-300/70">
              {row.open.map((t) => (
                <li key={t.id}>
                  <Link href={`/tickets?ticket=${t.code}`} className="group flex items-center gap-2.5 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="code-tag block text-[10.5px] text-ink-3">
                        {t.code} · {formatWhen(t.openedAt, now)}
                      </span>
                      <span className="block truncate text-[13px] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{t.title}</span>
                    </span>
                    <StatusChip status={t.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-ink-3">Nothing open. All clear.</p>
          )}
        </section>
        <section>
          <div className="flex items-baseline justify-between">
            <h3 className="print-label text-ink-3">Equipment · {site.assets.length}</h3>
            <Link href={"/clients?client=" + client.id} className="text-[11.5px] font-semibold text-forest-700 hover:underline">
              Add or update
            </Link>
          </div>
          <AssetRows assets={site.assets} />
        </section>
      </div>
      <div className="flex gap-2 border-t border-sand-300/70 p-3">
        <Link href={`/tickets/new?client=${client.id}`} className="inline-flex h-10 flex-1 items-center justify-center gap-2 bg-forest-700 text-[13px] font-semibold text-paper hover:bg-forest-800">
          <IconPlus size={15} />
          Log a call
        </Link>
        <Link href={`/clients?client=${client.id}`} className="inline-flex h-10 items-center gap-1.5 border border-sand-300 px-3.5 text-[13px] font-medium text-ink hover:border-forest-700">
          Client
          <IconArrowRight size={14} />
        </Link>
      </div>
    </aside>
  );
}

export function SitesBook({ records }: { records: ClientRecord[] }) {
  const { tickets, viewer } = useLive();
  const [adding, setAdding] = useState<{ clientId: string | null; key: number } | null>(null);
  const [pickQuery, setPickQuery] = useState("");
  const [query, setQuery] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wide = useMediaQuery("(min-width: 64rem)");

  const rows: Row[] = useMemo(
    () =>
      records
        .filter((c) => !c.archived)
        .flatMap((client) =>
          client.sites.map((site) => {
            const all = tickets.filter((t) => t.siteId === site.id);
            const open = all.filter((t) => !isClosed(t.status));
            return { site, client, all, open, health: healthOf(open) };
          }),
        ),
    [records, tickets],
  );
  useUrlSelection("site", selectedId, (id) => {
    if (rows.some((r) => r.site.id === id)) setSelectedId(id);
  });

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows
    .filter((r) => !onlyOpen || r.open.length > 0)
    .filter((r) => words.every((w) => [r.site.name, r.site.suburb, r.site.address, r.client.name, ...r.client.contacts.map((k) => k.name)].join(" ").toLowerCase().includes(w)))
    .toSorted((a, b) => b.open.length - a.open.length || a.client.name.localeCompare(b.client.name) || a.site.name.localeCompare(b.site.name));
  const points: MapPoint[] = rows
    .filter((r) => r.site.lat !== null && r.site.lng !== null)
    .map((r) => ({ id: r.site.id, lat: r.site.lat!, lng: r.site.lng!, title: r.site.name, subtitle: r.client.name, health: r.health, open: r.open.length }));
  const focusIds = words.length || onlyOpen ? shown.map((r) => r.site.id) : undefined;
  const selected = rows.find((r) => r.site.id === selectedId);
  const unpinned = rows.filter((r) => r.site.lat === null).length;

  const list = (
    <div className="flex min-h-0 flex-col gap-2.5">
      <label className="group flex h-11 shrink-0 items-center border border-sand-300 bg-paper focus-within:border-forest-700">
        <span className="sr-only">Search sites</span>
        <span className="grid w-11 place-items-center text-ink-3 group-focus-within:text-forest-700">
          <IconSearch size={18} />
        </span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Site, suburb, client, contact…" className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[14px] outline-none placeholder:text-ink-3/80" />
      </label>
      <button type="button" role="checkbox" aria-checked={onlyOpen} onClick={() => setOnlyOpen((v) => !v)} className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-2">
        <span className={cn("grid size-4 place-items-center border", onlyOpen ? "border-forest-700 bg-forest-700" : "border-sand-400 bg-paper")}>{onlyOpen && <span className="size-1.5 bg-paper" />}</span>
        Only sites with open tickets
      </button>
      <ol className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {shown.map((r, i) => (
          <li key={r.site.id} className="rise" style={{ "--i": Math.min(i, 10) } as CSSProperties}>
            <button type="button" onClick={() => setSelectedId(r.site.id === selectedId ? null : r.site.id)} aria-pressed={r.site.id === selectedId} className={cn("flex w-full items-center gap-3 border p-2.5 text-left transition", r.site.id === selectedId ? "border-forest-700 bg-forest-50" : "border-sand-300/80 bg-paper hover:border-forest-700")}>
              <span className={cn("size-2.5 shrink-0", DOT[r.health])} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-ink">{r.site.name}</span>
                <span className="block truncate text-[11.5px] text-ink-3">{[r.client.name, r.site.suburb].filter(Boolean).join(" · ")}</span>
              </span>
              {r.site.lat === null && <IconPin size={14} className="shrink-0 text-sand-500" aria-label="Not on the map yet" />}
              <span className={cn("code-tag shrink-0 text-[11px]", r.open.length ? "font-semibold text-ink" : "text-ink-3")}>{r.open.length ? `${r.open.length} open` : "clear"}</span>
            </button>
          </li>
        ))}
        {!shown.length && <li className="border border-dashed border-sand-400 px-4 py-6 text-center text-[13px] text-ink-3">No sites match.</li>}
      </ol>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Sites <span className="display-italic text-forest-700">&amp; where they are.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Every client site on one map, with how to get in and what&rsquo;s open there. Add sites from a client&rsquo;s profile.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/clients" className="inline-flex h-11 items-center gap-2 border border-sand-300 bg-paper px-4 text-sm font-semibold text-ink hover:border-forest-700">
            Clients
            <IconArrowRight size={16} />
          </Link>
          {!viewer.readOnly && records.some((c) => !c.archived) && (
            <button type="button" onClick={() => setAdding({ clientId: null, key: Date.now() })} className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper hover:bg-forest-800">
              <IconPlus size={18} strokeWidth={2} />
              Add a site
            </button>
          )}
        </div>
      </header>

      {adding && !adding.clientId && (
        <Sheet open eyebrow="Add a site" title="Whose site is it?" onClose={() => setAdding(null)}>
          <input autoFocus value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="Find the client" className="h-10 w-full border border-sand-300 bg-paper px-3 text-[13.5px] outline-none focus:border-forest-700" />
          <ul className="divide-y divide-sand-300/70 border border-sand-300 bg-paper">
            {records
              .filter((c) => !c.archived && c.name.toLowerCase().includes(pickQuery.trim().toLowerCase()))
              .map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setAdding({ clientId: c.id, key: Date.now() })} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-forest-50">
                    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center font-display text-[12px] font-semibold" style={{ background: kitFor(c.id).bg, color: kitFor(c.id).fg }}>
                      {monogramOf(c.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">{c.name}</span>
                      <span className="block text-[11.5px] text-ink-3">
                        {c.sites.length} site{c.sites.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <IconArrowRight size={15} className="text-ink-3" />
                  </button>
                </li>
              ))}
          </ul>
          <p className="text-[12px] text-ink-3">A new client? Add them on the Clients page first.</p>
        </Sheet>
      )}
      {adding?.clientId && (
        <SiteSheet key={adding.key} open clientId={adding.clientId} clientName={records.find((c) => c.id === adding.clientId)?.name ?? ""} isAdmin={viewer.isAdmin} onClose={() => setAdding(null)} />
      )}

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Stat label="Sites" value={String(rows.length)} />
        <Stat label="With open tickets" value={String(rows.filter((r) => r.open.length).length)} />
        <Stat label="SLA breached" value={String(rows.filter((r) => r.health === "fault").length)} tone="text-breach" />
        <Stat label="Not on the map" value={String(unpinned)} tone={unpinned ? "text-risk" : undefined} />
      </section>

      {rows.length === 0 ? (
        <div className="paper-edge rise grid place-items-center gap-3 bg-paper px-6 py-16 text-center">
          <p className="font-display text-[24px] text-ink">No sites yet.</p>
          <p className="max-w-md text-sm text-ink-3">{viewer.isAdmin ? "Add a client, then their sites with the address and gate code. They show up here on the map." : "Once an admin adds a client, their sites show up here on the map."}</p>
          <Link href="/clients" className="mt-2 inline-flex h-10 items-center gap-2 bg-forest-700 px-4 text-[13px] font-semibold text-paper hover:bg-forest-800">
            Go to clients
          </Link>
        </div>
      ) : (
        <div className="paper-edge rise overflow-hidden bg-paper [--i:2]">
          <div className="relative h-[460px] sm:h-[540px] lg:h-[640px]">
            <div className="absolute inset-0">
              <SiteMap points={points} selectedId={selectedId} onSelect={setSelectedId} focusIds={focusIds} padding={wide ? { top: 80, right: selected ? 430 : 80, bottom: 80, left: 400 } : { top: 60, right: 50, bottom: 60, left: 50 }} className="h-full" />
            </div>
            {wide && <div className="absolute top-3 bottom-3 left-3 z-10 flex w-[360px] flex-col bg-paper/95 p-3.5 shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_16px_32px_-12px_rgb(10_33_28/0.3)] backdrop-blur-sm">{list}</div>}
            {wide && selected && <Panel row={selected} overlay onClose={() => setSelectedId(null)} />}
            <div className="absolute right-3 bottom-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 bg-paper/95 px-3 py-2 text-[11px] text-ink-2 shadow-[0_0_0_1px_rgb(16_36_31/0.1)] lg:right-auto lg:left-[384px]">
              {(["ok", "watch", "fault"] as Health[]).map((h) => (
                <span key={h} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2.5", DOT[h])} />
                  {h === "ok" ? "On track" : h === "watch" ? "At risk" : "Breached"}
                </span>
              ))}
              <span className="text-ink-3">· number = open tickets</span>
            </div>
          </div>
          {!wide && (
            <div>
              {selected && <Panel row={selected} overlay={false} onClose={() => setSelectedId(null)} />}
              <div className="flex max-h-[520px] flex-col border-t border-sand-300/70 p-4">{list}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
