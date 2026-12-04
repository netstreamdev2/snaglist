"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { kitFor } from "@/lib/kits";
import { localTime } from "@/lib/local-time";
import { isClosed, type Ticket } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import { useFlip } from "@/lib/use-flip";
import { useUrlSelection } from "@/lib/use-url-selection";
import { CLIENT_STATUS, monogramOf, primaryContact, type ClientContact, type ClientRecord, type ClientSite, type ClientStatus } from "@/lib/client-types";
import { useLive } from "@/components/live/live-data";
import { IconArrowRight, IconMail, IconPhone, IconPin, IconPlus, IconSearch, IconSliders } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, StatusChip, slaState } from "@/components/ui/primitives";
import { SiteMap, type MapPoint } from "@/components/places/site-map";
import { ClientSheet, ContactSheet, SiteSheet } from "./client-forms";
import { AssetSheet, ContractSheet, EquipmentSection, MyFollowUps, RelationshipLog, ServiceCard } from "./client-phase2";
import type { ClientContract, SiteAsset } from "@/lib/client-types";
import type { Level, Person } from "@/lib/mock-data";

/* ─────────────────────────────────────────────────────────────
   Clients (CRM phase 1): everyone we look after, on real records.
   A searchable list on the left; the chosen client's profile on the
   right: status and account manager, the people we talk to there,
   their sites on the map, every ticket, and what happened lately.
   Anyone adds a client, contact or site; admins edit and archive.
   ───────────────────────────────────────────────────────────── */

type Health = "ok" | "watch" | "fault";
let liveSeq = 0;
type Summary = { client: ClientRecord; tickets: Ticket[]; open: number; breached: number; slaMet: number | null; lastMs: number | null };

const STATUS_TABS: ("all" | ClientStatus)[] = ["all", "active", "prospect", "on_hold", "former"];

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

function ClientMark({ client, size = 42 }: { client: ClientRecord; size?: number }) {
  const kit = kitFor(client.id);
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center font-display font-semibold shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)]" style={{ width: size, height: size, fontSize: Math.round(size * 0.36), background: kit.bg, color: kit.fg }}>
      {monogramOf(client.name)}
    </span>
  );
}

function StatusTag({ status }: { status: ClientStatus }) {
  const s = CLIENT_STATUS[status];
  return (
    <span className="print-label inline-flex h-6 shrink-0 items-center gap-1.5 border px-1.5" style={{ borderColor: s.tone, color: s.tone }}>
      <span className="size-1.5" style={{ background: s.tone }} />
      {s.label}
    </span>
  );
}

const healthOf = (open: Ticket[]): Health => {
  const states = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.status !== "third_party").map((t) => slaState(t.slaMinutesLeft!, t.slaTotal!));
  return states.includes("breach") ? "fault" : states.includes("risk") ? "watch" : "ok";
};

function ClientRow({ s, selected, onPick }: { s: Summary; selected: boolean; onPick: () => void }) {
  const contact = primaryContact(s.client);
  return (
    <button type="button" onClick={onPick} aria-pressed={selected} className={cn("card-lift group relative flex w-full items-center gap-3.5 p-3.5 text-left hover:-translate-y-0.5", selected ? "bg-forest-50" : "bg-paper", s.client.archived && "opacity-60")}>
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}
      <ClientMark client={s.client} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[14.5px] font-semibold text-ink">{s.client.name}</span>
          {s.client.status !== "active" && <StatusTag status={s.client.status} />}
        </span>
        <span className="mt-0.5 block truncate text-xs text-ink-3">{[s.client.industry, contact?.name].filter(Boolean).join(" · ") || "No details yet"}</span>
        <span className="code-tag mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-ink-3">
          <span>
            {s.client.sites.length} {s.client.sites.length === 1 ? "site" : "sites"}
          </span>
          <span className={cn(s.open > 0 && "font-semibold text-ink")}>{s.open} open</span>
          {s.breached > 0 && <span className="font-semibold text-breach">{s.breached} breached</span>}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="print-label block text-ink-3">SLA met</span>
        <span className={cn("code-tag mt-1 block text-[15px] font-semibold", s.slaMet === null ? "text-ink-3" : s.slaMet >= 90 ? "text-forest-700" : "text-risk")}>{s.slaMet === null ? "—" : `${s.slaMet}%`}</span>
      </span>
    </button>
  );
}

