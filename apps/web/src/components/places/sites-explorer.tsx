"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { prefersReducedMotion, useMediaQuery } from "@/lib/motion";
import { assets, assetsAt, clientById, clients, openTicketsAt, siteById, siteHealth, sites, type AssetKind, type Health, type Site } from "@/lib/places";
import { useFlip } from "@/lib/use-flip";
import { useUrlSelection } from "@/lib/use-url-selection";
import { IconCalendar, IconClose, IconNavigate, IconPhone, IconPin, IconPlus, IconSearch } from "@/components/icons";
import { FilterSelect } from "@/components/ui/filter-select";
import { Odometer } from "@/components/ui/odometer";
import { StatusChip } from "@/components/ui/primitives";
import { ASSET_KINDS, HealthTag, KindTile, Monogram, formatDay, healthDot, kindMeta, warrantyExpired } from "./meta";
import { SiteMap, type MapPoint } from "./site-map";

/* ─────────────────────────────────────────────────────────────
   Sites & assets: every place we look after on a real map, and
   everything installed there. Pins drop in, problem sites breathe,
   choosing one flies the camera out from the base and slides its
   details in. The asset list below glides as you filter it.
   ───────────────────────────────────────────────────────────── */

type Row = { site: Site; clientName: string; monogram: string; health: Health; open: ReturnType<typeof openTicketsAt>; kit: typeof assets };

const tokenize = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

const rows: Row[] = sites.map((site) => {
  const client = clientById(site.clientId);
  return {
    site,
    clientName: client?.name ?? "",
    monogram: client?.monogram ?? "",
    health: siteHealth(site),
    open: openTicketsAt(site),
    kit: assetsAt(site.id),
  };
});

const points: MapPoint[] = rows.map((r) => ({
  id: r.site.id,
  lat: r.site.lat,
  lng: r.site.lng,
  title: r.site.name,
  subtitle: `${r.clientName} · ${r.site.suburb}`,
  health: r.health,
  open: r.open.length,
}));

const HEALTH_RANK: Record<Health, number> = { fault: 0, watch: 1, ok: 2 };

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="print-label text-ink-3">{label}</dt>
        <dd className="mt-0.5 text-[13.5px] text-ink">{children}</dd>
      </div>
    </div>
  );
}

