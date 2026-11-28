"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { STAGES, devItems, nextRelease, type Ci, type DevItem, type DevStage, type PrState } from "@/lib/dev-board";
import { people } from "@/lib/mock-data";
import { prefersReducedMotion } from "@/lib/motion";
import { developers as devTeam } from "@/lib/team";
import { useFlip } from "@/lib/use-flip";
import { useUrlSelection } from "@/lib/use-url-selection";
import { IconBranch, IconCheck, IconChevronRight, IconClose, IconIssue, IconMerge, IconSearch, StatusThirdParty } from "@/components/icons";
import { FilterSelect } from "@/components/ui/filter-select";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, PriorityMark } from "@/components/ui/primitives";

/* ─────────────────────────────────────────────────────────────
   The dev board: bugs and features from issue to release, with
   their GitHub trail. Drag cards between columns (or use the
   arrows), watch CI finish live, and ship the release train:
   every ready card slides to Released and gets its stamp.
   ───────────────────────────────────────────────────────────── */

const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.key, i])) as Record<DevStage, number>;

const KIND_LOOK: Record<DevItem["kind"], string> = {
  bug: "border-[#efc2bb] bg-[#fbe9e6] text-breach",
  feature: "border-[#cdd2ec] bg-[#f1f2fa] text-desk-dev",
  chore: "border-sand-300 bg-sand-50 text-ink-2",
};

const PR_LOOK: Record<PrState, { label: string; className: string }> = {
  draft: { label: "Draft", className: "text-ink-3" },
  open: { label: "Open", className: "text-forest-700" },
  changes: { label: "Changes asked", className: "text-risk" },
  approved: { label: "Approved", className: "font-semibold text-forest-700" },
  merged: { label: "Merged", className: "text-desk-dev" },
};

function bumpVersion(v: string) {
  const [major, minor, patch] = v.replace("v", "").split(".").map(Number);
  return `v${major}.${minor}.${(patch ?? 0) + 1}`;
}

/** CI as words and a glyph: a square spinner while running, a drawn tick when it passes. */
function CiBadge({ ci }: { ci: Ci }) {
  if (ci === "none") return null;
  return (
    <span key={ci} className="pop-in inline-flex items-center gap-1.5 [--d:0s]">
      {ci === "running" && <span className="size-2.5 animate-spin border-2 border-sand-300 border-t-forest-700" aria-hidden="true" />}
      {ci === "passing" && (
        <svg viewBox="0 0 24 24" className="size-3.5 text-ok" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="square" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="draw [--dur:0.35s]" />
        </svg>
      )}
      {ci === "failing" && <IconClose size={13} strokeWidth={2.6} className="text-breach" />}
      <span className={cn(ci === "passing" && "text-ok", ci === "failing" && "font-semibold text-breach", ci === "running" && "text-ink-2")}>
        {ci === "running" ? "Checks running" : ci === "passing" ? "Checks pass" : "Checks failing"}
      </span>
    </span>
  );
}

