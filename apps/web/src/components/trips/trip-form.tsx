"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { logTrip } from "@/app/actions/trips";
import { IconAlert, IconArrowRight, IconBox, IconBuilding, IconCheck, IconClose, IconNavigate, IconPin, IconRoute, IconSearch, IconTicket, IconVan, type IconProps } from "@/components/icons";
import { useLive } from "@/components/live/live-data";
import { PriorityMark, SlaChip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { hasMapbox, nameOf, newSession, retrieve, route, suggest, type Place, type Route, type Suggestion } from "@/lib/mapbox";
import { deskMeta, type Ticket } from "@/lib/mock-data";
import { PURPOSE_LOOK, PURPOSES } from "@/lib/trip-purposes";
import { RouteMap } from "./route-map";

const PURPOSE_ICON: Record<string, (p: IconProps) => ReactNode> = {
  "Site visit": IconBuilding,
  "Call-out": IconAlert,
  "Supplier run": IconVan,
  Collection: IconBox,
  Other: IconNavigate,
};

/* ── A numbered section ───────────────────────────────────── */

function Step({ n, title, hint, children, className }: { n: string; title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rise grid content-start gap-4", className)} aria-labelledby={`step-${n}`}>
      <header className="flex items-baseline gap-3 border-b border-sand-300 pb-2.5">
        <span className="font-mono text-[12px] text-forest-700">{n}</span>
        <h2 id={`step-${n}`} className="font-display text-[22px] leading-none text-ink">
          {title}
        </h2>
        {hint && <span className="ml-auto hidden text-[12.5px] text-ink-3 sm:block">{hint}</span>}
      </header>
      {children}
    </section>
  );
}

/* ── What it was for: square tiles ────────────────────────── */

export function PurposeSquares({ value, onChange }: { value: string; onChange: (p: string) => void }) {
  return (
    <div role="radiogroup" aria-label="What it was for" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {PURPOSES.map((p, i) => {
        const on = value === p;
        const { kit, hint } = PURPOSE_LOOK[p]!;
        const Icon = PURPOSE_ICON[p]!;
        return (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={on}
            title={hint}
            onClick={() => onChange(p)}
            className={cn("rise group relative flex aspect-square flex-col justify-between overflow-hidden border p-3 text-left transition-[background-color,border-color,transform] duration-200 active:scale-[0.98]", !on && "border-sand-300 bg-paper hover:border-sand-400 hover:bg-sand-50")}
            style={{ ["--i" as string]: i, ...(on ? { background: kit.bg, borderColor: kit.bg } : {}) } as CSSProperties}
          >
            {/* The kit's slanted second colour */}
            <span aria-hidden="true" className={cn("absolute -top-6 -right-7 size-16 -rotate-[18deg] transition-opacity duration-200", on ? "opacity-100" : "opacity-0 group-hover:opacity-30")} style={{ background: kit.away }} />
            <span className="relative grid size-10 place-items-center" style={{ background: on ? kit.away : kit.bg, color: kit.fg }}>
              <Icon size={21} />
            </span>
            <span className="relative">
              <span className="block text-[14px] leading-tight font-bold" style={{ color: on ? kit.fg : "var(--color-ink)" }}>
                {p}
              </span>
              <span className="mt-0.5 hidden text-[11.5px] leading-snug lg:block" style={{ color: on ? kit.sub : "var(--color-ink-3)" }}>
                {hint}
              </span>
            </span>
            {on && (
              <span className="absolute top-2.5 right-2.5 grid size-5 place-items-center bg-paper" style={{ color: kit.bg }}>
                <IconCheck size={13} strokeWidth={2.6} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── For which ticket: a searchable picker ─────────────────── */

function TicketLine({ t }: { t: Ticket }) {
  return (
    <span className="flex min-w-0 flex-1 items-stretch">
      <span aria-hidden="true" className="w-1.5 shrink-0" style={{ background: deskMeta[t.desk].color }} />
      <span className="min-w-0 flex-1 px-3 py-2.5">
        <span className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-ink">{t.code}</span>
          <PriorityMark priority={t.priority} level={t.level} />
          <span className="flex-1" />
          {t.slaMinutesLeft !== undefined && <SlaChip left={t.slaMinutesLeft} total={t.slaTotal ?? 60} />}
        </span>
        <span className="mt-1 block truncate text-[14px] font-semibold text-ink">{t.title}</span>
        <span className="block truncate text-[12px] text-ink-3">{[t.client, t.site].filter(Boolean).join(" · ") || deskMeta[t.desk].label}</span>
      </span>
    </span>
  );
}

function TicketPicker({ value, onChange, me }: { value: string | null; onChange: (t: Ticket | null) => void; me: string }) {
  const { tickets } = useLive();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const openTickets = useMemo(() => tickets.filter((t) => !t.closedAt && t.status !== "done"), [tickets]);
  const chosen = openTickets.find((t) => t.id === value) ?? null;
  const mine = (t: Ticket) => (t.team ?? [t.assignee]).includes(me);
  const query = q.trim().toLowerCase();
  const rows = openTickets
    .filter((t) => !query || [t.code, t.title, t.client ?? "", t.site ?? ""].some((s) => s.toLowerCase().includes(query)))
    .sort((a, b) => Number(mine(b)) - Number(mine(a)) || (a.slaMinutesLeft ?? 1e9) - (b.slaMinutesLeft ?? 1e9));
  const firstOther = rows.findIndex((t) => !mine(t));

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const choose = (t: Ticket | null) => {
    onChange(t);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={wrap} className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn("flex min-h-[64px] w-full items-stretch text-left transition-colors", chosen ? "border-2 border-forest-700 bg-paper" : "border border-dashed border-sand-500 bg-sand-100 hover:bg-sand-50")}>
        {chosen ? (
          <TicketLine t={chosen} />
        ) : (
          <span className="flex flex-1 items-center gap-3 px-3">
            <span className="grid size-10 place-items-center border border-sand-300 bg-paper text-forest-700">
              <IconTicket size={19} />
            </span>
            <span>
              <span className="block text-[14.5px] font-semibold text-ink">Not for a ticket</span>
              <span className="block text-[12px] text-ink-3">{openTickets.length ? `Pick one of ${openTickets.length} open tickets` : "No open tickets right now"}</span>
            </span>
          </span>
        )}
        <span className={cn("grid w-10 place-items-center text-ink-3 transition-transform", open && "rotate-180")} aria-hidden="true">
          <IconArrowRight size={15} className="rotate-90" />
        </span>
      </button>

      {open && (
        <div className="toast-in absolute inset-x-0 top-[calc(100%+4px)] z-30 border border-sand-300 border-t-[3px] border-t-forest-700 bg-sand-50 shadow-[0_18px_40px_-18px_rgba(10,33,28,0.45)]">
          <label className="m-2 flex h-11 items-center border border-forest-700 bg-paper">
            <IconSearch size={17} className="mx-3 text-forest-700" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search SNG number, title or client" className="h-full flex-1 bg-transparent text-[14.5px] outline-none" />
          </label>
          <div role="listbox" className="max-h-[340px] overflow-y-auto px-2 pb-2">
            <button type="button" role="option" aria-selected={value === null} onClick={() => choose(null)} className={cn("mb-1.5 flex h-11 w-full items-center gap-2.5 border border-dashed px-3 text-left text-[13.5px] font-semibold", value === null ? "border-forest-700 bg-forest-50" : "border-sand-400 bg-sand-100 hover:bg-paper")}>
              <IconNavigate size={16} className="text-forest-700" />
              <span className="flex-1">Not for a ticket</span>
              {value === null && <IconCheck size={16} className="text-forest-700" />}
            </button>
            {rows.length === 0 && <p className="p-4 text-center text-[13px] text-ink-3">No open ticket matches “{q}”.</p>}
            {rows.map((t, i) => (
              <div key={t.id}>
                {(i === 0 || i === firstOther) && <p className="print-label mt-2 mb-1 text-ink-3">{mine(t) ? "Yours" : "Other open tickets"}</p>}
                <button type="button" role="option" aria-selected={t.id === value} onClick={() => choose(t)} className={cn("mb-1.5 flex w-full items-stretch text-left", t.id === value ? "border-2 border-forest-700 bg-forest-50" : "border border-sand-300 bg-paper hover:bg-sand-100")}>
                  <TicketLine t={t} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── A place field with Mapbox search ─────────────────────── */

function PlaceField({ label, value, onChange, near, placeholder, extra }: { label: "A" | "B"; value: Place | null; onChange: (p: Place | null) => void; near: Place | null; placeholder: string; extra?: ReactNode }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Suggestion[]>([]);
  const [editing, setEditing] = useState(false);
  const session = useRef(newSession());

  useEffect(() => {
    if (!editing || q.trim().length < 2) return;
    const t = window.setTimeout(() => void suggest(q, session.current, near).then(setHits), 250);
    return () => window.clearTimeout(t);
  }, [q, editing, near]);

  const pick = async (s: Suggestion) => {
    const p = await retrieve(s.id, session.current);
    session.current = newSession();
    if (!p) return;
    onChange({ ...p, name: p.name ?? s.name });
    setEditing(false);
    setQ("");
    setHits([]);
  };

  return (
    <div className="relative">
      <div className={cn("flex h-12 items-center gap-2.5 border bg-paper pr-1.5 transition-colors", editing ? "border-forest-700" : "border-sand-300")}>
        <span className={cn("ml-2 grid size-6 shrink-0 place-items-center font-mono text-[11px]", label === "A" ? "bg-forest-950 text-paper" : "bg-sand-400 text-forest-950")}>{label}</span>
        {editing || !value ? (
          <input
            value={q}
            onFocus={() => setEditing(true)}
            onBlur={() => window.setTimeout(() => setEditing(false), 150)}
            onChange={(e) => setQ(e.target.value)}
            placeholder={placeholder}
            aria-label={label === "A" ? "Starting point" : "Destination"}
            className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] outline-none"
          />
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="h-full min-w-0 flex-1 truncate text-left text-[14.5px] font-semibold text-ink" title="Change">
            {value.name ?? `${value.lat.toFixed(4)}, ${value.lng.toFixed(4)}`}
          </button>
        )}
        {extra}
        {value && (
          <button type="button" onClick={() => (onChange(null), setEditing(true))} aria-label="Clear" className="grid size-8 place-items-center text-ink-3 hover:text-ink">
            <IconClose size={15} />
          </button>
        )}
      </div>
      {editing && hits.length > 0 && q.trim().length >= 2 && (
        <ul className="toast-in absolute inset-x-0 top-[calc(100%+2px)] z-30 border border-sand-300 bg-paper shadow-[0_14px_30px_-14px_rgba(10,33,28,0.4)]">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void pick(h)} className="block w-full border-t border-sand-200 px-3 py-2 text-left first:border-t-0 hover:bg-sand-50">
                <span className="block truncate text-[14px] font-semibold text-ink">{h.name}</span>
                {h.detail && <span className="block truncate text-[12px] text-ink-3">{h.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── The page's form ──────────────────────────────────────── */

type Way = "map" | "manual";
const drive = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `${min} min`);

/**
 * Log a trip from the console: on the map (search or click the
 * destination; the road distance is the kilometres, worked out again on
 * the server) or by hand. Odometer photos and live start/arrival stay on
 * the phone. On success it goes back to Trips & mileage, which says so.
 */
export function TripForm({ me }: { me: string }) {
  const router = useRouter();
  const [way, setWay] = useState<Way>(hasMapbox ? "map" : "manual");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [found, setFound] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [kmText, setKmText] = useState("");
  const [purpose, setPurpose] = useState(PURPOSES[0]!);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [client, setClient] = useState("");
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    const t = window.setTimeout(() => {
      setRouting(true);
      void route(from, to).then((r) => {
        if (!live) return;
        setRouting(false);
        setFound(r);
        setError(r ? null : "No road route between those places. Try another spot.");
      });
    }, 0);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [from, to]);

  const setEnd = (which: "A" | "B", p: Place | null) => {
    setFound(null);
    setError(null);
    (which === "A" ? setFrom : setTo)(p);
  };

  const dropped = async (p: Place) => {
    const which = from ? "B" : "A";
    setEnd(which, { ...p, name: `Dropped pin · ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` });
    const name = await nameOf(p);
    if (name) (which === "A" ? setFrom : setTo)((cur) => (cur && cur.lat === p.lat && cur.lng === p.lng ? { ...cur, name } : cur));
  };

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: null };
        setEnd("A", { ...p, name: "Where you are" });
        setLocating(false);
        const name = await nameOf(p);
        if (name) setFrom((cur) => (cur && cur.lat === p.lat ? { ...cur, name } : cur));
      },
      () => {
        setLocating(false);
        setError("The browser didn't share your location. Search for the start instead.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const km = way === "map" ? (found?.km ?? 0) : Number(kmText || 0);
  const ready = way === "map" ? Boolean(found && from && to) : km > 0 && km <= 3000;

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await logTrip({ method: way === "map" ? "route" : "manual", km: way === "manual" ? kmText : undefined, from, to, purpose, client, note, ticketId: ticket?.id ?? null });
      if (!r.ok) return setError(r.error);
      router.push(`/mileage?logged=${encodeURIComponent(r.message)}`);
    });

  const look = PURPOSE_LOOK[purpose]!;

  return (
    <div className="grid gap-10">
      {/* 01 · How far */}
      <Step n="01" title="How far" hint={way === "map" ? "Search or click the map: the road distance is the trip" : "For a trip you forgot, or with no reading"}>
        <div role="tablist" aria-label="How to log it" className="flex gap-6 border-b border-sand-200">
          {(
            [
              ["map", "On the map", IconRoute],
              ["manual", "By hand", IconPin],
            ] as const
          ).map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={way === k} onClick={() => (setWay(k), setError(null))} className={cn("relative -mb-px flex items-center gap-2 pb-2.5 text-[14px] font-semibold transition-colors", way === k ? "text-forest-800" : "text-ink-3 hover:text-ink")}>
              <Icon size={17} />
              {label}
              <span aria-hidden="true" className={cn("absolute inset-x-0 bottom-0 h-[3px] origin-left bg-forest-700 transition-transform duration-300", way === k ? "scale-x-100" : "scale-x-0")} />
            </button>
          ))}
        </div>

        {way === "map" ? (
          hasMapbox ? (
            <div className="grid gap-2">
              <div className="grid gap-2 md:grid-cols-2">
                <PlaceField
                  label="A"
                  value={from}
                  onChange={(p) => setEnd("A", p)}
                  near={to}
                  placeholder="Where did you start?"
                  extra={
                    !from && (
                      <button type="button" onClick={useMyLocation} className="shrink-0 border border-sand-300 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap text-forest-700 hover:bg-sand-50">
                        {locating ? "Finding…" : "Use my location"}
                      </button>
                    )
                  }
                />
                <PlaceField label="B" value={to} onChange={(p) => setEnd("B", p)} near={from} placeholder="Where did you go?" />
              </div>
              <div className="relative">
                <RouteMap from={from} to={to} found={found} onPick={(p) => void dropped(p)} className="h-[min(56vh,480px)] min-h-[320px] border border-sand-300" />
                {routing && <span className="toast-in absolute top-3 left-1/2 -translate-x-1/2 bg-forest-950 px-3 py-1.5 font-mono text-[11px] text-paper">Finding the road…</span>}
                {!from && !routing && <span className="pointer-events-none absolute top-3 left-3 bg-paper/95 px-3 py-1.5 text-[12.5px] text-ink-2 shadow-sm">Click the map to drop {from ? "B" : "A"}</span>}
                {found && (
                  <div className="toast-in absolute top-3 right-3 flex bg-forest-900 text-paper">
                    <div className="px-4 py-2.5">
                      <p className="print-label text-sand-400">By road</p>
                      <p className="font-mono text-[24px] leading-tight">{found.km.toLocaleString("en-ZA")} km</p>
                    </div>
                    <div className="border-l border-forest-700 px-4 py-2.5">
                      <p className="print-label text-sand-400">Drive</p>
                      <p className="font-mono text-[17px] leading-tight">{drive(found.minutes)}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="border border-dashed border-sand-400 bg-sand-100 p-5 text-[13.5px] text-ink-3">The map needs NEXT_PUBLIC_MAPBOX_TOKEN in apps/web/.env.local. Log the kilometres by hand meanwhile.</p>
          )
        ) : (
          <div className="flex flex-wrap items-end gap-6">
            <label className="grid gap-2">
              <span className="print-label text-ink-3">Kilometres driven</span>
              <span className="flex items-stretch bg-forest-900 p-1.5">
                <input
                  autoFocus
                  inputMode="decimal"
                  value={kmText}
                  onChange={(e) => setKmText(e.target.value.replace(",", ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 7))}
                  placeholder="0"
                  className="w-56 bg-forest-950 px-4 py-3 font-mono text-[40px] leading-none text-paper outline-none placeholder:text-forest-700"
                />
                <span className="grid place-items-center px-4 font-mono text-[15px] text-sand-400">km</span>
              </span>
            </label>
            <p className="max-w-sm pb-2 text-[13px] text-ink-3">Saved as entered by you, and marked &ldquo;Manual&rdquo; on the export. Up to 3&nbsp;000&nbsp;km.</p>
          </div>
        )}
      </Step>

      <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr]">
        {/* 02 · What for */}
        <Step n="02" title="What it was for">
          <PurposeSquares value={purpose} onChange={setPurpose} />
        </Step>

        {/* 03 · Details */}
        <Step n="03" title="Details" hint="Optional">
          <TicketPicker
            value={ticket?.id ?? null}
            me={me}
            onChange={(t) => {
              setTicket(t);
              if (t?.client) setClient(t.client);
            }}
          />
          <input value={client} onChange={(e) => setClient(e.target.value)} maxLength={120} placeholder="Client or place" aria-label="Client or place" className="h-11 border border-sand-300 bg-paper px-3 text-[14px] outline-none focus:border-forest-700" />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Note, e.g. collected the spare router on the way" aria-label="Note" className="resize-none border border-sand-300 bg-paper px-3 py-2.5 text-[14px] outline-none focus:border-forest-700" />
        </Step>
      </div>

      {/* The summary, always in reach */}
      <div className="sticky bottom-0 z-20 -mx-5 border-t border-sand-300 bg-paper/95 shadow-[0_-12px_30px_-20px_rgba(10,33,28,0.35)] backdrop-blur sm:-mx-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="grid size-11 shrink-0 place-items-center" style={{ background: look.kit.bg, color: look.kit.fg }}>
              {(() => {
                const Icon = PURPOSE_ICON[purpose]!;
                return <Icon size={21} />;
              })()}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[24px] leading-none text-ink">
                {km > 0 ? km.toLocaleString("en-ZA") : "—"} <span className="text-[13px] text-ink-3">km</span>
              </p>
              <p className="mt-1 truncate text-[12.5px] text-ink-3">
                {purpose}
                {ticket ? ` · ${ticket.code}` : ""}
                {client ? ` · ${client}` : ""}
                {way === "map" && found ? ` · ${drive(found.minutes)} by road` : ""}
              </p>
            </div>
          </div>
          {error && (
            <p role="alert" className="toast-in border-l-[3px] border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] text-breach">
              {error}
            </p>
          )}
          <Link href="/mileage" className="flex h-12 items-center px-4 text-[14px] font-semibold text-ink-2 hover:text-ink">
            Cancel
          </Link>
          <button type="button" disabled={!ready || pending} onClick={submit} className="flex h-12 min-w-48 items-center justify-center gap-2 bg-forest-700 px-6 text-[15px] font-semibold text-paper transition-[background-color,opacity] hover:bg-forest-800 disabled:opacity-45">
            {pending ? "Saving…" : ready ? `Log ${km.toLocaleString("en-ZA")} km` : way === "map" ? "Choose A and B" : "Enter the kilometres"}
            {!pending && ready && <IconArrowRight size={17} />}
          </button>
        </div>
      </div>
    </div>
  );
}
