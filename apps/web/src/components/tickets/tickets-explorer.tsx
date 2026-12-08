"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useOpenHere } from "@/lib/open-here";
import { datePart, formatWhen, minutesBetween } from "@/lib/datetime";
import { deskMeta, isClosed, statusMeta, type Desk, type Person, type Ticket } from "@/lib/mock-data";
import { useLive, usePeople } from "@/components/live/live-data";
import { useFlip } from "@/lib/use-flip";
import { IconAlert, IconArrowRight, IconCheck, IconClose, IconLock, IconPlus, IconSearch, IconTicket, IconTimer, StatusThirdParty } from "@/components/icons";
import { FilterSelect } from "@/components/ui/filter-select";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, StatusChip } from "@/components/ui/primitives";
import { GlassIcon, GlassSegmented, HUE, SheenRoot, deskHue } from "@/components/dashboard/glass";
import { PRIORITY_LOOK } from "./priority-picker";
import { slaView, type SlaKind } from "./sla";
import { TicketDrawer } from "./ticket-drawer";
import { DESK_LOOK } from "./intake/desks";
import { PrivateTag } from "@/components/tickets/private-picker";

/* ─────────────────────────────────────────────────────────────
   All tickets, in glass (2026-12-05). Every job, open and closed,
   as cards: the desk's colour down the side, the priority, where
   the SLA stands (live), who's on it. Tiles across the top say
   what needs attention and filter to it; search any word; narrow
   by status, desk, person, SLA and when; sort. Rows glide to their
   new places when the list changes (FLIP). Opening one grows it
   into the full ticket over the blurred list (TicketDrawer).
   ───────────────────────────────────────────────────────────── */

type Tab = "all" | "open" | "third_party" | "waiting" | "closed";
type SlaFilter = "any" | "risk" | "breach" | "paused" | "met" | "missed";
type When = "any" | "today" | "week" | "month";
type Sort = "urgent" | "newest" | "oldest" | "priority";

const TABS: { key: Tab; label: string; test: (t: Ticket) => boolean }[] = [
  { key: "open", label: "Open", test: (t) => !isClosed(t.status) },
  { key: "third_party", label: "Third party", test: (t) => t.status === "third_party" },
  { key: "waiting", label: "Waiting on client", test: (t) => t.status === "waiting" },
  { key: "closed", label: "Closed", test: (t) => isClosed(t.status) },
  { key: "all", label: "All", test: () => true },
];

const SLA_OPTIONS: { value: SlaFilter; label: string; kinds: SlaKind[] }[] = [
  { value: "any", label: "Any", kinds: [] },
  { value: "risk", label: "At risk", kinds: ["risk"] },
  { value: "breach", label: "Breached", kinds: ["breach"] },
  { value: "paused", label: "Paused", kinds: ["paused"] },
  { value: "met", label: "Met", kinds: ["met"] },
  { value: "missed", label: "Missed", kinds: ["missed"] },
];

const WHEN_OPTIONS: { value: When; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
];

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "urgent", label: "Most urgent" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "priority", label: "Priority" },
];