function DevCard({
  item,
  shipped,
  dragging,
  onOpen,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  item: DevItem;
  shipped: boolean;
  dragging: boolean;
  onOpen: () => void;
  onMove: (to: DevStage) => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
}) {
  const at = STAGE_INDEX[item.stage];
  const prev = STAGES[at - 1];
  const next = STAGES[at + 1];

  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      aria-labelledby={`${item.id}-title`}
      className={cn("card-lift group relative cursor-grab overflow-hidden bg-paper p-3.5 active:cursor-grabbing", dragging && "opacity-40")}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn("print-label inline-flex h-5 items-center border px-1 text-[9px]", KIND_LOOK[item.kind])}>{item.kind}</span>
          <span className="code-tag truncate text-[11px] font-semibold text-ink">{item.code}</span>
        </span>
        <PriorityMark priority={item.priority} showLabel={false} />
      </div>

      <h3 id={`${item.id}-title`} className="mt-2 text-[14px] leading-snug font-semibold text-ink">
        <button type="button" onClick={onOpen} className="text-left outline-none after:absolute after:inset-0 group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4 focus-visible:underline">
          {item.title}
        </button>
      </h3>
      <p className="mt-1 truncate text-xs text-ink-3">{item.client ? `${item.client}${item.ticketCode ? ` · from ${item.ticketCode}` : ""}` : "Internal"}</p>

      {item.blockedBy && (
        <p className="mt-2.5 flex items-center gap-1.5 border-l-2 border-risk bg-[#fbf0e4] px-2 py-1 text-[11.5px] text-[#8a3f06]">
          <StatusThirdParty size={13} /> Waiting on {item.blockedBy}
        </p>
      )}

      <div className="code-tag mt-3 space-y-1.5 text-[10.5px] text-ink-3">
        <p className="flex min-w-0 items-center gap-1.5">
          <IconIssue size={13} className="shrink-0" />#{item.issue}
          {item.branch && (
            <>
              <IconBranch size={13} className="ml-1.5 shrink-0" />
              <span className="truncate">{item.branch}</span>
            </>
          )}
        </p>
        {item.pr && (
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <IconMerge size={13} />
            PR #{item.pr.number} · <span key={item.pr.state} className={cn("pop-in [--d:0s]", PR_LOOK[item.pr.state].className)}>{PR_LOOK[item.pr.state].label}</span>
            <span className="text-ok">+{item.pr.additions}</span>
            <span className="text-breach">−{item.pr.deletions}</span>
          </p>
        )}
        {item.ci !== "none" && (
          <p>
            <CiBadge ci={item.ci} />
          </p>
        )}
      </div>

      <footer className="relative z-10 mt-3 flex items-center gap-2">
        <span className="flex items-center gap-1">
          <Avatar id={item.assignee} size={22} />
          {item.reviewers.map((r) => (
            <span key={r} className="opacity-80">
              <Avatar id={r} size={18} />
            </span>
          ))}
        </span>
        <span className="code-tag ml-auto text-[10px] text-ink-3">{item.release ? `Shipped ${item.release}` : item.inStageFor}</span>
        <span className="flex">
          <button
            type="button"
            disabled={!prev}
            onClick={() => prev && onMove(prev.key)}
            aria-label={prev ? `Move to ${prev.label}` : "Already in the first column"}
            className="grid size-6 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink disabled:opacity-25"
          >
            <IconChevronRight size={14} className="rotate-180" />
          </button>
          <button
            type="button"
            disabled={!next}
            onClick={() => next && onMove(next.key)}
            aria-label={next ? `Move to ${next.label}` : "Already released"}
            className="grid size-6 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink disabled:opacity-25"
          >
            <IconChevronRight size={14} />
          </button>
        </span>
      </footer>

      {/* CI running: a sweep along the bottom edge */}
      {item.ci === "running" && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden">
          <span className="sweep block h-full w-1/3 bg-forest-600" />
        </span>
      )}
      {item.ci === "failing" && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-breach" />}

      {/* Just shipped: the stamp lands and light runs across the card */}
      {shipped && (
        <>
          <span aria-hidden="true" className="glint pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.8),transparent)] [--d:0.35s]" />
          <span className="slam pointer-events-none absolute top-3 right-9 z-20 border-2 border-forest-700 bg-paper/90 px-2 py-1 font-mono text-[10px] font-bold tracking-[0.12em] text-forest-700 uppercase [--stamp-r:-8deg]">
            Shipped {item.release}
          </span>
        </>
      )}
    </article>
  );
}