type EventRow = { id: number; ticket_id: string; kind: string; actor: string | null; detail: Record<string, unknown>; at: string };

/** What happened with this client lately: their tickets' history, newest first. */
function Activity({ tickets }: { tickets: Ticket[] }) {
  const { people, now, live } = useLive();
  const ids = tickets.map((t) => t.id).filter((x) => !x.startsWith("t-"));
  const key = ids.join(",");
  const [rows, setRows] = useState<{ key: string; list: EventRow[] }>({ key: "", list: [] });
  useEffect(() => {
    if (!live || !key) return;
    let alive = true;
    createClient()
      .from("ticket_events")
      .select("id, ticket_id, kind, actor, detail, at")
      .in("ticket_id", key.split(","))
      .order("at", { ascending: false })
      .limit(14)
      .then(({ data }) => alive && setRows({ key, list: (data ?? []) as EventRow[] }));
    return () => {
      alive = false;
    };
  }, [live, key]);
  const list = rows.key === key ? rows.list : [];
  const code = (id: string) => tickets.find((t) => t.id === id)?.code ?? "";
  const say = (e: EventRow) => {
    const d = e.detail;
    if (e.kind === "created") return "logged it";
    if (e.kind === "update") return `posted: “${String(d.body ?? "").slice(0, 90)}”`;
    if (e.kind === "assigned") return "changed the team";
    if (e.kind === "priority") return `made it ${String(d.to)}`;
    if (e.kind === "attachment") return d.what === "voice" ? "added a voice note" : "added a photo";
    if (e.kind === "customer_message") return d.from_customer ? `heard from ${String(d.name ?? "the customer")}: “${String(d.body ?? "").slice(0, 90)}”` : "wrote to the customer";
    if (e.kind === "customer_link") return d.action === "revoked" ? "stopped the customer link" : "shared it with the customer";
    if (e.kind === "signoff") return d.signed ? `signed off by ${String(d.name ?? "the client")}${typeof d.rating === "number" ? ` · ${d.rating}/5` : ""}` : "closed it without a client signature";
    if (e.kind === "sla_risk") return "SLA at risk";
    if (e.kind === "sla_breached") return "SLA breached";
    if (e.kind === "status") return d.reopened ? "reopened it" : d.to === "done" ? "closed it" : `moved it to ${String(d.to).replace("_", " ")}`;
    return e.kind;
  };
  if (!list.length) return <p className="mt-3 text-sm text-ink-3">Nothing yet. Their tickets&rsquo; history shows up here.</p>;
  return (
    <ol className="mt-3 space-y-3">
      {list.map((e, i) => (
        <li key={e.id} className="rise flex gap-3" style={{ "--i": i } as CSSProperties}>
          {e.actor ? <Avatar id={e.actor} size={24} /> : <span className="size-6 shrink-0 bg-sand-200" />}
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <p>
              <span className="font-semibold text-ink">{e.actor ? (people[e.actor]?.name.split(" ")[0] ?? "Someone") : "Snaglist"}</span> <span className="text-ink-2">{say(e)}</span>
            </p>
            <p className="code-tag mt-0.5 text-[10.5px] text-ink-3">
              <Link href={`/tickets?ticket=${code(e.ticket_id)}`} className="hover:text-forest-700 hover:underline">
                {code(e.ticket_id)}
              </Link>{" "}
              · {formatWhen(localTime(e.at), now)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

type Sheet =
  | { kind: "client"; client?: ClientRecord }
  | { kind: "contact"; contact?: ClientContact }
  | { kind: "site"; site?: ClientSite }
  | { kind: "contract"; contract?: ClientContract }
  | { kind: "asset"; site: ClientSite; asset?: SiteAsset }
  | null;

function Profile({ s, isAdmin, canAdd, onSheet, workspaceSla, staff }: { s: Summary; isAdmin: boolean; canAdd: boolean; onSheet: (sheet: Sheet) => void; workspaceSla: Partial<Record<Level, number>>; staff: Person[] }) {
  const { client } = s;
  const { people, now } = useLive();
  const [siteId, setSiteId] = useState<string | null>(null);
  const manager = client.manager ? people[client.manager] : undefined;
  const openBySite = (id: string) => s.tickets.filter((t) => t.siteId === id && !isClosed(t.status));
  const points: MapPoint[] = client.sites
    .filter((x) => x.lat !== null && x.lng !== null)
    .map((x) => ({ id: x.id, lat: x.lat!, lng: x.lng!, title: x.name, subtitle: x.suburb ?? undefined, health: healthOf(openBySite(x.id)), open: openBySite(x.id).length }));
  const ordered = s.tickets.toSorted((a, b) => Number(isClosed(a.status)) - Number(isClosed(b.status)) || b.openedAt.localeCompare(a.openedAt));

  return (
    <div className="space-y-5">
      <section key={`head-${client.id}`} className="paper-edge panel-in bg-paper">
        <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
          <ClientMark client={client} size={60} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag status={client.status} />
              {client.archived && <span className="print-label border border-sand-400 px-1.5 py-0.5 text-ink-3">Archived</span>}
              {client.tags.map((t) => (
                <span key={t} className="print-label border border-sand-300 bg-sand-50 px-1.5 py-0.5 text-ink-2">
                  {t}
                </span>
              ))}
            </div>
            <h2 className="mt-2 font-display text-[30px] leading-[1.1] font-[440] text-ink">{client.name}</h2>
            <p className="mt-1 text-[13.5px] text-ink-3">{[client.industry, client.since ? `client since ${client.since.slice(0, 4)}` : null, client.address].filter(Boolean).join(" · ") || "No details yet"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <button type="button" onClick={() => onSheet({ kind: "client", client })} className="inline-flex h-9 items-center gap-2 border border-sand-300 px-3.5 text-[13px] font-medium text-ink transition hover:border-forest-700">
                <IconSliders size={15} className="text-forest-700" />
                Edit
              </button>
            )}
            {canAdd && !client.archived && (
              <Link href={`/tickets/new?client=${client.id}`} className="inline-flex h-9 items-center gap-2 bg-forest-700 px-3.5 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
                <IconPlus size={15} strokeWidth={2} />
                Log a call
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-sand-300/70 px-5 py-3.5 sm:px-6">
          <span className="flex items-center gap-2.5">
            {manager ? <Avatar id={manager.id} size={28} /> : <span className="size-7 border border-dashed border-sand-400" />}
            <span className="leading-tight">
              <span className="print-label block text-ink-3">Account manager</span>
              <span className="block text-[13.5px] font-semibold text-ink">{manager?.name ?? "Nobody yet"}</span>
            </span>
          </span>
          {client.phone && (
            <a href={`tel:${client.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-2 font-mono text-[12.5px] text-ink hover:text-forest-700">
              <IconPhone size={15} className="text-forest-700" />
              {client.phone}
            </a>
          )}
          {client.email && (
            <a href={`mailto:${client.email}`} className="inline-flex items-center gap-2 text-[13px] text-ink hover:text-forest-700">
              <IconMail size={15} className="text-forest-700" />
              {client.email}
            </a>
          )}
        </div>
        <div className="grid grid-cols-2 divide-sand-300/70 border-t border-sand-300/70 max-sm:divide-y sm:grid-cols-5 sm:divide-x">
          <Kpi label="Open tickets" value={String(s.open)} tone={s.breached ? "text-breach" : undefined} />
          <Kpi label="SLAs met" value={s.slaMet === null ? "—" : `${s.slaMet}%`} tone="text-forest-700" />
          <Kpi label="All tickets" value={String(s.tickets.length)} />
          <Kpi label="Sites" value={String(client.sites.length)} />
          <div className="px-4 py-3.5">
            <p className="print-label text-ink-3">Last call</p>
            <p className="mt-1.5 font-mono text-[13px] leading-tight text-ink">{s.lastMs ? formatWhen(localTime(s.lastMs), now) : "Never"}</p>
          </div>
        </div>
        {client.notes && <p className="border-t border-sand-300/70 px-5 py-3.5 text-[13.5px] leading-relaxed whitespace-pre-line text-ink-2 sm:px-6">{client.notes}</p>}
      </section>

      {/* Their sites */}
      <section className="paper-edge rise overflow-hidden bg-paper [--i:1]" aria-label={`${client.name}'s sites`}>
        {points.length === 0 && client.sites.length > 0 && <p className="border-b border-sand-300/70 bg-sand-50 px-5 py-3 text-[12.5px] text-ink-3">None of their sites is on the map yet. {isAdmin ? "Edit a site and find its address to drop the pin." : "An admin can find each address to drop the pin."}</p>}
        {points.length > 0 && <SiteMap points={points} selectedId={siteId} onSelect={setSiteId} className="h-[280px] sm:h-[320px]" label={`Map of ${client.name}'s sites`} padding={{ top: 70, right: 60, bottom: 50, left: 60 }} />}
        <div className="flex items-baseline justify-between border-t border-sand-300/70 px-5 pt-4 first:border-t-0">
          <h3 className="font-display text-[20px] font-[450] text-ink">Sites</h3>
          {canAdd && !client.archived && (
            <button type="button" onClick={() => onSheet({ kind: "site" })} className="text-[12.5px] font-semibold text-forest-700 underline-offset-4 hover:underline">
              Add a site
            </button>
          )}
        </div>
        {client.sites.length ? (
          <ul className="mt-2 divide-y divide-sand-300/70 border-t border-sand-300/70">
            {client.sites.map((site) => {
              const open = openBySite(site.id);
              const health = healthOf(open);
              const active = siteId === site.id;
              return (
                <li key={site.id} className={cn("flex items-start gap-3 px-5 py-3 transition-colors", active && "bg-forest-50")}>
                  <button type="button" onClick={() => setSiteId(active ? null : site.id)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    <span className={cn("mt-1.5 size-2.5 shrink-0", health === "fault" ? "bg-breach" : health === "watch" ? "bg-risk" : "bg-forest-600")} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">{site.name}</span>
                      <span className="block truncate text-xs text-ink-3">{[site.address, site.suburb].filter(Boolean).join(", ") || "No address yet"}</span>
                      {(site.hours || site.access) && <span className="mt-1 block text-[11.5px] text-ink-3">{[site.hours, site.access].filter(Boolean).join(" · ")}</span>}
                    </span>
                    <span className="code-tag shrink-0 pt-0.5 text-[11px] text-ink-3">{open.length ? `${open.length} open` : "clear"}</span>
                  </button>
                  {site.lat === null && <IconPin size={15} className="mt-1 shrink-0 text-sand-500" aria-label="Not on the map yet" />}
                  {isAdmin && (
                    <button type="button" onClick={() => onSheet({ kind: "site", site })} aria-label={`Edit ${site.name}`} className="grid size-8 shrink-0 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-forest-700">
                      <IconSliders size={15} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pt-2 pb-5 text-sm text-ink-3">No sites yet. Add where the work happens, with the gate code.</p>
        )}
      </section>

      <ServiceCard client={client} isAdmin={isAdmin} workspaceSla={workspaceSla} onContract={(contract) => onSheet({ kind: "contract", contract })} />

      {/* The people there */}
      <section className="paper-edge rise bg-paper p-5 [--i:2]" aria-labelledby="contacts-title">
        <div className="flex items-baseline justify-between">
          <h3 id="contacts-title" className="font-display text-[20px] font-[450] text-ink">
            Who we talk to
          </h3>
          {canAdd && !client.archived && (
            <button type="button" onClick={() => onSheet({ kind: "contact" })} className="text-[12.5px] font-semibold text-forest-700 underline-offset-4 hover:underline">
              Add a contact
            </button>
          )}
        </div>
        {client.contacts.length ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {client.contacts.map((k, i) => (
              <li key={k.id} className="pop-in flex gap-3 border border-sand-300/80 p-3" style={{ "--d": `${0.05 + i * 0.05}s` } as CSSProperties}>
                <span className="grid size-9 shrink-0 place-items-center text-[12.5px] font-semibold" style={{ background: kitFor(k.id).bg, color: kitFor(k.id).fg }}>
                  {monogramOf(k.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-ink">{k.name}</span>
                    {k.isPrimary && <span className="print-label border border-forest-700 px-1 text-[9px] text-forest-700">Primary</span>}
                  </p>
                  {k.role && <p className="truncate text-xs text-ink-3">{k.role}</p>}
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                    {k.phone && (
                      <a href={`tel:${k.phone.replace(/\s+/g, "")}`} className="font-mono text-ink-2 hover:text-forest-700">
                        {k.phone}
                      </a>
                    )}
                    {k.email && (
                      <a href={`mailto:${k.email}`} className="truncate text-ink-2 hover:text-forest-700">
                        {k.email}
                      </a>
                    )}
                  </p>
                  {k.notes && <p className="mt-1 text-[11.5px] text-ink-3">{k.notes}</p>}
                </div>
                {isAdmin && (
                  <button type="button" onClick={() => onSheet({ kind: "contact", contact: k })} aria-label={`Edit ${k.name}`} className="grid size-8 shrink-0 place-items-center self-start text-ink-3 transition hover:bg-sand-100 hover:text-forest-700">
                    <IconSliders size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-3">No contacts yet. Add the person who usually calls.</p>
        )}
      </section>

      <RelationshipLog key={`log-${client.id}`} client={client} people={staff} readOnly={!canAdd} />
      <EquipmentSection client={client} canAdd={canAdd && !client.archived} onAsset={(site, asset) => onSheet({ kind: "asset", site, asset })} />

      <div className="grid gap-5 2xl:grid-cols-2">
        <section className="paper-edge rise bg-paper p-5 [--i:3]" aria-labelledby="client-tickets-title">
          <div className="flex items-baseline justify-between">
            <h3 id="client-tickets-title" className="font-display text-[20px] font-[450] text-ink">
              Tickets
            </h3>
            <span className="code-tag text-[11px] text-ink-3">
              {s.open} open · {s.tickets.length} in all
            </span>
          </div>
          {ordered.length ? (
            <ul className="mt-3 max-h-[420px] divide-y divide-sand-300/70 overflow-y-auto">
              {ordered.map((t) => (
                <li key={t.id}>
                  <Link href={`/tickets?ticket=${t.code}`} className="group flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="code-tag block text-[10.5px] font-semibold text-ink-3">
                        {t.code} · {formatWhen(t.openedAt, now)}
                        {t.site ? ` · ${t.site}` : ""}
                      </span>
                      <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{t.title}</span>
                    </span>
                    <StatusChip status={t.status} />
                    {t.assignee ? <Avatar id={t.assignee} size={24} /> : <span className="size-6" />}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-3">No tickets yet.</p>
          )}
        </section>
        <section className="paper-edge rise bg-paper p-5 [--i:4]" aria-labelledby="client-activity-title">
          <h3 id="client-activity-title" className="font-display text-[20px] font-[450] text-ink">
            Lately
          </h3>
          <Activity tickets={s.tickets} />
        </section>
      </div>
    </div>
  );
}

export function ClientsBook({ records, isAdmin, readOnly, orgId, workspaceSla }: { records: ClientRecord[]; isAdmin: boolean; readOnly: boolean; orgId: string; workspaceSla: Partial<Record<Level, number>> }) {
  const router = useRouter();
  const { tickets, people, viewer } = useLive();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | ClientStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [sheetKey, setSheetKey] = useState(0);
  const canAdd = !readOnly;

  // Anyone changing a client, contact or site (here, another browser, the phone) refreshes the page.
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => router.refresh(), 300);
    };
    const ch = supabase
      .channel(`clients-live:${++liveSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_contacts" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_sites" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "site_assets" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_contracts" }, refresh)
      .subscribe();
    return () => {
      window.clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [router]);

  const summaries: Summary[] = useMemo(
    () =>
      records.map((client) => {
        const mine = tickets.filter((t) => t.clientId === client.id);
        const open = mine.filter((t) => !isClosed(t.status));
        const closed = mine.filter((t) => t.slaResult);
        const created = mine.map((t) => t.createdAtMs ?? 0).filter(Boolean);
        return {
          client,
          tickets: mine,
          open: open.length,
          breached: open.filter((t) => (t.slaMinutesLeft ?? 1) < 0 && t.status !== "third_party").length,
          slaMet: closed.length ? Math.round((closed.filter((t) => t.slaResult?.met).length / closed.length) * 100) : null,
          lastMs: created.length ? Math.max(...created) : null,
        };
      }),
    [records, tickets],
  );

  useUrlSelection("client", selectedId, (id) => {
    if (records.some((c) => c.id === id)) setSelectedId(id);
  });

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = summaries
    .filter((s) => (tab === "all" ? !s.client.archived : s.client.status === tab && !s.client.archived))
    .filter((s) => {
      if (!words.length) return true;
      const c = s.client;
      const hay = [c.name, c.industry, c.phone, c.email, c.address, ...c.tags, ...c.contacts.flatMap((k) => [k.name, k.role, k.phone, k.email]), ...c.sites.flatMap((x) => [x.name, x.suburb, x.address])].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .toSorted((a, b) => b.open - a.open || a.client.name.localeCompare(b.client.name));
  const flipRef = useFlip(shown.map((s) => s.client.id).join("|"));
  const selected = summaries.find((s) => s.client.id === selectedId) ?? shown[0] ?? summaries[0];

  const live = summaries.filter((s) => !s.client.archived);
  const rated = live.filter((s) => s.slaMet !== null);
  const avgMet = rated.length ? Math.round(rated.reduce((n, s) => n + (s.slaMet ?? 0), 0) / rated.length) : null;
  const unlinked = tickets.filter((t) => !t.clientId && t.client && !t.id.startsWith("t-")).length;

  const open = (next: Sheet) => {
    setSheetKey((k) => k + 1);
    setSheet(next);
  };
  const peopleList = Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id));

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Our <span className="display-italic text-forest-700">clients.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Who we look after, who we talk to there, where their sites are, and how we&rsquo;re doing for them.</p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => open({ kind: "client" })} className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800">
            <IconPlus size={18} strokeWidth={2} />
            Add a client
          </button>
        )}
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="Active clients" value={String(live.filter((s) => s.client.status === "active").length)} />
        <Kpi label="Sites" value={String(live.reduce((n, s) => n + s.client.sites.length, 0))} />
        <Kpi label="Open tickets" value={String(live.reduce((n, s) => n + s.open, 0))} />
        <Kpi label="SLAs met, average" value={avgMet === null ? "—" : `${avgMet}%`} tone="text-forest-700" />
      </section>
      {!readOnly && <MyFollowUps orgId={orgId} />}
      {unlinked > 0 && (
        <p className="rise border-l-2 border-risk bg-[#fbf4e1] px-4 py-2.5 text-[13px] text-[#5c4510]">
          {unlinked} ticket{unlinked === 1 ? " names a client" : "s name clients"} not on the list yet. {isAdmin ? "Add the client with the same name and they link themselves." : "They link themselves once an admin adds the client."}
        </p>
      )}

      {records.length === 0 ? (
        <div className="paper-edge rise grid place-items-center gap-3 bg-paper px-6 py-16 text-center">
          <p className="font-display text-[24px] text-ink">No clients yet.</p>
          <p className="max-w-md text-sm text-ink-3">{isAdmin ? "Add the companies you look after, the people who call, and their sites. Tickets that already name them link up." : "An admin adds the companies you look after. You can still log tickets for anyone who calls."}</p>
          {isAdmin && (
            <button type="button" onClick={() => open({ kind: "client" })} className="mt-2 inline-flex h-10 items-center gap-2 bg-forest-700 px-4 text-[13px] font-semibold text-paper hover:bg-forest-800">
              <IconPlus size={16} />
              Add your first client
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
          <section aria-label="Clients" className="rise space-y-3 [--i:2] xl:sticky xl:top-24">
            <label className="group relative flex h-11 items-center border border-sand-300 bg-paper transition-colors focus-within:border-forest-700 hover:border-sand-500">
              <span className="sr-only">Search clients</span>
              <span className="grid w-11 shrink-0 place-items-center text-ink-3 group-focus-within:text-forest-700">
                <IconSearch size={18} />
              </span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, contact, phone, suburb, tag…" className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[14px] text-ink outline-none placeholder:text-ink-3/80" />
            </label>
            <div role="tablist" aria-label="Status" className="flex overflow-x-auto border-b border-sand-300">
              {STATUS_TABS.map((t) => {
                const active = tab === t;
                const count = t === "all" ? live.length : live.filter((s) => s.client.status === t).length;
                return (
                  <button key={t} type="button" role="tab" aria-selected={active} onClick={() => setTab(t)} className={cn("relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium whitespace-nowrap transition-colors first:pl-0", active ? "text-ink" : "text-ink-3 hover:text-ink")}>
                    {t === "all" ? "All" : CLIENT_STATUS[t].label}
                    <span className={cn("code-tag text-[10.5px]", active ? "text-forest-700" : "text-ink-3")}>{count}</span>
                    <span aria-hidden="true" className={cn("absolute right-3 bottom-[-1px] h-[2px] origin-left bg-forest-700 transition-transform duration-300", active ? "scale-x-100" : "scale-x-0", t === "all" ? "left-0" : "left-3")} />
                  </button>
                );
              })}
            </div>
            {shown.length ? (
              <ol className="flex flex-col gap-2">
                {shown.map((s) => (
                  <li key={s.client.id} ref={flipRef(s.client.id)}>
                    <ClientRow s={s} selected={s.client.id === selected?.client.id} onPick={() => setSelectedId(s.client.id)} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="pop-in border border-dashed border-sand-400 bg-paper/60 px-5 py-8 text-center text-sm text-ink-3">No clients match that.</p>
            )}
            {isAdmin && summaries.some((s) => s.client.archived) && (
              <details className="border border-sand-300 bg-paper/60 px-3.5 py-2.5 text-[13px]">
                <summary className="cursor-pointer font-medium text-ink-2">Archived · {summaries.filter((s) => s.client.archived).length}</summary>
                <ul className="mt-2 space-y-1">
                  {summaries
                    .filter((s) => s.client.archived)
                    .map((s) => (
                      <li key={s.client.id}>
                        <button type="button" onClick={() => setSelectedId(s.client.id)} className="flex w-full items-center justify-between py-1 text-left text-ink-2 hover:text-forest-700">
                          {s.client.name}
                          <IconArrowRight size={14} />
                        </button>
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </section>
          {selected && <Profile key={selected.client.id} s={selected} isAdmin={isAdmin} canAdd={canAdd} onSheet={open} workspaceSla={workspaceSla} staff={peopleList} />}
        </div>
      )}

      {sheet?.kind === "client" && <ClientSheet key={sheetKey} open client={sheet.client} people={peopleList} isAdmin={isAdmin} onClose={() => setSheet(null)} onSaved={(id) => (setSheet(null), setSelectedId(id))} />}
      {sheet?.kind === "contact" && selected && <ContactSheet key={sheetKey} open clientId={selected.client.id} clientName={selected.client.name} contact={sheet.contact} isAdmin={isAdmin} onClose={() => setSheet(null)} />}
      {sheet?.kind === "contract" && selected && <ContractSheet key={sheetKey} open client={selected.client} contract={sheet.contract} onClose={() => setSheet(null)} />}
      {sheet?.kind === "asset" && <AssetSheet key={sheetKey} open site={sheet.site} asset={sheet.asset} isAdmin={isAdmin} onClose={() => setSheet(null)} />}
      {sheet?.kind === "site" && selected && <SiteSheet key={sheetKey} open clientId={selected.client.id} clientName={selected.client.name} site={sheet.site} isAdmin={isAdmin} onClose={() => setSheet(null)} />}
      <span className="sr-only">{viewer.isAdmin ? "You can edit clients." : "Admins edit clients."}</span>
    </div>
  );
}
