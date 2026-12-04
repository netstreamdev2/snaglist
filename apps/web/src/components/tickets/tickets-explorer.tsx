"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useOpenHere } from "@/lib/open-here";
import { datePart, formatWhen, minutesBetween } from "@/lib/datetime";
import { deskMeta, isClosed, statusMeta, type Desk, type Person, type Ticket } from "@/lib/mock-data";
import { useLive, usePeople } from "@/components/live/live-data";
import { useFlip } from "@/lib/use-flip";
import { IconAlert, IconCheck, IconClose, IconPlus, IconSearch, IconTimer, StatusWaiting } from "@/components/icons";
import { FilterSelect } from "@/components/ui/filter-select";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, DeskBadge, DeskTag, PriorityMark, StatusChip } from "@/components/ui/primitives";
import { slaView, type SlaKind } from "./sla";
import { TicketDrawer } from "./ticket-drawer";

/* ─────────────────────────────────────────────────────────────
   All tickets: every job, open and closed. Search any word,
   narrow by status, desk, assignee, SLA outcome and when it was
   opened, sort, and open one to see everything about it. Rows
   glide to their new places when the list changes (FLIP).
   ───────────────────────────────────────────────────────────── */

type Tab = "all" | "open" | "third_party" | "waiting" | "closed";
type SlaFilter = "any" | "risk" | "breach" | "paused" | "met" | "missed";
type When = "any" | "today" | "week" | "month";
type Sort = "urgent" | "newest" | "oldest" | "priority";

const TABS: { key: Tab; label: string; test: (t: Ticket) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "open", label: "Open", test: (t) => !isClosed(t.status) },
  { key: "third_party", label: "Waiting on third party", test: (t) => t.status === "third_party" },
  { key: "waiting", label: "Waiting on client", test: (t) => t.status === "waiting" },
  { key: "closed", label: "Closed", test: (t) => isClosed(t.status) },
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

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "urgent", label: "Most urgent" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "priority", label: "Priority" },
];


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
      <mark key={i} className="bg-sand-300/80 text-ink">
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

const SLA_LOOK: Record<SlaKind, { className: string; icon: ReactNode }> = {
  met: { className: "border-forest-200 bg-forest-50 text-forest-800", icon: <IconCheck size={13} strokeWidth={2.2} /> },
  missed: { className: "border-[#efc2bb] bg-[#fbe9e6] text-breach", icon: <IconAlert size={13} /> },
  paused: { className: "border-[#cdd2ec] bg-[#f1f2fa] text-desk-dev", icon: <StatusWaiting size={13} /> },
  ok: { className: "border-sand-300 bg-sand-50 text-ink-2", icon: <IconTimer size={13} /> },
  risk: { className: "border-[#ecc9a6] bg-[#fbf0e4] text-[#8a3f06]", icon: <IconTimer size={13} /> },
  breach: { className: "border-[#efc2bb] bg-[#fbe9e6] text-breach", icon: <IconAlert size={13} /> },
  none: { className: "border-transparent bg-transparent text-ink-3", icon: null },
};

function SlaBadge({ t }: { t: Ticket }) {
  const sla = slaView(t);
  const look = SLA_LOOK[sla.kind];
  if (sla.kind === "none") return <span className="code-tag text-[11px] text-ink-3">No SLA</span>;
  return (
    <span className={cn("print-label inline-flex h-6 items-center gap-1.5 border px-1.5 whitespace-nowrap", look.className)}>
      {look.icon}
      {sla.label}
      <span className="font-normal normal-case opacity-80">{sla.detail}</span>
    </span>
  );
}