function DevDrawer({ item, onClose, onMove }: { item: DevItem | null; onClose: () => void; onMove: (to: DevStage) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (item && d && !d.open) d.showModal();
  }, [item]);

  function finish() {
    setClosing(false);
    dialog.current?.close();
    onClose();
  }
  const requestClose = () => (prefersReducedMotion() ? finish() : setClosing(true));

  return (
    <dialog
      ref={dialog}
      aria-label={item ? `${item.code}: ${item.title}` : "Dev item"}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClick={(e) => e.target === dialog.current && requestClose()}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[520px] bg-transparent p-0 backdrop:animate-[fade-in_0.3s_ease] backdrop:bg-forest-950/40 backdrop:backdrop-blur-[2px]"
    >
      {item && (
        <div
          className={cn("flex h-full flex-col bg-sand-100 shadow-[-24px_0_48px_-12px_rgb(10_33_28/0.35)]", closing ? "drawer-out" : "drawer-right")}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) finish();
          }}
        >
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-sand-300 bg-paper px-4">
            <span className={cn("print-label inline-flex h-6 items-center border px-1.5", KIND_LOOK[item.kind])}>{item.kind}</span>
            <span className="code-tag text-[12px] font-semibold text-ink">{item.code}</span>
            <button type="button" onClick={requestClose} aria-label="Close" className="ml-auto grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
              <IconClose size={18} />
            </button>
          </div>

          <div key={item.id} className="panel-in flex-1 space-y-6 overflow-y-auto px-6 py-6">
            <div>
              <h2 className="font-display text-[26px] leading-[1.15] font-[440] text-ink">{item.title}</h2>
              <p className="mt-2 text-[13.5px] text-ink-3">
                {item.client ? item.client : "Internal work"}
                {item.ticketCode && (
                  <>
                    {" · "}
                    <Link href={`/tickets?ticket=${item.ticketCode}`} className="font-medium text-forest-700 underline-offset-4 hover:underline">
                      from {item.ticketCode}
                    </Link>
                  </>
                )}
              </p>
            </div>

            {/* Move it along: the five stages as one joined, sharp control */}
            <div>
              <p className="print-label mb-2 text-ink-3">Stage</p>
              <div className="grid grid-cols-5 border border-sand-300 bg-paper" role="group" aria-label="Stage">
                {STAGES.map((s) => {
                  const active = s.key === item.stage;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onMove(s.key)}
                      className={cn("h-10 px-1 text-[11.5px] font-medium transition-colors not-first:border-l not-first:border-sand-300", active ? "bg-forest-800 text-paper" : "text-ink-3 hover:bg-sand-100 hover:text-ink")}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {item.blockedBy && (
              <p className="flex items-center gap-2 border border-[#ecc9a6] bg-[#fbf0e4] p-3 text-[13.5px] text-[#8a3f06]">
                <StatusThirdParty size={16} /> Waiting on {item.blockedBy}
              </p>
            )}

            <section>
              <h3 className="print-label mb-2 text-ink-3">What and why</h3>
              <p className="text-[14px] leading-relaxed text-ink-2">{item.description}</p>
            </section>

            <section>
              <h3 className="print-label mb-2 text-ink-3">On GitHub</h3>
              <dl className="divide-y divide-sand-300/70 border-y border-sand-300/70 text-[13.5px]">
                <div className="flex items-center gap-3 py-2.5">
                  <IconIssue size={16} className="text-ink-3" />
                  <dt className="w-24 text-ink-3">Issue</dt>
                  <dd className="code-tag text-ink">#{item.issue}</dd>
                </div>
                {item.branch && (
                  <div className="flex items-center gap-3 py-2.5">
                    <IconBranch size={16} className="text-ink-3" />
                    <dt className="w-24 text-ink-3">Branch</dt>
                    <dd className="code-tag truncate text-ink">{item.branch}</dd>
                  </div>
                )}
                {item.pr && (
                  <div className="flex items-center gap-3 py-2.5">
                    <IconMerge size={16} className="text-ink-3" />
                    <dt className="w-24 text-ink-3">Pull request</dt>
                    <dd className="code-tag text-ink">
                      #{item.pr.number} · <span className={PR_LOOK[item.pr.state].className}>{PR_LOOK[item.pr.state].label}</span> · <span className="text-ok">+{item.pr.additions}</span>{" "}
                      <span className="text-breach">−{item.pr.deletions}</span> · {item.pr.comments} comments
                    </dd>
                  </div>
                )}
                {item.ci !== "none" && (
                  <div className="flex items-center gap-3 py-2.5">
                    <IconCheck size={16} className="text-ink-3" />
                    <dt className="w-24 text-ink-3">Checks</dt>
                    <dd className="code-tag">
                      <CiBadge ci={item.ci} />
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <section>
              <h3 className="print-label mb-2 text-ink-3">People</h3>
              <ul className="space-y-2 text-[13.5px]">
                <li className="flex items-center gap-2.5">
                  <Avatar id={item.assignee} size={26} />
                  <span className="font-semibold text-ink">{people[item.assignee]?.name}</span>
                  <span className="text-ink-3">· building it</span>
                </li>
                {item.reviewers.map((r) => (
                  <li key={r} className="flex items-center gap-2.5">
                    <Avatar id={r} size={26} />
                    <span className="font-semibold text-ink">{people[r]?.name}</span>
                    <span className="text-ink-3">· reviewing</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </dialog>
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

export function DevBoard() {
  const [items, setItems] = useState<DevItem[]>(devItems);
  const [query, setQuery] = useState("");
  const [assignee, setAssignee] = useState("all");
  const [customerOnly, setCustomerOnly] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<DevStage | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shipped, setShipped] = useState<Set<string>>(new Set());
  const [release, setRelease] = useState(nextRelease.version);
  const [lastShipped, setLastShipped] = useState<string | null>(null);

  // ?person=u-chris opens the board filtered to one developer (linked from the team page).
  useUrlSelection("person", assignee === "all" ? null : assignee, (id) => {
    if (devTeam.some((d) => d.id === id)) setAssignee(id);
  });

  // CI finishes on its own a few seconds after it starts, like the real thing.
  const ciTimers = useRef(new Map<string, number>());
  useEffect(() => {
    for (const it of items) {
      if (it.ci !== "running" || ciTimers.current.has(it.id)) continue;
      const timer = window.setTimeout(
        () => {
          ciTimers.current.delete(it.id);
          setItems((all) => all.map((x) => (x.id === it.id && x.ci === "running" ? { ...x, ci: "passing" } : x)));
        },
        3800 + (it.issue % 5) * 1300,
      );
      ciTimers.current.set(it.id, timer);
    }
  }, [items]);
  useEffect(() => {
    const timers = ciTimers.current;
    return () => {
      // Forget them too, so a remount (React Strict Mode does one in development) schedules again.
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  function move(id: string, to: DevStage, version = release) {
    setItems((all) =>
      all.map((it) => {
        if (it.id !== id || it.stage === to) return it;
        const next: DevItem = { ...it, stage: to, inStageFor: "just now" };
        if (to === "review") {
          next.pr = it.pr ? { ...it.pr, state: it.pr.state === "draft" ? "open" : it.pr.state } : { number: 500 + (it.issue % 100), state: "open", additions: 42, deletions: 7, comments: 0 };
          next.ci = "running";
        }
        if ((to === "ready" || to === "released") && next.pr) next.pr = { ...next.pr, state: "merged" };
        if (to === "released") {
          next.release = version;
          next.blockedBy = undefined;
        } else next.release = undefined;
        return next;
      }),
    );
    if (to === "released") {
      setShipped((s) => new Set(s).add(id));
      window.setTimeout(() => setShipped((s) => {
        const copy = new Set(s);
        copy.delete(id);
        return copy;
      }), 2600);
    }
  }

  function shipRelease() {
    const ready = items.filter((it) => it.stage === "ready").map((it) => it.id);
    if (!ready.length) return;
    const version = release;
    const gap = prefersReducedMotion() ? 0 : 320;
    ready.forEach((id, i) => window.setTimeout(() => move(id, "released", version), i * gap));
    window.setTimeout(() => {
      setLastShipped(version);
      setRelease(bumpVersion(version));
    }, ready.length * gap);
  }

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = useMemo(
    () =>
      items.filter((it) => {
        if (assignee !== "all" && it.assignee !== assignee && !it.reviewers.includes(assignee)) return false;
        if (customerOnly && !it.client) return false;
        if (words.length) {
          const hay = [it.code, it.title, it.client, it.ticketCode, it.branch, `#${it.issue}`, it.pr ? `#${it.pr.number}` : "", it.kind].join(" ").toLowerCase();
          if (!words.every((w) => hay.includes(w))) return false;
        }
        return true;
      }),
    [items, assignee, customerOnly, words],
  );

  const flipRef = useFlip(STAGES.map((s) => `${s.key}:${visible.filter((it) => it.stage === s.key).map((it) => it.id).join(",")}`).join("|"));

  const openItem = items.find((it) => it.id === openId) ?? null;
  const readyCount = items.filter((it) => it.stage === "ready").length;

  function onDrop(e: DragEvent, to: DevStage) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    if (id) move(id, to);
    setOver(null);
    setDragId(null);
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Desks</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Dev <span className="display-italic text-forest-700">board.</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">Bugs and features from the first issue to the release, with their GitHub trail.</p>
        </div>
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Stat label="Open bugs" value={String(items.filter((it) => it.kind === "bug" && it.stage !== "released").length)} />
        <Stat label="In review" value={String(items.filter((it) => it.stage === "review").length)} />
        <Stat label="Failing checks" value={String(items.filter((it) => it.ci === "failing").length)} tone="text-breach" />
        <Stat label="Shipped this week" value={String(items.filter((it) => it.stage === "released").length)} tone="text-forest-700" />
      </section>

      {/* The release train */}
      <section aria-label="Next release" className="grain-dark rise relative flex flex-wrap items-center gap-x-6 gap-y-3 overflow-hidden bg-forest-900 px-5 py-4 text-on-dark [--i:2] sm:px-6">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(60%_140%_at_100%_0%,rgb(37_93_80/0.9),transparent_70%)]" />
        <div className="min-w-0">
          <p className="print-label text-on-dark-3">Next release</p>
          <p className="mt-1 flex items-baseline gap-3">
            <span key={release} className="panel-in code-tag text-[26px] font-semibold text-paper">
              {release}
            </span>
            <span className="text-[13px] text-on-dark-2">Window {nextRelease.window}</span>
          </p>
        </div>
        <p className="text-[13.5px] text-on-dark-2">
          <span className="font-semibold text-paper">
            <Odometer value={String(readyCount)} className="align-bottom" />
          </span>{" "}
          {readyCount === 1 ? "change" : "changes"} ready to ship
          {lastShipped && <span key={lastShipped} className="pop-in ml-3 inline-flex items-center gap-1.5 text-sand-400 [--d:0s]"><IconCheck size={14} strokeWidth={2.4} /> {lastShipped} shipped</span>}
        </p>
        <button
          type="button"
          onClick={shipRelease}
          disabled={!readyCount}
          className="ml-auto inline-flex h-10 items-center gap-2 bg-sand-400 px-4 text-[13px] font-semibold text-forest-950 transition hover:bg-sand-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Ship {release}
          <IconChevronRight size={16} />
        </button>
      </section>

      {/* The dev team: who is building what. Pick someone to see only their work. */}
      <section aria-label="Dev team" className="rise no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 sm:mx-0 sm:px-0 [--i:3]">
        {devTeam.map((d) => {
          const mine = items.filter((it) => it.assignee === d.id && it.stage !== "released");
          const building = mine.filter((it) => it.stage === "doing").length;
          const inReview = mine.filter((it) => it.stage === "review").length;
          const toReview = items.filter((it) => it.reviewers.includes(d.id) && it.stage === "review").length;
          const active = assignee === d.id;
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={active}
              onClick={() => setAssignee(active ? "all" : d.id)}
              className={cn("card-lift relative flex min-w-[250px] flex-1 items-center gap-3 p-3 text-left hover:-translate-y-0.5", active ? "bg-forest-50" : "bg-paper")}
            >
              {active && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}
              <Avatar id={d.id} size={38} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[14px] font-semibold text-ink">{people[d.id]?.name}</span>
                  {d.onCall && <span className="print-label inline-flex h-5 items-center border border-forest-700 px-1 text-[9px] text-forest-700">On call</span>}
                </span>
                <span className="code-tag mt-0.5 block truncate text-[10.5px] text-ink-3">
                  {building} building · {inReview} in review · {toReview} to review
                </span>
                {/* Their cards, one segment each, coloured by column */}
                <span className="mt-2 flex h-1.5 gap-[2px]" aria-hidden="true">
                  {mine.map((it) => (
                    <span
                      key={it.id}
                      className={cn("flex-1 transition-colors duration-500", it.stage === "backlog" ? "bg-sand-300" : it.stage === "doing" ? "bg-desk-field" : it.stage === "review" ? "bg-desk-dev" : "bg-forest-600")}
                    />
                  ))}
                </span>
              </span>
            </button>
          );
        })}
        <Link href={`/developers?person=${assignee !== "all" ? assignee : (devTeam[0]?.id ?? "")}`} className="flex min-w-[140px] items-center justify-center gap-1.5 border border-dashed border-sand-400 px-3 text-[12.5px] font-medium text-forest-700 transition hover:border-forest-700">
          Team page
          <IconChevronRight size={14} />
        </Link>
      </section>

      {/* Filters */}
      <div className="rise flex flex-wrap items-center gap-2 [--i:4]">
        <label className="group relative flex h-10 min-w-[240px] flex-1 items-center border border-sand-300 bg-paper transition-colors focus-within:border-forest-700 hover:border-sand-500 hover:focus-within:border-forest-700 sm:max-w-[360px]">
          <span className="sr-only">Search the board</span>
          <span className="grid w-10 shrink-0 place-items-center text-ink-3 group-focus-within:text-forest-700">
            <IconSearch size={17} />
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Title, code, branch, #issue or PR…"
            className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[13.5px] text-ink outline-none placeholder:text-ink-3/80"
          />
        </label>
        <FilterSelect label="Person" value={assignee} fallback="all" onChange={setAssignee} options={[{ value: "all", label: "Everyone" }, ...devTeam.map((d) => ({ value: d.id, label: people[d.id]?.name ?? d.id }))]} />
        <button
          type="button"
          aria-pressed={customerOnly}
          onClick={() => setCustomerOnly((v) => !v)}
          className={cn("inline-flex h-10 items-center gap-2 border px-3 text-[13px] font-medium transition-colors", customerOnly ? "border-forest-700 bg-forest-50 text-forest-800" : "border-sand-300 bg-paper text-ink-2 hover:border-sand-500")}
        >
          <span className={cn("grid size-4 place-items-center border transition-colors", customerOnly ? "border-forest-700 bg-forest-700" : "border-sand-500")}>
            {customerOnly && <span className="pop-in size-1.5 bg-paper" />}
          </span>
          Reported by customers
        </button>
        <p className="code-tag ml-auto text-[11px] text-ink-3">Drag cards between columns, or use the arrows</p>
      </div>

      {/* The board */}
      <div className="rise no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 xl:grid xl:grid-cols-5 xl:overflow-visible [--i:5]">
        {STAGES.map((stage) => {
          const cards = visible.filter((it) => it.stage === stage.key);
          const total = items.filter((it) => it.stage === stage.key).length;
          const overLimit = stage.limit !== undefined && total > stage.limit;
          const isOver = over === stage.key;
          return (
            <section
              key={stage.key}
              aria-label={stage.label}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== stage.key) setOver(stage.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => onDrop(e, stage.key)}
              className={cn(
                "flex w-[82vw] max-w-[320px] shrink-0 snap-start flex-col border transition-colors duration-200 sm:w-[300px] xl:w-auto xl:max-w-none",
                isOver ? "border-forest-700 bg-forest-50/70" : "border-sand-300/70 bg-sand-100/60",
              )}
            >
              <header className="border-b border-sand-300/70 px-3.5 pt-3.5 pb-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-[13.5px] font-semibold text-ink">{stage.label}</h2>
                  <span className={cn("code-tag text-[12px]", overLimit ? "font-semibold text-risk" : "text-ink-2")}>
                    <Odometer value={String(total)} />
                    {stage.limit !== undefined && <span className="text-ink-3">/{stage.limit}</span>}
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-ink-3">{overLimit ? "Over the limit: finish something first" : stage.hint}</p>
                {stage.limit !== undefined && (
                  <div className="mt-2 flex h-1 gap-[2px]" aria-hidden="true">
                    {Array.from({ length: Math.max(stage.limit, total) }, (_, i) => (
                      <span key={i} className={cn("flex-1 transition-colors duration-300", i < total ? (i >= stage.limit! ? "bg-risk" : "bg-forest-600") : "bg-sand-300/70")} />
                    ))}
                  </div>
                )}
              </header>
              <ol className="flex min-h-[140px] flex-1 flex-col gap-2.5 p-2.5">
                {cards.map((item) => (
                  <li key={item.id} ref={flipRef(item.id)}>
                    <DevCard
                      item={item}
                      shipped={shipped.has(item.id)}
                      dragging={dragId === item.id}
                      onOpen={() => setOpenId(item.id)}
                      onMove={(to) => move(item.id, to)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", item.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(item.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                    />
                  </li>
                ))}
                {!cards.length && (
                  <li className={cn("grid flex-1 place-items-center border border-dashed p-4 text-center text-[12px] transition-colors", isOver ? "border-forest-700 text-forest-700" : "border-sand-400 text-ink-3")}>
                    {isOver ? "Drop to move here" : total ? "Hidden by filters" : "Nothing here"}
                  </li>
                )}
              </ol>
            </section>
          );
        })}
      </div>

      <p className="sr-only" aria-live="polite">
        {items.filter((it) => it.ci === "running").length} checks running
      </p>

      <DevDrawer item={openItem} onClose={() => setOpenId(null)} onMove={(to) => openItem && move(openItem.id, to)} />
    </div>
  );
}