/** Monday of the week containing a local "YYYY-MM-DD…" date. */
function weekStart(now: string) {
  const d = new Date(`${datePart(now)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function whenFrom(when: When, now: string) {
  if (when === "today") return datePart(now);
  if (when === "week") return weekStart(now);
  if (when === "month") return `${datePart(now).slice(0, 7)}-01`;
  return undefined;
}

/** Everything a word could match: the ticket, its people, its third party. */
function haystack(t: Ticket, people: Record<string, Person>) {
  return [
    t.code,
    t.title,
    t.client,
    t.site,
    t.asset,
    t.description,
    t.contact,
    t.pr,
    deskMeta[t.desk].label,
    statusMeta[t.status].label,
    t.category,
    ...(t.team?.length ? t.team : [t.assignee]).map((id) => people[id]?.name),
    people[t.loggedBy]?.name,
    t.thirdParty?.name,
    t.thirdParty?.ref,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

const tokenize = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

/** Wraps every match of any search word in a <mark>. */
function highlight(text: string, words: string[]): ReactNode {
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(pattern).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[4px] bg-[#e3b874]/45 px-0.5 text-ink">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** Lower is more urgent: live SLAs by time left, then paused ones, then no-SLA work, then closed (latest first). */
function urgencyScore(t: Ticket, now: string) {
  if (isClosed(t.status)) return 1e9 + minutesBetween(t.closedAt ?? t.openedAt, now);
  if (t.status === "third_party") return 1e6 + (t.slaMinutesLeft ?? 0);
  return t.slaMinutesLeft ?? 5e5;
}

const sorters = (now: string): Record<Sort, (a: Ticket, b: Ticket) => number> => ({
  urgent: (a, b) => urgencyScore(a, now) - urgencyScore(b, now) || a.priority - b.priority,
  newest: (a, b) => minutesBetween(a.openedAt, b.openedAt),
  oldest: (a, b) => minutesBetween(b.openedAt, a.openedAt),
  priority: (a, b) => a.priority - b.priority || urgencyScore(a, now) - urgencyScore(b, now),
});

/* ── Small pieces ──────────────────────────────────────────── */

export const SLA_TONE: Record<SlaKind, string> = { ok: "#1f7a4d", risk: "#b45309", breach: "#b3261e", paused: "#5b6db5", met: "#1f7a4d", missed: "#b3261e", none: "#5e6a64" };

/** Where the SLA stands, at a glance: its word, a meter of the window used, and the time. */
function SlaMeter({ t }: { t: Ticket }) {
  const sla = slaView(t);
  const tone = SLA_TONE[sla.kind];
  if (sla.kind === "none") return <span className="text-[12px] text-ink-3">No SLA</span>;
  const used = sla.kind === "met" || sla.kind === "missed" ? 1 : t.slaTotal && t.slaMinutesLeft !== undefined ? Math.max(0.02, Math.min(1, 1 - t.slaMinutesLeft / t.slaTotal)) : 0;
  return (
    <span className="grid min-w-0 gap-1">
      <span className="flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap" style={{ color: tone }}>
        {sla.kind === "breach" || sla.kind === "missed" ? <IconAlert size={13} /> : sla.kind === "met" ? <IconCheck size={13} strokeWidth={2.4} /> : sla.kind === "paused" ? <StatusThirdParty size={13} /> : <IconTimer size={13} />}
        {sla.label}
        {sla.kind === "breach" && <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full motion-reduce:animate-none" style={{ background: tone }} />}
      </span>
      <span className="relative h-1.5 overflow-hidden rounded-full bg-[rgb(16_36_31/0.08)]" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: `${used * 100}%`, background: sla.kind === "paused" ? `repeating-linear-gradient(135deg, ${tone} 0 5px, color-mix(in oklab, ${tone} 55%, white) 5px 9px)` : tone }} />
      </span>
      <span className="font-mono text-[11px] whitespace-nowrap text-ink-3">{sla.detail}</span>
    </span>
  );
}

function TicketCard({ t, words, selected, onOpen, now }: { t: Ticket; words: string[]; selected: boolean; onOpen: (el: HTMLElement) => void; now: string }) {
  const people = usePeople();
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const lead = people[team[0] ?? ""];
  const hue = deskHue[t.desk];
  const look = DESK_LOOK[t.desk];
  const level = t.level ? PRIORITY_LOOK[t.level] : undefined;
  const descriptionHit = words.length > 0 && words.some((w) => t.description.toLowerCase().includes(w)) && !words.every((w) => `${t.title} ${t.client}`.toLowerCase().includes(w));
  const where = [t.site, t.asset].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={(e) => onOpen(e.currentTarget)}
      aria-haspopup="dialog"
      className={cn(
        "glass ticket-card group relative grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 overflow-hidden rounded-[22px] p-4 pl-5 text-left transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5",
        "xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,150px)_minmax(0,170px)_minmax(0,170px)_auto] xl:items-center xl:py-3.5",
      )}
      style={{ "--hue": hue, boxShadow: selected ? `inset 0 0 0 2px ${hue}, 0 20px 40px -24px ${hue}` : undefined } as CSSProperties}
    >
      {/* The desk's colour down the side */}
      <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[4px] rounded-r-full transition-[top,bottom] duration-300 group-hover:inset-y-1.5" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${hue} 70%, white), ${hue})` }} />

      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.3)] transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-3" style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${hue} 72%, white), ${hue})`, boxShadow: `0 10px 22px -12px ${hue}` }}>
        <look.icon size={20} />
      </span>

      <span className="min-w-0">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
          <span className="font-mono text-[11.5px] font-semibold text-ink">{highlight(t.code, words)}</span>
          {t.private && <PrivateTag className="h-5 text-[10.5px]" />}
          <span className="font-semibold" style={{ color: hue }}>
            {look.label}
          </span>
          {t.client && (
            <>
              <span className="text-ink-3/60">·</span>
              <span className="font-medium text-ink-2">{highlight(t.client, words)}</span>
            </>
          )}
        </span>
        <span className="mt-1 block text-[15.5px] leading-snug font-semibold tracking-[-0.01em] text-ink">{highlight(t.title, words)}</span>
        {(descriptionHit || where || t.contact) && <span className="mt-0.5 line-clamp-1 text-[12.5px] text-ink-3">{descriptionHit ? highlight(t.description, words) : where || t.contact}</span>}
      </span>

      {/* From xl these are columns; below that they wrap under the title */}
      <span className="col-span-2 flex flex-wrap items-center gap-x-5 gap-y-3 pl-[60px] xl:contents">
        <span className="flex flex-wrap items-center gap-1.5">
          {level && (
            <span className="inline-flex h-6 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-semibold text-paper" style={{ background: level.tone, boxShadow: `0 6px 14px -8px ${level.tone}` }}>
              <span className="size-1.5 rounded-full bg-paper/80" aria-hidden="true" />
              {level.label}
            </span>
          )}
          <StatusChip status={t.status} />
        </span>
        <span className="w-[150px] xl:w-auto">
          <SlaMeter t={t} />
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0">
            {team.slice(0, 3).map((id, i) => (
              <span key={id} className={cn("rounded-[30%] ring-2 ring-paper/90", i > 0 && "-ml-2")}>
                <Avatar id={id} size={28} />
              </span>
            ))}
          </span>
          <span className="min-w-0 text-[13px] leading-tight text-ink-2">
            {lead ? highlight(lead.name, words) : <span className="text-ink-3">Not assigned</span>}
            {team.length > 1 && <span className="block text-[11.5px] text-ink-3">+{team.length - 1} on it</span>}
          </span>
        </span>
        <span className="flex items-center gap-2 xl:justify-end">
          <span className="font-mono text-[11px] whitespace-nowrap text-ink-3">{formatWhen(t.openedAt, now)}</span>
          <span className="grid size-8 place-items-center rounded-full bg-[rgb(16_36_31/0.05)] text-ink-3 transition-[background-color,color,transform] duration-300 group-hover:translate-x-0.5 group-hover:bg-[var(--hue)] group-hover:text-paper">
            <IconArrowRight size={15} />
          </span>
        </span>
      </span>
      <span className="shine" aria-hidden="true" />
    </button>
  );
}