function TicketRow({ t, words, selected, onOpen, now }: { t: Ticket; words: string[]; selected: boolean; onOpen: () => void; now: string }) {
  const people = usePeople();
  const person = people[t.assignee];
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const descriptionHit = words.length > 0 && words.some((w) => t.description.toLowerCase().includes(w)) && !words.every((w) => `${t.title} ${t.client}`.toLowerCase().includes(w));

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="card-lift group relative grid w-full gap-x-6 gap-y-3 bg-paper p-4 text-left hover:-translate-y-0.5 xl:grid-cols-[minmax(0,1fr)_236px_180px_156px_132px] xl:items-center xl:py-3.5"
    >
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}

      <span className="flex min-w-0 items-start gap-3.5">
        <span className="shrink-0">
          <DeskBadge desk={t.desk} size={34} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2 text-xs">
            <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{highlight(t.code, words)}</span>
            <span className="text-sand-500">/</span>
            <DeskTag desk={t.desk} className="shrink-0" />
            <span className="text-sand-500">/</span>
            <span className="truncate font-medium text-ink-2">{highlight(t.client ?? "", words)}</span>
          </span>
          <span className="mt-1 flex items-center gap-2">
            <span className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">
              {highlight(t.title, words)}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-3">
            {descriptionHit ? highlight(t.description, words) : [t.site, t.asset].filter(Boolean).join(" · ") || t.contact}
          </span>
        </span>
      </span>

      {/* On phones and mid-size screens these wrap under the title; from xl they become columns */}
      <span className="flex flex-wrap items-center gap-2 pl-[48px] xl:contents">
        <span className="flex items-center gap-2">
          <PriorityMark priority={t.priority} level={t.level} showLabel={Boolean(t.level)} />
          <StatusChip status={t.status} />
        </span>
        <span>
          <SlaBadge t={t} />
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0">
            {team.slice(0, 3).map((id, i) => (
              <span key={id} className={cn("ring-2 ring-paper", i > 0 && "-ml-2")}>
                <Avatar id={id} size={26} />
              </span>
            ))}
          </span>
          <span className="truncate text-[13px] text-ink-2">
            {highlight(person?.name ?? "Unassigned", words)}
            {team.length > 1 && <span className="text-ink-3"> +{team.length - 1}</span>}
          </span>
        </span>
        <span className="code-tag text-[11px] whitespace-nowrap text-ink-3 xl:text-right">{formatWhen(t.openedAt, now)}</span>
      </span>
    </button>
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

/* ── The page ─────────────────────────────────────────────── */