/** Everything about one site, sliding in over the map (or below it on phones). */
function SitePanel({ row, onClose, overlay }: { row: Row; onClose: () => void; overlay: boolean }) {
  const { site, kit, open } = row;
  const client = clientById(site.clientId);
  return (
    <aside
      key={site.id}
      aria-label={`${site.name}, ${row.clientName}`}
      className={cn(
        "flex flex-col bg-paper",
        overlay ? "drawer-right absolute top-3 right-3 bottom-3 z-20 w-[380px] shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_24px_48px_-12px_rgb(10_33_28/0.35)]" : "panel-in border-t border-sand-300",
      )}
    >
      <div className="flex items-start gap-3 border-b border-sand-300/70 p-5">
        <Monogram text={row.monogram} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink-3">{row.clientName}</p>
          <h2 className="mt-0.5 font-display text-[22px] leading-tight font-[450] text-ink">{site.name}</h2>
          <p className="mt-1 text-xs text-ink-3">
            {site.address}, {site.suburb}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close site details" className="-mt-1 -mr-1 grid size-9 shrink-0 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink">
          <IconClose size={18} />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center gap-2">
          <HealthTag health={row.health} />
          <span className="code-tag text-[11px] text-ink-3">
            {open.length ? `${open.length} open ${open.length === 1 ? "ticket" : "tickets"}` : "No open tickets"} · {kit.length} assets
          </span>
        </div>

        <dl className="divide-y divide-sand-300/70 border-y border-sand-300/70">
          <Fact icon={<IconCalendar size={16} />} label="Hours">
            {site.hours}
          </Fact>
          <Fact icon={<IconPin size={16} />} label="Getting in">
            {site.access}
          </Fact>
          {client && (
            <Fact icon={<IconPhone size={16} />} label="Contact">
              {client.contact.name}, {client.contact.role.toLowerCase()} · <span className="code-tag text-[12px]">{client.contact.phone}</span>
            </Fact>
          )}
        </dl>

        {open.length > 0 && (
          <section>
            <h3 className="print-label mb-2 text-ink-3">Open work</h3>
            <ul className="space-y-2">
              {open.map((t, i) => (
                <li key={t.id} className="rise" style={{ "--i": i + 1 } as React.CSSProperties}>
                  <Link href={`/tickets?ticket=${t.code}`} className="group block border border-sand-300 p-3 transition hover:border-forest-700">
                    <span className="code-tag text-[11px] font-semibold text-ink">{t.code}</span>
                    <span className="mt-0.5 block text-[13.5px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{t.title}</span>
                    <span className="mt-2 block">
                      <StatusChip status={t.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="print-label mb-2 text-ink-3">Installed here</h3>
          <ul className="divide-y divide-sand-300/60 border-y border-sand-300/60">
            {kit
              .toSorted((a, b) => HEALTH_RANK[a.health] - HEALTH_RANK[b.health])
              .map((x, i) => (
                <li key={x.id} className="rise flex items-center gap-3 py-2.5" style={{ "--i": i + 2 } as React.CSSProperties}>
                  <KindTile kind={x.kind} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">{x.name}</span>
                    <span className="block truncate text-xs text-ink-3">{x.model}</span>
                  </span>
                  <span className={cn("size-2 shrink-0", healthDot[x.health])} title={x.health} />
                </li>
              ))}
          </ul>
        </section>
      </div>

      <div className="flex gap-2 border-t border-sand-300 p-4">
        <button type="button" className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
          Log a call here
        </button>
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${site.lat},${site.lng}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 flex-1 items-center justify-center gap-2 border border-sand-300 text-[13px] font-medium text-ink transition hover:border-forest-700"
        >
          <IconNavigate size={15} className="text-forest-700" />
          Directions
        </a>
      </div>
    </aside>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
    </div>
  );
}

export function SitesExplorer() {
  const [query, setQuery] = useState("");
  const [client, setClient] = useState("all");
  const [health, setHealth] = useState<"all" | Health>("all");
  const [openOnly, setOpenOnly] = useState(false);
  const [kind, setKind] = useState<"all" | AssetKind>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wide = useMediaQuery("(min-width: 64rem)");
  const mapCard = useRef<HTMLDivElement>(null);

  useUrlSelection("site", selectedId, (id) => {
    if (siteById(id)) setSelectedId(id);
  });

  const words = useMemo(() => tokenize(query), [query]);
  const filtering = client !== "all" || health !== "all" || openOnly || words.length > 0;

  const matching = useMemo(
    () =>
      rows.filter((r) => {
        if (client !== "all" && r.site.clientId !== client) return false;
        if (health !== "all" && r.health !== health) return false;
        if (openOnly && !r.open.length) return false;
        if (words.length) {
          const hay = [r.site.name, r.site.suburb, r.site.address, r.clientName, ...r.site.areas, ...r.kit.flatMap((x) => [x.name, x.model, kindMeta[x.kind].label])].join(" ").toLowerCase();
          if (!words.every((w) => hay.includes(w))) return false;
        }
        return true;
      }),
    [client, health, openOnly, words],
  );

  const focusIds = useMemo(() => (filtering ? matching.map((r) => r.site.id) : undefined), [filtering, matching]);
  const selected = rows.find((r) => r.site.id === selectedId) ?? null;

  const visibleSiteIds = new Set(matching.map((r) => r.site.id));
  const kitInView = assets.filter((x) => visibleSiteIds.has(x.siteId));
  const kitShown = kitInView
    .filter((x) => kind === "all" || x.kind === kind)
    .toSorted((a, b) => HEALTH_RANK[a.health] - HEALTH_RANK[b.health] || a.name.localeCompare(b.name));
  const flipRef = useFlip(kitShown.map((x) => x.id).join("|"));

  function focusSite(id: string) {
    setSelectedId(id);
    mapCard.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
  }

  const faults = assets.filter((x) => x.health === "fault").length;
  const expired = assets.filter((x) => warrantyExpired(x.warrantyUntil)).length;

  const filters = (
    <div className="space-y-2.5">
      <label className="group relative flex h-11 items-center border border-sand-300 bg-paper transition-colors focus-within:border-forest-700 hover:border-sand-500 hover:focus-within:border-forest-700">
        <span className="sr-only">Search sites and assets</span>
        <span className="grid w-11 shrink-0 place-items-center text-ink-3 transition-colors group-focus-within:text-forest-700">
          <IconSearch size={18} />
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Site, suburb, client or equipment…"
          className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[14px] text-ink outline-none placeholder:text-ink-3/80 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="pop-in mr-1 grid size-9 place-items-center text-ink-3 hover:text-ink">
            <IconClose size={16} />
          </button>
        )}
      </label>
      <div className="flex flex-wrap gap-2">
        <FilterSelect label="Client" value={client} fallback="all" onChange={setClient} options={[{ value: "all", label: "All" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
        <FilterSelect
          label="Health"
          value={health}
          fallback="all"
          onChange={setHealth}
          options={[
            { value: "all", label: "Any" },
            { value: "fault", label: "Fault" },
            { value: "watch", label: "Keep an eye on" },
            { value: "ok", label: "Healthy" },
          ]}
        />
        <button
          type="button"
          aria-pressed={openOnly}
          onClick={() => setOpenOnly((v) => !v)}
          className={cn("inline-flex h-10 items-center gap-2 border px-3 text-[13px] font-medium transition-colors", openOnly ? "border-forest-700 bg-forest-50 text-forest-800" : "border-sand-300 bg-paper text-ink-2 hover:border-sand-500")}
        >
          <span className={cn("grid size-4 place-items-center border transition-colors", openOnly ? "border-forest-700 bg-forest-700" : "border-sand-500")}>
            {openOnly && <span className="pop-in size-1.5 bg-paper" />}
          </span>
          Open work only
        </button>
      </div>
      <p className="code-tag text-[11px] text-ink-3" aria-live="polite">
        {matching.length} of {rows.length} sites
      </p>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Sites <span className="display-italic text-forest-700">&amp; assets.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Every place we look after, and everything installed there.</p>
        </div>
        <button type="button" className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800">
          <IconPlus size={18} strokeWidth={2} />
          Add a site
        </button>
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Stat label="Sites" value={String(sites.length)} />
        <Stat label="Assets" value={String(assets.length)} />
        <Stat label="Faults right now" value={String(faults)} tone="text-breach" />
        <Stat label="Out of warranty" value={String(expired)} tone="text-risk" />
      </section>

      {/* The map */}
      <div ref={mapCard} className="paper-edge rise overflow-hidden bg-paper [--i:2]">
        {!wide && <div className="border-b border-sand-300/70 p-4">{filters}</div>}
        <div className="relative h-[440px] sm:h-[520px] lg:h-[620px]">
          <SiteMap
            points={points}
            selectedId={selectedId}
            onSelect={setSelectedId}
            focusIds={focusIds}
            padding={wide ? { top: 80, right: selected ? 430 : 80, bottom: 80, left: 400 } : { top: 60, right: 50, bottom: 60, left: 50 }}
            className="absolute inset-0"
          />

          {wide && (
            <div className="panel-in absolute top-3 left-3 z-10 w-[360px] bg-paper/95 p-4 shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_16px_32px_-12px_rgb(10_33_28/0.3)] backdrop-blur-sm">
              {filters}
            </div>
          )}

          <div className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 bg-paper/95 px-3 py-2 text-[11px] text-ink-2 shadow-[0_0_0_1px_rgb(16_36_31/0.1)]">
            {(["ok", "watch", "fault"] as Health[]).map((h) => (
              <span key={h} className="inline-flex items-center gap-1.5">
                <span className={cn("size-2.5", healthDot[h])} />
                {h === "ok" ? "Healthy" : h === "watch" ? "Keep an eye on" : "Fault"}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 bg-forest-950" />
              Base
            </span>
            <span className="text-ink-3">· number = open tickets</span>
          </div>

          {wide && selected && <SitePanel row={selected} overlay onClose={() => setSelectedId(null)} />}
        </div>
        {!wide && selected && <SitePanel row={selected} overlay={false} onClose={() => setSelectedId(null)} />}
      </div>

      {/* Every asset */}
      <section aria-labelledby="assets-title" className="rise space-y-4 [--i:3]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="assets-title" className="font-display text-[26px] leading-tight font-[440] text-ink">
              Every asset
            </h2>
            <p className="mt-1 text-[13px] text-ink-3">{filtering ? "At the sites that match your filters." : "Faults first. Pick one to see its site on the map."}</p>
          </div>
        </div>

        <div role="tablist" aria-label="Equipment type" className="no-scrollbar flex overflow-x-auto border-b border-sand-300">
          {(["all", ...ASSET_KINDS] as const).map((k) => {
            const count = k === "all" ? kitInView.length : kitInView.filter((x) => x.kind === k).length;
            if (k !== "all" && !count) return null;
            const active = kind === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setKind(k)}
                className={cn("relative flex h-11 shrink-0 items-center gap-2 px-3.5 text-[13.5px] font-medium transition-colors first:pl-0", active ? "text-ink" : "text-ink-3 hover:text-ink")}
              >
                {k === "all" ? "All" : kindMeta[k].plural}
                <span className={cn("code-tag text-[11px]", active ? "text-forest-700" : "text-ink-3")}>{count}</span>
                <span aria-hidden="true" className={cn("absolute right-3.5 bottom-[-1px] h-[2px] origin-left bg-forest-700 transition-transform duration-300", active ? "scale-x-100" : "scale-x-0", k === "all" ? "left-0" : "left-3.5")} />
              </button>
            );
          })}
        </div>

        {kitShown.length ? (
          <ol className="flex flex-col gap-2">
            {kitShown.map((x) => {
              const site = siteById(x.siteId);
              const clientName = site ? (clientById(site.clientId)?.name ?? "") : "";
              const expiredNow = warrantyExpired(x.warrantyUntil);
              return (
                <li key={x.id} ref={flipRef(x.id)}>
                  <button
                    type="button"
                    onClick={() => site && focusSite(site.id)}
                    className="card-lift group grid w-full gap-x-6 gap-y-2 bg-paper p-3.5 text-left hover:-translate-y-0.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px_130px_150px] lg:items-center"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <KindTile kind={x.kind} />
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{x.name}</span>
                        <span className="code-tag block truncate text-[10.5px] text-ink-3">
                          {x.model} · {x.serial}
                        </span>
                      </span>
                    </span>
                    <span className="min-w-0 pl-[46px] text-[13px] lg:pl-0">
                      <span className="block truncate text-ink-2">{site?.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {clientName} · {site?.suburb}
                      </span>
                    </span>
                    <span className="pl-[46px] text-xs text-ink-3 lg:pl-0">
                      <span className="print-label block">Serviced</span>
                      {formatDay(x.lastService)}
                    </span>
                    <span className={cn("pl-[46px] text-xs lg:pl-0", expiredNow ? "text-risk" : "text-ink-3")}>
                      <span className="print-label block">Warranty</span>
                      {x.warrantyUntil === "—" ? "None" : expiredNow ? `Ended ${formatDay(x.warrantyUntil)}` : `Until ${formatDay(x.warrantyUntil)}`}
                    </span>
                    <span className="pl-[46px] lg:pl-0 lg:text-right">
                      <HealthTag health={x.health} />
                    </span>
                    {x.note && <span className="text-xs text-ink-3 lg:col-span-5 lg:pl-[46px]">{x.note}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="pop-in border border-dashed border-sand-400 bg-paper/60 px-6 py-10 text-center text-sm text-ink-3">No assets at the sites that match.</p>
        )}
      </section>
    </div>
  );
}
