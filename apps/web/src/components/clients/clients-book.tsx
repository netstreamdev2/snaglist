"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { kitFor } from "@/lib/kits";
import { localTime } from "@/lib/local-time";
import { isClosed, type Ticket } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import { useFlip } from "@/lib/use-flip";
import { useUrlSelection } from "@/lib/use-url-selection";
import { CLIENT_STATUS, primaryContact, type ClientContact, type ClientRecord, type ClientSite, type ClientStatus } from "@/lib/client-types";
import { useLive } from "@/components/live/live-data";
import { IconAlert, IconArrowRight, IconBuilding, IconCheck, IconClose, IconMail, IconPhone, IconPin, IconPlus, IconSearch, IconSliders, IconTicket } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, StatusChip, slaState } from "@/components/ui/primitives";
import { GlassIcon, GlassSegmented, HUE, SheenRoot, deskHue } from "@/components/dashboard/glass";
import { SiteMap, type MapPoint } from "@/components/places/site-map";
import { ClientSheet, ContactSheet, SiteSheet } from "./client-forms";
import { AssetSheet, ContractSheet, EquipmentSection, MyFollowUps, RelationshipLog, ServiceCard } from "./client-phase2";
import { KitMark, Note, RowEdit, Section, SoftButton, ToneTag, goCls, goStyle } from "./glass-bits";
import type { ClientContract, SiteAsset } from "@/lib/client-types";
import type { Level, Person } from "@/lib/mock-data";

/* ─────────────────────────────────────────────────────────────
   Clients (CRM phase 1), in glass since 2026-12-07: everyone we
   look after, on real records. Figures across the top; a frosted
   search and status control over the list of client cards on the
   left (each in its own kit, with its SLA ring); the chosen
   client's profile on the right: a header lit in their kit, the
   people we talk to, their sites on the map, the service they're
   on, the relationship log, equipment, tickets and what happened
   lately. Admins add, edit and archive clients; anyone adds sites
   and contacts (the database decides again).
   ───────────────────────────────────────────────────────────── */

type Health = "ok" | "watch" | "fault";
let liveSeq = 0;
type Summary = { client: ClientRecord; tickets: Ticket[]; open: number; breached: number; slaMet: number | null; lastMs: number | null };

const STATUS_TABS: ("all" | ClientStatus)[] = ["all", "active", "prospect", "on_hold", "former"];
const HEALTH_TONE: Record<Health, string> = { ok: "#1f7a4d", watch: "#b45309", fault: "#b3261e" };
const TICKETS_SHOWN = 6;

const healthOf = (open: Ticket[]): Health => {
  const states = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.status !== "third_party").map((t) => slaState(t.slaMinutesLeft!, t.slaTotal!));
  return states.includes("breach") ? "fault" : states.includes("risk") ? "watch" : "ok";
};

const metTone = (pct: number) => (pct >= 90 ? "#1f7a4d" : pct >= 70 ? "#b45309" : "#b3261e");

/* ── Small pieces ──────────────────────────────────────────── */

/** A headline figure on glass. */
function Tile({ label, value, detail, hue, icon, index }: { label: string; value: string; detail: string; hue: string; icon: ReactNode; index: number }) {
  return (
    <div className="glass rise flex min-w-0 items-center gap-3.5 rounded-[22px] p-4" style={{ "--i": index } as CSSProperties}>
      <GlassIcon hue={hue} size={42}>
        {icon}
      </GlassIcon>
      <span className="min-w-0">
        <span className="block text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{label}</span>
        <span className="block font-display text-[30px] leading-none text-ink">
          <Odometer value={value} />
        </span>
        <span className="mt-1 block text-[12px] text-ink-3">{detail}</span>
      </span>
    </div>
  );
}