/** A figure that needs attention, and a tap that filters to it. */
function Kpi({ label, value, detail, hue, icon, on, onClick, index }: { label: string; value: string; detail: string; hue: string; icon: ReactNode; on: boolean; onClick: () => void; index: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="glass rise group flex min-w-0 items-center gap-3.5 rounded-[22px] p-4 text-left transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5"
      style={{ "--i": index, boxShadow: on ? `inset 0 0 0 2px ${hue}, 0 18px 36px -22px ${hue}` : undefined } as CSSProperties}
    >
      <GlassIcon hue={hue} size={42}>
        {icon}
      </GlassIcon>
      <span className="min-w-0">
        <span className="block text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{label}</span>
        <span className="block font-display text-[30px] leading-none text-ink" style={on ? { color: hue } : undefined}>
          <Odometer value={value} />
        </span>
        <span className="mt-1 block text-[12px] text-ink-3">{detail}</span>
      </span>
    </button>
  );
}

/* ── The page ─────────────────────────────────────────────── */

export function TicketsExplorer() {
  const { tickets, people, now, hiddenPrivate } = useLive();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("open");
  const [desk, setDesk] = useState<"all" | Desk>("all");
  const [assignee, setAssignee] = useState("all");
  const [sla, setSla] = useState<SlaFilter>("any");
  const [when, setWhen] = useState<When>("any");
  const [sort, setSort] = useState<Sort>("urgent");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Where the card that opened it was, so the ticket can grow out of it (and back into it).
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const search = useRef<HTMLInputElement>(null);

  const words = useMemo(() => tokenize(query), [query]);

  // Everything except the tab, so each tab can show how many it would hold.
  const narrowed = useMemo(() => {
    const kinds = SLA_OPTIONS.find((o) => o.value === sla)?.kinds ?? [];
    const from = whenFrom(when, now);
    return tickets.filter((t) => {
      if (desk !== "all" && t.desk !== desk) return false;
      if (assignee !== "all" && t.assignee !== assignee && !t.team?.includes(assignee)) return false;
      if (kinds.length && !kinds.includes(slaView(t).kind)) return false;
      if (from && datePart(t.openedAt) < from) return false;
      if (words.length) {
        const hay = haystack(t, people);
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [tickets, people, now, desk, assignee, sla, when, words]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((tb) => [tb.key, narrowed.filter(tb.test).length])) as Record<Tab, number>, [narrowed]);
  const shown = useMemo(() => narrowed.filter(TABS.find((tb) => tb.key === tab)!.test).toSorted(sorters(now)[sort]), [narrowed, tab, sort, now]);

  const flipRef = useFlip(shown.map((t) => t.id).join("|"));

  const selected = tickets.find((t) => t.id === selectedId) ?? null;
  const selectedIndex = shown.findIndex((t) => t.id === selectedId);

  // Open a ticket from the URL (?ticket=SNG-1036), e.g. from the overview.
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("ticket");
    const match = code ? tickets.find((t) => t.code === code) : undefined;
    if (!match) return;
    const frame = requestAnimationFrame(() => {
      if (isClosed(match.status)) setTab("all");
      setSelectedId(match.id);
    });
    return () => cancelAnimationFrame(frame);
    // Only on arrival: the link names a ticket once; later list changes mustn't reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A notification or search result clicked while this page is already open.
  useOpenHere("ticket", (code) => {
    const match = tickets.find((t) => t.code === code);
    if (!match) return;
    if (isClosed(match.status)) setTab("all");
    setOrigin(null);
    setSelectedId(match.id);
  });

  // Keep the URL in step with the open ticket, so it can be shared or refreshed.
  // Hands off until a ticket has been opened, so it can't strip a ?ticket= that
  // the deep-link effect above hasn't read yet (Strict Mode runs effects twice).
  const urlSynced = useRef(false);
  useEffect(() => {
    if (!selected && !urlSynced.current) return;
    urlSynced.current = true;
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("ticket", selected.code);
    else url.searchParams.delete("ticket");
    window.history.replaceState(window.history.state, "", url);
  }, [selected]);

  // "/" jumps to this page's search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (e.key === "/" && !(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        search.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const filtersActive = desk !== "all" || assignee !== "all" || sla !== "any" || when !== "any" || words.length > 0;
  function clearAll() {
    setQuery("");
    setDesk("all");
    setAssignee("all");
    setSla("any");
    setWhen("any");
  }

  function step(direction: -1 | 1) {
    if (!shown.length) return;
    const from = selectedIndex < 0 ? 0 : selectedIndex;
    const next = shown[(from + direction + shown.length) % shown.length];
    if (next) {
      setOrigin(null);
      setSelectedId(next.id);
    }
  }

  // The figures across the top, each a filter.
  const open = tickets.filter((t) => !isClosed(t.status));
  const breached = open.filter((t) => slaView(t).kind === "breach").length;
  const risk = open.filter((t) => slaView(t).kind === "risk").length;
  const thirdParty = tickets.filter((t) => t.status === "third_party").length;
  const closedThisWeek = tickets.filter((t) => t.closedAt && datePart(t.closedAt) >= weekStart(now)).length;
  const withResult = tickets.filter((t) => t.slaResult);
  const metRate = withResult.length ? Math.round((withResult.filter((t) => t.slaResult?.met).length / withResult.length) * 100) : 100;
  const assignees = [...new Set(tickets.flatMap((t) => (t.team?.length ? t.team : [t.assignee])))].map((id) => people[id]).filter((p): p is Person => p !== undefined);
  const show = (next: { tab?: Tab; sla?: SlaFilter; when?: When }) => {
    setTab(next.tab ?? "open");
    setSla(next.sla ?? "any");
    setWhen(next.when ?? "any");
  };
  const title = ["All", "tickets."];

  return (
    <SheenRoot className="mx-auto grid max-w-[1480px] gap-5">
      {/* Title */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">Tickets</p>
          <h1 className="font-display mt-1 text-[clamp(36px,4vw,50px)] leading-[1.02] font-[420] tracking-[-0.02em] text-ink">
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
          <p className="mt-1.5 text-[14.5px] text-ink-2 [animation:rise_.6s_var(--ease-soft)_.2s_both]">Every job across Support, Field and Dev, open and closed.</p>
          {hiddenPrivate && hiddenPrivate.total > 0 && (
            <p className="mt-2 flex items-start gap-2 text-[13px] leading-snug text-[#5b3a73] [animation:rise_.6s_var(--ease-soft)_.3s_both]">
              <IconLock size={14} className="mt-0.5 shrink-0" />
              {hiddenPrivate.total === 1 ? "1 private ticket" : `${hiddenPrivate.total} private tickets`} you aren&rsquo;t on{hiddenPrivate.open ? ` (${hiddenPrivate.open} open)` : ""}: only their people can open them.
            </p>
          )}
        </div>
        <Link
          href="/tickets/new"
          className="group relative flex h-12 items-center gap-2.5 overflow-hidden rounded-2xl px-6 text-[15px] font-semibold text-paper transition-transform hover:-translate-y-0.5 active:scale-[0.98] [animation:rise_.6s_var(--ease-soft)_.15s_both]"
          style={{ background: "linear-gradient(160deg, color-mix(in oklab, #1a4f43 72%, white), #1a4f43 60%)", boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.3), 0 18px 36px -16px #1a4f43" }}
        >
          <IconPlus size={18} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
          Log a ticket
          <span className="shine" aria-hidden="true" />
        </Link>
      </header>

      {/* What needs attention: each figure filters to itself */}
      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi index={1} label="Open" value={String(open.length)} detail="Across every desk" hue={HUE.forest} icon={<IconTicket size={19} />} on={tab === "open" && sla === "any" && when === "any"} onClick={() => show({})} />
        <Kpi index={2} label="Breached" value={String(breached)} detail={breached ? "Past their SLA now" : "Nothing over"} hue={HUE.brick} icon={<IconAlert size={19} />} on={sla === "breach"} onClick={() => show({ sla: "breach" })} />
        <Kpi index={3} label="At risk" value={String(risk)} detail="In their last stretch" hue={HUE.ochre} icon={<IconTimer size={19} />} on={sla === "risk"} onClick={() => show({ sla: "risk" })} />
        <Kpi index={4} label="Third party" value={String(thirdParty)} detail="SLA paused while they work" hue={HUE.harbour} icon={<StatusThirdParty size={19} />} on={tab === "third_party"} onClick={() => show({ tab: "third_party" })} />
        <Kpi index={5} label="Closed this week" value={String(closedThisWeek)} detail={`${metRate}% of SLAs met`} hue={HUE.teal} icon={<IconCheck size={19} strokeWidth={2.2} />} on={tab === "closed" && when === "week"} onClick={() => show({ tab: "closed", when: "week" })} />
      </section>

      {/* Search, filters and status */}
      <section aria-label="Search and filter" className="glass rise relative z-10 grid gap-3 rounded-[26px] p-3 sm:p-4" style={{ "--i": 6 } as CSSProperties}>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="group glass-inset relative flex h-12 min-w-[260px] flex-1 items-center rounded-2xl transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-forest-700),0_14px_30px_-18px_var(--color-forest-700)]">
            <span className="sr-only">Search tickets</span>
            <span className="grid w-12 shrink-0 place-items-center text-ink-3 transition-[color,transform] duration-300 group-focus-within:scale-110 group-focus-within:text-forest-700">
              <IconSearch size={19} />
            </span>
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any word: a client, a fault, a person, a reference…"
              className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[15px] text-ink outline-none placeholder:text-ink-3/75 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="pop-in mr-2 grid size-8 place-items-center rounded-lg text-ink-3 transition hover:bg-[rgb(16_36_31/0.06)] hover:text-ink">
                <IconClose size={16} />
              </button>
            ) : (
              <kbd className="mr-3 hidden h-6 min-w-6 place-items-center rounded-md bg-[rgb(16_36_31/0.06)] px-1.5 font-mono text-[11px] text-ink-3 sm:grid">/</kbd>
            )}
          </label>
          <div className="no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto">
            <FilterSelect label="Desk" value={desk} fallback="all" onChange={setDesk} options={[{ value: "all", label: "All" }, ...(["support", "field", "dev"] as Desk[]).map((d) => ({ value: d, label: deskMeta[d].label }))]} />
            <FilterSelect label="On it" value={assignee} fallback="all" onChange={setAssignee} options={[{ value: "all", label: "Anyone" }, ...assignees.map((p) => ({ value: p.id, label: p.name }))]} />
            <FilterSelect label="SLA" value={sla} fallback="any" onChange={setSla} options={SLA_OPTIONS} />
            <FilterSelect label="Opened" value={when} fallback="any" onChange={setWhen} options={WHEN_OPTIONS} />
            <FilterSelect label="Sort" value={sort} fallback="urgent" onChange={setSort} options={SORT_OPTIONS} />
            {filtersActive && (
              <button type="button" onClick={clearAll} className="pop-in inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-forest-700 hover:bg-forest-50">
                <IconClose size={15} />
                Clear
              </button>
            )}
          </div>
        </div>
        <GlassSegmented
          label="Status"
          value={tab}
          onChange={setTab}
          options={TABS.map((tb) => ({ value: tb.key, label: tb.label, count: counts[tb.key] }))}
          className="justify-self-start"
        />
      </section>

      {/* The list */}
      <section aria-label="Tickets" aria-live="polite" aria-busy="false">
        <p className="sr-only">
          {shown.length} {shown.length === 1 ? "ticket" : "tickets"} shown
        </p>
        {shown.length ? (
          <ol className="flex flex-col gap-2.5">
            {shown.map((t) => (
              <li key={t.id} ref={flipRef(t.id)}>
                <TicketCard
                  t={t}
                  words={words}
                  now={now}
                  selected={t.id === selectedId}
                  onOpen={(el) => {
                    setOrigin(el.getBoundingClientRect());
                    setSelectedId(t.id);
                  }}
                />
              </li>
            ))}
          </ol>
        ) : (
          <div className="glass pop-in grid place-items-center rounded-[26px] px-6 py-16 text-center">
            <GlassIcon hue={HUE.harbour} size={54}>
              <IconSearch size={24} />
            </GlassIcon>
            <p className="font-display mt-5 text-[24px] text-ink">Nothing matches that.</p>
            <p className="mt-1 text-[14px] text-ink-3">
              {query ? (
                <>
                  No {TABS.find((tb) => tb.key === tab)?.label.toLowerCase()} tickets mention &ldquo;{query}&rdquo;.
                </>
              ) : (
                "Try another status or fewer filters."
              )}
            </p>
            <button type="button" onClick={clearAll} className="mt-5 h-10 rounded-xl bg-forest-700 px-4 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800">
              Clear search and filters
            </button>
          </div>
        )}
      </section>

      <TicketDrawer
        ticket={selected}
        origin={origin}
        position={selectedIndex >= 0 ? { index: selectedIndex, total: shown.length } : undefined}
        onClose={() => setSelectedId(null)}
        onStep={step}
      />
    </SheenRoot>
  );
}