export function TicketsExplorer() {
  const { tickets, people, now } = useLive();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("open");
  const [desk, setDesk] = useState<"all" | Desk>("all");
  const [assignee, setAssignee] = useState("all");
  const [sla, setSla] = useState<SlaFilter>("any");
  const [when, setWhen] = useState<When>("any");
  const [sort, setSort] = useState<Sort>("urgent");
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  // The underline slides to the active tab.
  const tabRefs = useRef(new Map<Tab, HTMLButtonElement>());
  const underline = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = tabRefs.current.get(tab);
    const bar = underline.current;
    if (!el || !bar) return;
    bar.style.width = `${el.offsetWidth}px`;
    bar.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [tab, counts]);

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
    if (next) setSelectedId(next.id);
  }

  const closedThisWeek = tickets.filter((t) => t.closedAt && datePart(t.closedAt) >= weekStart(now));
  const assignees = [...new Set(tickets.flatMap((t) => (t.team?.length ? t.team : [t.assignee])))].map((id) => people[id]).filter((p): p is Person => p !== undefined);
  const withResult = tickets.filter((t) => t.slaResult);
  const metRate = withResult.length ? Math.round((withResult.filter((t) => t.slaResult?.met).length / withResult.length) * 100) : 100;

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      {/* Title */}
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Tickets</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            All <span className="display-italic text-forest-700">tickets.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Every job across Support, Field and Dev, open and closed.</p>
        </div>
        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800"
        >
          <IconPlus size={18} strokeWidth={2} />
          Log a call
        </button>
      </header>

      {/* At a glance */}
      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Stat label="Open" value={String(tickets.filter((t) => !isClosed(t.status)).length)} />
        <Stat label="Waiting on a third party" value={String(tickets.filter((t) => t.status === "third_party").length)} tone="text-desk-dev" />
        <Stat label="Closed this week" value={String(closedThisWeek.length)} />
        <Stat label="SLAs met" value={`${metRate}%`} tone="text-forest-700" />
      </section>

      {/* Search and filters */}
      <section aria-label="Search and filter" className="rise space-y-3 [--i:2]">
        <label className="group relative flex h-14 items-center border border-sand-300 bg-paper shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors focus-within:border-forest-700 hover:border-sand-500 hover:focus-within:border-forest-700">
          <span className="sr-only">Search tickets</span>
          <span className="grid w-14 shrink-0 place-items-center text-ink-3 transition-[color,transform] duration-300 group-focus-within:scale-110 group-focus-within:text-forest-700">
            <IconSearch size={20} />
          </span>
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any word: a client, a fault, a person, a reference…"
            className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[15px] text-ink outline-none placeholder:text-ink-3/80 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="pop-in mr-2 grid size-9 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink">
              <IconClose size={17} />
            </button>
          ) : (
            <kbd className="code-tag mr-4 hidden h-6 min-w-6 place-items-center border border-sand-300 px-1.5 text-[11px] text-ink-3 sm:grid">/</kbd>
          )}
          <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-[2px] origin-left scale-x-0 bg-forest-700 transition-transform duration-300 group-focus-within:scale-x-100" />
        </label>

        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <FilterSelect
            label="Desk"
            value={desk}
            fallback="all"
            onChange={setDesk}
            options={[{ value: "all", label: "All" }, ...(["support", "field", "dev"] as Desk[]).map((d) => ({ value: d, label: deskMeta[d].label }))]}
          />
          <FilterSelect
            label="Assigned to"
            value={assignee}
            fallback="all"
            onChange={setAssignee}
            options={[{ value: "all", label: "Anyone" }, ...assignees.map((p) => ({ value: p.id, label: p.name }))]}
          />
          <FilterSelect label="SLA" value={sla} fallback="any" onChange={setSla} options={SLA_OPTIONS} />
          <FilterSelect label="Opened" value={when} fallback="any" onChange={setWhen} options={WHEN_OPTIONS} />
          <FilterSelect label="Sort" value={sort} fallback="urgent" onChange={setSort} options={SORT_OPTIONS} />
          {filtersActive && (
            <button type="button" onClick={clearAll} className="pop-in ml-1 inline-flex h-10 shrink-0 items-center gap-1.5 px-2 text-[13px] font-medium text-forest-700 hover:underline">
              <IconClose size={15} />
              Clear all
            </button>
          )}
        </div>
      </section>

      {/* Status tabs with a sliding underline */}
      <div className="rise [--i:3]">
        <div role="tablist" aria-label="Status" className="no-scrollbar relative flex overflow-x-auto border-b border-sand-300">
          {TABS.map((tb) => {
            const active = tab === tb.key;
            return (
              <button
                key={tb.key}
                ref={(el) => {
                  if (el) tabRefs.current.set(tb.key, el);
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tb.key)}
                className={cn("flex h-11 shrink-0 items-center gap-2 px-4 text-[13.5px] font-medium transition-colors first:pl-0", active ? "text-ink" : "text-ink-3 hover:text-ink")}
              >
                {tb.label}
                <span className={cn("code-tag text-[11px]", active ? "text-forest-700" : "text-ink-3")}>
                  <Odometer value={String(counts[tb.key])} />
                </span>
              </button>
            );
          })}
          <span ref={underline} aria-hidden="true" className="absolute bottom-[-1px] left-0 h-[2px] bg-forest-700 transition-[transform,width] duration-500 ease-soft" />
        </div>
      </div>

      {/* The list */}
      <section aria-label="Tickets" aria-live="polite" aria-busy="false">
        <p className="sr-only">
          {shown.length} {shown.length === 1 ? "ticket" : "tickets"} shown
        </p>
        {shown.length ? (
          <ol className="flex flex-col gap-2.5">
            {shown.map((t) => (
              <li key={t.id} ref={flipRef(t.id)}>
                <TicketRow t={t} words={words} now={now} selected={t.id === selectedId} onOpen={() => setSelectedId(t.id)} />
              </li>
            ))}
          </ol>
        ) : (
          <div className="pop-in grid place-items-center border border-dashed border-sand-400 bg-paper/60 px-6 py-16 text-center">
            <IconSearch size={28} className="text-sand-500" />
            <p className="mt-4 font-display text-[22px] text-ink">Nothing matches that.</p>
            <p className="mt-1 text-sm text-ink-3">
              {query ? (
                <>
                  No {TABS.find((tb) => tb.key === tab)?.label.toLowerCase()} tickets mention &ldquo;{query}&rdquo;.
                </>
              ) : (
                "Try a different status or fewer filters."
              )}
            </p>
            <button type="button" onClick={clearAll} className="mt-5 h-10 border border-sand-300 bg-paper px-4 text-[13px] font-medium text-ink transition hover:border-forest-700">
              Clear search and filters
            </button>
          </div>
        )}
      </section>

      <TicketDrawer
        ticket={selected}
        position={selectedIndex >= 0 ? { index: selectedIndex, total: shown.length } : undefined}
        onClose={() => setSelectedId(null)}
        onStep={step}
      />
    </div>
  );
}