/** SLAs met as a ring that sweeps in, the figure in the middle. */
function SlaRing({ pct, size = 46 }: { pct: number | null; size?: number }) {
  const tone = pct === null ? "#5e6a64" : metTone(pct);
  return (
    <span className="grid shrink-0 justify-items-center gap-0.5" aria-label={pct === null ? "No SLA result yet" : `${pct}% of SLAs met`}>
      <span className="relative grid place-items-center" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
          <circle cx="20" cy="20" r="16" fill="none" stroke="rgb(16 36 31 / 0.08)" strokeWidth="3.5" />
          {pct !== null && pct > 0 && (
            <circle cx="20" cy="20" r="16" fill="none" stroke={tone} strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray={`${pct / 100} 2`} className="[animation:ring-sweep_1.2s_var(--ease-soft)_0.25s_both]" />
          )}
        </svg>
        <span className="code-tag text-[11px] font-semibold" style={{ color: pct === null ? undefined : tone }}>
          {pct === null ? "—" : pct}
          {pct !== null && <span className="text-[8.5px]">%</span>}
        </span>
      </span>
      <span className="print-label text-[8.5px] text-ink-3">SLA met</span>
    </span>
  );
}

function StatusTag({ status }: { status: ClientStatus }) {
  const s = CLIENT_STATUS[status];
  return <ToneTag tone={s.tone}>{s.label}</ToneTag>;
}

/** A client in the list: their kit, who they are, how much is open, the SLA ring. */
function ClientCard({ s, selected, onPick, index }: { s: Summary; selected: boolean; onPick: () => void; index: number }) {
  const contact = primaryContact(s.client);
  const hue = kitFor(s.client.id).bg;
  const details = [s.client.industry, contact?.name].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn("glass rise client-card group relative flex w-full items-center gap-3.5 overflow-hidden rounded-[22px] p-3.5 pl-4 text-left outline-none transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5", s.client.archived && "opacity-60")}
      style={{ "--hue": hue, "--i": index, boxShadow: selected ? `inset 0 0 0 2px ${hue}, 0 20px 40px -24px ${hue}` : undefined } as CSSProperties}
    >
      {/* Their kit down the side while chosen */}
      <span aria-hidden="true" className={cn("absolute inset-y-3 left-0 w-[4px] origin-center rounded-r-full transition-transform duration-500", selected ? "scale-y-100" : "scale-y-0")} style={{ background: `linear-gradient(180deg, ${kitFor(s.client.id).away}, ${hue})` }} />
      <KitMark id={s.client.id} name={s.client.name} size={46} className="transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-3" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">{s.client.name}</span>
          {s.client.status !== "active" && <StatusTag status={s.client.status} />}
        </span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-3">{details || "No details yet"}</span>
        <span className="code-tag mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-ink-3">
          <span>
            {s.client.sites.length} {s.client.sites.length === 1 ? "site" : "sites"}
          </span>
          <span className={cn(s.open > 0 && "font-semibold text-ink")}>{s.open} open</span>
          {s.breached > 0 && <span className="font-semibold text-breach">{s.breached} breached</span>}
        </span>
      </span>
      <SlaRing pct={s.slaMet} />
      <span className="shine" aria-hidden="true" />
    </button>
  );
}

type EventRow = { id: number; ticket_id: string; kind: string; actor: string | null; detail: Record<string, unknown>; at: string };

/** What happened with this client lately: their tickets' history, newest first, on a line. */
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
  const tone = (kind: string) => (kind === "sla_breached" ? "#b3261e" : kind === "sla_risk" ? "#b45309" : kind === "customer_message" ? "#b8873a" : undefined);
  if (!list.length) return <p className="text-[13.5px] text-ink-3">Nothing yet. Their tickets&rsquo; history shows up here.</p>;
  return (
    <ol className="relative space-y-3.5 before:absolute before:top-3 before:bottom-3 before:left-[13px] before:w-px before:bg-[linear-gradient(180deg,rgb(16_36_31/0.14),rgb(16_36_31/0.04))]">
      {list.map((e, i) => (
        <li key={e.id} className="rise relative flex gap-3" style={{ "--i": Math.min(i, 10) } as CSSProperties}>
          <span className="relative grid size-[27px] shrink-0 place-items-center rounded-[9px] bg-paper shadow-[0_0_0_1px_rgb(16_36_31/0.06),0_4px_10px_-6px_rgb(16_36_31/0.4)]">
            {e.actor ? <Avatar id={e.actor} size={23} /> : <span className="size-2 rounded-full" style={{ background: tone(e.kind) ?? "#1a4f43" }} />}
          </span>
          <div className="min-w-0 flex-1 pt-0.5 text-[13px] leading-snug">
            <p>
              <span className="font-semibold text-ink">{e.actor ? (people[e.actor]?.name.split(" ")[0] ?? "Someone") : "Snaglist"}</span>{" "}
              <span className="text-ink-2" style={{ color: tone(e.kind) }}>
                {say(e)}
              </span>
            </p>
            <p className="code-tag mt-0.5 text-[10.5px] text-ink-3">
              <Link href={`/tickets?ticket=${code(e.ticket_id)}`} className="rounded-sm hover:text-forest-700 hover:underline">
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

/** A way to reach them: an icon tile and the number or address, lifting under the pointer. */
function ReachLink({ href, icon, label, value, mono }: { href: string; icon: ReactNode; label: string; value: string; mono?: boolean }) {
  return (
    <a href={href} className="glass-inset group flex min-w-0 items-center gap-2.5 rounded-2xl py-1.5 pr-3.5 pl-1.5 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
      <span className="grid size-[34px] shrink-0 place-items-center rounded-[11px] bg-forest-700/8 text-forest-700 transition-[background-color,color,transform] duration-300 group-hover:-rotate-6 group-hover:bg-forest-700 group-hover:text-paper">{icon}</span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">{label}</span>
        <span className={cn("block text-ink group-hover:text-forest-800", mono ? "font-mono text-[12.5px]" : "text-[13.5px] break-all")}>{value}</span>
      </span>
    </a>
  );
}

/** A figure inside the profile header. */
function Stat({ label, value, tone, index, children }: { label: string; value?: string; tone?: string; index: number; children?: ReactNode }) {
  return (
    <div className="glass-inset rise min-w-0 rounded-2xl px-3.5 py-3" style={{ "--i": index } as CSSProperties}>
      <p className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">{label}</p>
      {children ?? (
        <p className="mt-1 font-display text-[26px] leading-none text-ink" style={{ color: tone }}>
          <Odometer value={value ?? ""} />
        </p>
      )}
    </div>
  );
}

type Sheet =
  | { kind: "client"; client?: ClientRecord }
  | { kind: "contact"; contact?: ClientContact }
  | { kind: "site"; site?: ClientSite }
  | { kind: "contract"; contract?: ClientContract }
  | { kind: "asset"; site: ClientSite; asset?: SiteAsset }
  | null;

/* ── The profile ───────────────────────────────────────────── */

function Profile({ s, isAdmin, canAdd, onSheet, workspaceSla, staff }: { s: Summary; isAdmin: boolean; canAdd: boolean; onSheet: (sheet: Sheet) => void; workspaceSla: Partial<Record<Level, number>>; staff: Person[] }) {
  const { client } = s;
  const { people, now } = useLive();
  const [siteId, setSiteId] = useState<string | null>(null);
  const [allTickets, setAllTickets] = useState(false);
  const kit = kitFor(client.id);
  const manager = client.manager ? people[client.manager] : undefined;
  const openBySite = (id: string) => s.tickets.filter((t) => t.siteId === id && !isClosed(t.status));
  const points: MapPoint[] = client.sites
    .filter((x) => x.lat !== null && x.lng !== null)
    .map((x) => ({ id: x.id, lat: x.lat!, lng: x.lng!, title: x.name, subtitle: x.suburb ?? undefined, health: healthOf(openBySite(x.id)), open: openBySite(x.id).length }));
  const ordered = s.tickets.toSorted((a, b) => Number(isClosed(a.status)) - Number(isClosed(b.status)) || b.openedAt.localeCompare(a.openedAt));
  const ticketsShown = allTickets ? ordered : ordered.slice(0, TICKETS_SHOWN);
  const details = [client.industry, client.since ? `client since ${client.since.slice(0, 4)}` : null, client.address].filter(Boolean).join(" · ");
  const addable = canAdd && !client.archived;

  return (
    <div className="grid min-w-0 gap-5">
      {/* Who they are, lit in their kit */}
      <section aria-labelledby="client-name" className="glass panel-in relative overflow-hidden rounded-[30px]">
        <span aria-hidden="true" className="pointer-events-none absolute -top-40 -left-32 -z-[1] size-[520px] rounded-full" style={{ background: `radial-gradient(closest-side, color-mix(in oklab, ${kit.bg} 26%, transparent), transparent)` }} />
        <span aria-hidden="true" className="pointer-events-none absolute -right-24 -bottom-48 -z-[1] size-[420px] rounded-full" style={{ background: `radial-gradient(closest-side, color-mix(in oklab, ${kit.away} 16%, transparent), transparent)` }} />
        <div className="flex flex-wrap items-start gap-x-5 gap-y-4 p-5 sm:p-7">
          <KitMark id={client.id} name={client.name} size={68} className="pop-in" />
          <div className="min-w-0 flex-1 basis-[260px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusTag status={client.status} />
              {client.archived && <ToneTag tone="#5e6a64">Archived</ToneTag>}
              {client.tags.map((t) => (
                <span key={t} className="inline-flex h-6 items-center rounded-md bg-paper/80 px-2 text-[11.5px] font-medium text-ink-2 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]">
                  {t}
                </span>
              ))}
            </div>
            <h2 id="client-name" className="mt-2.5 font-display text-[clamp(28px,2.6vw,36px)] leading-[1.05] font-[440] tracking-[-0.015em] text-ink">
              {client.name}
            </h2>
            <p className="mt-1.5 text-[14px] leading-snug text-ink-3">{details || "No details yet"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <SoftButton onClick={() => onSheet({ kind: "client", client })} size="lg" tone="ink">
                <IconSliders size={15} className="text-forest-700" />
                Edit
              </SoftButton>
            )}
            {addable && (
              <Link href={`/tickets/new?client=${client.id}`} className={cn(goCls, "h-10 rounded-xl px-4 text-[13px]")} style={goStyle}>
                <IconPlus size={16} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
                Log a call
                <span className="shine" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        <div className="grid gap-2 px-5 sm:grid-cols-[repeat(auto-fit,minmax(210px,1fr))] sm:px-7">
          <div className="glass-inset flex min-w-0 items-center gap-2.5 rounded-2xl py-1.5 pr-3.5 pl-1.5">
            {manager ? <Avatar id={manager.id} size={34} /> : <span className="size-[34px] shrink-0 rounded-[11px] border border-dashed border-sand-400" />}
            <span className="min-w-0 leading-tight">
              <span className="block text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Account manager</span>
              <span className="block text-[13.5px] font-semibold text-ink">{manager?.name ?? "Nobody yet"}</span>
            </span>
          </div>
          {client.phone && <ReachLink href={`tel:${client.phone.replace(/\s+/g, "")}`} icon={<IconPhone size={16} />} label="Call" value={client.phone} mono />}
          {client.email && <ReachLink href={`mailto:${client.email}`} icon={<IconMail size={16} />} label="Email" value={client.email} />}
        </div>

        <div className="grid grid-cols-2 gap-2 p-5 sm:grid-cols-3 sm:px-7 lg:grid-cols-5">
          <Stat index={1} label="Open tickets" value={String(s.open)} tone={s.breached ? "#b3261e" : undefined} />
          <Stat index={2} label="SLAs met" value={s.slaMet === null ? "—" : `${s.slaMet}%`} tone={s.slaMet === null ? undefined : metTone(s.slaMet)} />
          <Stat index={3} label="All tickets" value={String(s.tickets.length)} />
          <Stat index={4} label="Sites" value={String(client.sites.length)} />
          <Stat index={5} label="Last call">
            <p className="mt-1.5 font-mono text-[13px] leading-tight text-ink">{s.lastMs ? formatWhen(localTime(s.lastMs), now) : "Never"}</p>
          </Stat>
        </div>
        {client.notes && (
          <div className="mx-5 mb-5 rounded-2xl bg-paper/55 px-4 py-3.5 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.06)] sm:mx-7 sm:mb-7">
            <p className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Notes</p>
            <p className="mt-1 text-[13.5px] leading-relaxed whitespace-pre-line text-ink-2">{client.notes}</p>
          </div>
        )}
      </section>

      {/* Their sites */}
      <section aria-labelledby="sites-title" className="glass rise overflow-hidden rounded-[28px] [--i:1]">
        {points.length > 0 && (
          <div className="relative">
            <SiteMap points={points} selectedId={siteId} onSelect={setSiteId} className="h-[280px] sm:h-[320px]" label={`Map of ${client.name}'s sites`} padding={{ top: 70, right: 60, bottom: 50, left: 60 }} />
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-[linear-gradient(180deg,transparent,rgb(255_253_249/0.5))]" />
          </div>
        )}
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 pt-5 sm:px-6">
          <h3 id="sites-title" className="font-display text-[21px] leading-tight font-[460] tracking-[-0.01em] text-ink">
            Sites
          </h3>
          <span className="code-tag pt-1 text-[11px] text-ink-3">
            {client.sites.length} · {points.length} on the map
          </span>
          {addable && (
            <span className="ml-auto">
              <SoftButton onClick={() => onSheet({ kind: "site" })}>
                <IconPlus size={14} strokeWidth={2.2} />
                Add a site
              </SoftButton>
            </span>
          )}
        </header>
        <div className="px-5 pt-3.5 pb-5 sm:px-6 sm:pb-6">
          {points.length === 0 && client.sites.length > 0 && (
            <Note tone="risk" className="mb-3">
              None of their sites is on the map yet. {isAdmin ? "Edit a site and find its address to drop the pin." : "An admin can find each address to drop the pin."}
            </Note>
          )}
          {client.sites.length ? (
            <ul className="grid gap-2">
              {client.sites.map((site) => {
                const open = openBySite(site.id);
                const health = healthOf(open);
                const active = siteId === site.id;
                const tone = HEALTH_TONE[health];
                return (
                  <li
                    key={site.id}
                    className={cn("glass-inset flex items-start gap-2 rounded-2xl p-1.5 pr-2", active && "bg-forest-50/90")}
                    style={active ? { boxShadow: "inset 0 0 0 1.5px var(--color-forest-700), 0 14px 28px -18px var(--color-forest-700)" } : undefined}
                  >
                    <button type="button" onClick={() => setSiteId(active ? null : site.id)} aria-pressed={active} className="group flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-full transition-transform duration-300 group-hover:scale-125" style={{ background: tone, boxShadow: `0 0 0 3px color-mix(in oklab, ${tone} 18%, transparent)` }} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] leading-snug font-semibold text-ink">{site.name}</span>
                        <span className="block text-[12.5px] leading-snug text-ink-3">{[site.address, site.suburb].filter(Boolean).join(", ") || "No address yet"}</span>
                        {(site.hours || site.access) && <span className="mt-1 block text-[12px] leading-snug text-ink-3">{[site.hours, site.access].filter(Boolean).join(" · ")}</span>}
                      </span>
                      {open.length ? <ToneTag tone={tone}>{open.length} open</ToneTag> : <span className="code-tag pt-1 text-[11px] text-ink-3">clear</span>}
                    </button>
                    {site.lat === null && (
                      <span className="mt-2.5 grid size-6 shrink-0 place-items-center text-sand-500" title="Not on the map yet">
                        <IconPin size={15} aria-label="Not on the map yet" />
                      </span>
                    )}
                    {isAdmin && (
                      <span className="mt-1">
                        <RowEdit onClick={() => onSheet({ kind: "site", site })} label={`Edit ${site.name}`}>
                          <IconSliders size={15} />
                        </RowEdit>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[13.5px] text-ink-3">No sites yet. Add where the work happens, with the gate code.</p>
          )}
        </div>
      </section>

      <ServiceCard client={client} isAdmin={isAdmin} workspaceSla={workspaceSla} onContract={(contract) => onSheet({ kind: "contract", contract })} />

      {/* The people there */}
      <Section
        id="contacts"
        index={2}
        title="Who we talk to"
        meta={client.contacts.length ? `${client.contacts.length} ${client.contacts.length === 1 ? "person" : "people"}` : undefined}
        action={
          addable && (
            <SoftButton onClick={() => onSheet({ kind: "contact" })}>
              <IconPlus size={14} strokeWidth={2.2} />
              Add a contact
            </SoftButton>
          )
        }
      >
        {client.contacts.length ? (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {client.contacts.map((k, i) => (
              <li key={k.id} className="glass-inset lift pop-in flex gap-3 rounded-2xl p-3.5" style={{ "--d": `${0.05 + i * 0.05}s` } as CSSProperties}>
                <KitMark id={k.id} name={k.name} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[14px] leading-snug font-semibold text-ink">{k.name}</span>
                    {k.isPrimary && <ToneTag tone="#1a4f43">Primary</ToneTag>}
                  </p>
                  {k.role && <p className="text-[12.5px] leading-snug text-ink-3">{k.role}</p>}
                  {(k.phone || k.email) && (
                    <p className="mt-2 grid gap-1 text-[12.5px]">
                      {k.phone && (
                        <a href={`tel:${k.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1.5 justify-self-start rounded-md font-mono text-[12px] text-ink-2 hover:text-forest-700">
                          <IconPhone size={13} className="text-forest-700" />
                          {k.phone}
                        </a>
                      )}
                      {k.email && (
                        <a href={`mailto:${k.email}`} className="inline-flex items-start gap-1.5 justify-self-start rounded-md break-all text-ink-2 hover:text-forest-700">
                          <IconMail size={13} className="mt-0.5 shrink-0 text-forest-700" />
                          {k.email}
                        </a>
                      )}
                    </p>
                  )}
                  {k.notes && <p className="mt-1.5 text-[12px] leading-snug text-ink-3">{k.notes}</p>}
                </div>
                {isAdmin && (
                  <span className="-mt-1 -mr-1 self-start">
                    <RowEdit onClick={() => onSheet({ kind: "contact", contact: k })} label={`Edit ${k.name}`}>
                      <IconSliders size={15} />
                    </RowEdit>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] text-ink-3">No contacts yet. Add the person who usually calls.</p>
        )}
      </Section>

      <RelationshipLog key={`log-${client.id}`} client={client} people={staff} readOnly={!canAdd} />
      <EquipmentSection client={client} canAdd={addable} onAsset={(site, asset) => onSheet({ kind: "asset", site, asset })} />

      <div className="grid items-start gap-5 2xl:grid-cols-2">
        <Section id="client-tickets" index={5} title="Tickets" meta={`${s.open} open · ${s.tickets.length} in all`}>
          {ordered.length ? (
            <>
              <ul className="grid gap-1.5">
                {ticketsShown.map((t) => (
                  <li key={t.id}>
                    <Link href={`/tickets?ticket=${t.code}`} className="glass-inset group flex items-center gap-3 rounded-xl py-2.5 pr-2.5 pl-3 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
                      <span className="w-[3px] self-stretch rounded-full" style={{ background: isClosed(t.status) ? "rgb(16 36 31 / 0.14)" : deskHue[t.desk] }} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="code-tag block text-[10.5px] font-semibold text-ink-3">
                          {t.code} · {formatWhen(t.openedAt, now)}
                          {t.site ? ` · ${t.site}` : ""}
                        </span>
                        <span className="block text-[13.5px] leading-snug font-semibold text-ink group-hover:text-forest-800">{t.title}</span>
                      </span>
                      <StatusChip status={t.status} />
                      {t.assignee ? <Avatar id={t.assignee} size={24} /> : <span className="size-6 shrink-0" />}
                    </Link>
                  </li>
                ))}
              </ul>
              {ordered.length > TICKETS_SHOWN && (
                <button type="button" onClick={() => setAllTickets((v) => !v)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-1 text-[12.5px] font-semibold text-forest-700 outline-none hover:underline hover:underline-offset-4 focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
                  {allTickets ? "Show fewer" : `Show all ${ordered.length}`}
                  <IconArrowRight size={13} className={cn("transition-transform duration-300", allTickets ? "-rotate-90" : "rotate-90")} />
                </button>
              )}
            </>
          ) : (
            <p className="text-[13.5px] text-ink-3">No tickets yet.</p>
          )}
        </Section>
        <Section id="client-activity" index={6} title="Lately">
          <Activity tickets={s.tickets} />
        </Section>
      </div>
    </div>
  );
}

/* ── The page ─────────────────────────────────────────────── */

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
  const archived = summaries.filter((s) => s.client.archived);

  // The figures across the top.
  const activeCount = live.filter((s) => s.client.status === "active").length;
  const prospects = live.filter((s) => s.client.status === "prospect").length;
  const onHold = live.filter((s) => s.client.status === "on_hold").length;
  const siteCount = live.reduce((n, s) => n + s.client.sites.length, 0);
  const pinned = live.reduce((n, s) => n + s.client.sites.filter((x) => x.lat !== null && x.lng !== null).length, 0);
  const openCount = live.reduce((n, s) => n + s.open, 0);
  const breachedCount = live.reduce((n, s) => n + s.breached, 0);

  const open = (next: Sheet) => {
    setSheetKey((k) => k + 1);
    setSheet(next);
  };
  const peopleList = Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id));
  const title = ["Our", "clients."];

  return (
    <SheenRoot className="mx-auto grid max-w-[1480px] gap-5">
      {/* Title */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">Records</p>
          <h1 className="mt-1 font-display text-[clamp(36px,4vw,50px)] leading-[1.02] font-[420] tracking-[-0.02em] text-ink">
            {title.map((w, i) => (
              <Fragment key={w}>
                <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                  <span className={cn("word-in", i === 1 && "display-italic text-forest-700")} style={{ "--i": i, "--d": "0.05s" } as CSSProperties}>
                    {w}
                  </span>
                </span>
                {i === 0 && " "}
              </Fragment>
            ))}
          </h1>
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] text-ink-2 [animation:rise_.6s_var(--ease-soft)_.2s_both]">Who we look after, who we talk to there, where their sites are, and how we&rsquo;re doing for them.</p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => open({ kind: "client" })} className={cn(goCls, "h-12 rounded-2xl px-6 text-[15px] [animation:rise_.6s_var(--ease-soft)_.15s_both]")} style={{ ...goStyle, boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.3), 0 18px 36px -16px #1a4f43" }}>
            <IconPlus size={18} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
            Add a client
            <span className="shine" aria-hidden="true" />
          </button>
        )}
      </header>

      {/* At a glance */}
      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile index={1} label="Active clients" value={String(activeCount)} detail={prospects || onHold ? [prospects ? `${prospects} prospect${prospects === 1 ? "" : "s"}` : null, onHold ? `${onHold} on hold` : null].filter(Boolean).join(" · ") : "Everyone we look after"} hue={HUE.forest} icon={<IconBuilding size={19} />} />
        <Tile index={2} label="Sites" value={String(siteCount)} detail={siteCount ? `${pinned} on the map` : "None added yet"} hue={HUE.teal} icon={<IconPin size={19} />} />
        <Tile index={3} label="Open tickets" value={String(openCount)} detail={breachedCount ? `${breachedCount} past their SLA` : "Nothing over"} hue={breachedCount ? HUE.brick : HUE.harbour} icon={breachedCount ? <IconAlert size={19} /> : <IconTicket size={19} />} />
        <Tile index={4} label="SLAs met" value={avgMet === null ? "—" : `${avgMet}%`} detail={avgMet === null ? "No closed tickets yet" : "Average across clients"} hue={HUE.olive} icon={<IconCheck size={19} strokeWidth={2.2} />} />
      </section>

      {!readOnly && <MyFollowUps orgId={orgId} />}
      {unlinked > 0 && (
        <Note tone="risk" className="rise [--i:5]">
          {unlinked} ticket{unlinked === 1 ? " names a client" : "s name clients"} not on the list yet. {isAdmin ? "Add the client with the same name and they link themselves." : "They link themselves once an admin adds the client."}
        </Note>
      )}

      {records.length === 0 ? (
        <div className="glass rise grid place-items-center rounded-[28px] px-6 py-16 text-center [--i:5]">
          <GlassIcon hue={HUE.forest} size={56}>
            <IconBuilding size={26} />
          </GlassIcon>
          <p className="mt-5 font-display text-[26px] text-ink">No clients yet.</p>
          <p className="mt-1 max-w-md text-[14px] text-ink-3">{isAdmin ? "Add the companies you look after, the people who call, and their sites. Tickets that already name them link up." : "An admin adds the companies you look after. You can still log tickets for anyone who calls."}</p>
          {isAdmin && (
            <button type="button" onClick={() => open({ kind: "client" })} className={cn(goCls, "mt-6 h-11 rounded-xl px-5 text-[13.5px]")} style={goStyle}>
              <IconPlus size={16} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
              Add your first client
              <span className="shine" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[420px_minmax(0,1fr)]">
          <section aria-label="Clients" className="grid gap-3 xl:sticky xl:top-[100px]">
            <div className="glass rise relative z-10 grid gap-3 rounded-[26px] p-3 [--i:5]">
              <label className="group glass-inset relative flex h-12 items-center rounded-2xl transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-forest-700),0_14px_30px_-18px_var(--color-forest-700)]">
                <span className="sr-only">Search clients</span>
                <span className="grid w-12 shrink-0 place-items-center text-ink-3 transition-[color,transform] duration-300 group-focus-within:scale-110 group-focus-within:text-forest-700">
                  <IconSearch size={19} />
                </span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, contact, phone, suburb, tag…" className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[14.5px] text-ink outline-none placeholder:text-ink-3/75 [&::-webkit-search-cancel-button]:hidden" />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="pop-in mr-2 grid size-8 place-items-center rounded-lg text-ink-3 transition hover:bg-[rgb(16_36_31/0.06)] hover:text-ink">
                    <IconClose size={16} />
                  </button>
                )}
              </label>
              <GlassSegmented
                label="Status"
                value={tab}
                onChange={setTab}
                fill
                options={STATUS_TABS.map((t) => ({ value: t, label: t === "all" ? "All" : CLIENT_STATUS[t].label, count: t === "all" ? live.length : live.filter((s) => s.client.status === t).length }))}
                className="w-full"
              />
            </div>
            {shown.length ? (
              <ol className="flex flex-col gap-2.5" aria-live="polite">
                {shown.map((s, i) => (
                  <li key={s.client.id} ref={flipRef(s.client.id)}>
                    <ClientCard s={s} index={6 + Math.min(i, 8)} selected={s.client.id === selected?.client.id} onPick={() => setSelectedId(s.client.id)} />
                  </li>
                ))}
              </ol>
            ) : (
              <div className="glass pop-in grid place-items-center rounded-[22px] px-6 py-10 text-center">
                <GlassIcon hue={HUE.harbour} size={46}>
                  <IconSearch size={21} />
                </GlassIcon>
                <p className="mt-4 font-display text-[20px] text-ink">No clients match that.</p>
                <p className="mt-1 text-[13px] text-ink-3">{query ? <>Nobody here mentions &ldquo;{query}&rdquo;.</> : "Try another status."}</p>
                {(query || tab !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setTab("all");
                    }}
                    className="mt-4 h-9 rounded-xl px-3.5 text-[13px] font-semibold text-forest-700 transition hover:bg-forest-50"
                  >
                    Show everyone
                  </button>
                )}
              </div>
            )}
            {isAdmin && archived.length > 0 && (
              <details className="glass-inset group rounded-2xl px-4 py-3 text-[13px]">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink-2 [&::-webkit-details-marker]:hidden">
                  <span>
                    Archived <span className="code-tag text-[11px] text-ink-3">· {archived.length}</span>
                  </span>
                  <IconArrowRight size={14} className="rotate-90 text-ink-3 transition-transform duration-300 group-open:-rotate-90" />
                </summary>
                <ul className="mt-2 grid gap-0.5">
                  {archived.map((s) => (
                    <li key={s.client.id}>
                      <button type="button" onClick={() => setSelectedId(s.client.id)} className="group/row flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-ink-2 transition-colors hover:bg-paper/80 hover:text-forest-700">
                        <KitMark id={s.client.id} name={s.client.name} size={26} className="opacity-70" />
                        <span className="min-w-0 flex-1">{s.client.name}</span>
                        <IconArrowRight size={14} className="transition-transform duration-300 group-hover/row:translate-x-0.5" />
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
    </SheenRoot>
  );
}
