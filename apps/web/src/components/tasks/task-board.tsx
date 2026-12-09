"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { isClosed, type Ticket } from "@/lib/mock-data";
import {
  dayOf,
  endOfToday,
  freshSuggestions,
  groupTasks,
  hm,
  nineAm,
  planItems,
  smartTasks,
  whenLabel,
  type DayPlan,
  type SmartTask,
  type StoredTask,
  type TaskPriority,
  type TaskTicket,
} from "@/lib/smart-tasks";
import { useOpenTrip, useStoredTasks, type TaskInput } from "@/lib/tasks-live";
import { useLive } from "@/components/live/live-data";
import { useMyFollowUps } from "@/components/clients/client-phase2";
import { IconAlert, IconArrowRight, IconCheck, IconClose, IconPlus, IconSliders, IconTicket, IconBell } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { FilterSelect } from "@/components/ui/filter-select";
import { HUE } from "@/components/dashboard/glass";
import { Note, RowEdit } from "@/components/clients/glass-bits";
import { AiMark } from "@/components/brand/ai-mark";
import { burstFrom } from "@/components/tickets/intake/fx";
import { SNAG_AI } from "@/lib/ai-types";

/* ─────────────────────────────────────────────────────────────
   Tasks (2026-12-07): what to do next, for everyone. "Spotted for
   you" is worked out live from your own work (lib/smart-tasks.ts:
   SLAs past or near, jobs not started, clients and third parties
   gone quiet, follow-ups, a trip left running; admins also see the
   desk's gaps). Keep one on your list, tick it off or put it aside.
   Your own tasks sit under it, grouped by when they're due; admins
   give tasks to anyone in the workspace and see how they're going.
   Snag AI orders the lot into a plan for the day, and says why.
   Since 2026-12-09 a plain work list (see "Pieces" below).
   ───────────────────────────────────────────────────────────── */

const TONE: Record<SmartTask["tone"], string> = { breach: "#b3261e", risk: "#b45309", forest: HUE.forest, ochre: HUE.ochre, harbour: HUE.harbour, plum: HUE.plum };
const PRIORITY: Record<TaskPriority, { label: string; tone: string }> = { high: { label: "High", tone: "#b3261e" }, normal: { label: "Normal", tone: HUE.forest }, low: { label: "Low", tone: "#5e6a64" } };
const SPOTTED_SHOWN = 5;

type Due = "none" | "today" | "tomorrow" | "week" | "pick";
const DUE_CHOICES: { value: Due; label: string }[] = [
  { value: "none", label: "No date" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "week", label: "In a week" },
  { value: "pick", label: "Pick a time" },
];

const toTaskTicket = (t: Ticket): TaskTicket => ({
  id: t.id,
  code: t.code,
  title: t.title,
  client: t.client ?? null,
  clientId: t.clientId ?? null,
  desk: t.desk,
  status: t.status,
  level: t.level ?? null,
  team: t.team ?? (t.assignee ? [t.assignee] : []),
  loggedBy: t.loggedBy || null,
  createdAtMs: t.createdAtMs ?? 0,
  dueAtMs: t.dueAtMs ?? null,
  paused: t.pausedAtMs !== undefined,
  waitingOn: t.waiting?.on ?? null,
  waitingRef: t.waiting?.ref ?? null,
  waitingSinceMs: t.waiting?.sinceMs ?? null,
});

const hrefOf = (s: SmartTask) => {
  const t = s.target;
  if (t.kind === "ticket") return `/tickets?ticket=${t.code}`;
  if (t.kind === "client") return `/clients?client=${t.id}`;
  if (t.kind === "trip") return "/mileage";
  return "/tickets";
};

/** A datetime-local value ("2026-12-07T14:30") in Johannesburg, and back. */
const toLocalInput = (ms: number) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 16);
const fromLocalInput = (v: string) => (v ? Date.parse(`${v}:00+02:00`) : NaN);

function dueFrom(due: Due, picked: string, nowMs: number): number | null {
  if (due === "today") return Math.max(endOfToday(nowMs), nowMs + 3600_000);
  if (due === "tomorrow") return nineAm(1, nowMs);
  if (due === "week") return nineAm(7, nowMs);
  if (due === "pick") {
    const ms = fromLocalInput(picked);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/* ── Pieces ─────────────────────────────────────────────────── */

/*
 * 2026-12-09 (the user: "this is soooo AI slop", and the form sometimes didn't
 * show): a plain work list. No greeting headline, no number tiles, no purple
 * card; plain paper surfaces (no frosted glass, no fade-in on them, so the form
 * can't fail to paint), one add bar, the list, then what was spotted.
 */
const PANEL = "rounded-2xl bg-paper shadow-[0_0_0_1px_rgb(16_36_31/0.09),0_12px_32px_-24px_rgb(16_36_31/0.4)]";

function Panel({ id, title, count, action, children }: { id: string; title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className={PANEL}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-sand-300/60 px-4 py-3">
        <h2 id={`${id}-title`} className="text-[12.5px] font-semibold tracking-[0.08em] text-ink uppercase">
          {title}
        </h2>
        {count !== undefined && count > 0 && <span className="code-tag text-[11px] text-ink-3">{count}</span>}
        {action && <span className="ml-auto">{action}</span>}
      </header>
      {children}
    </section>
  );
}

/** A quiet text button for rows (Keep, Done, Not now). */
function RowButton({ onClick, children, muted }: { onClick: () => void; children: ReactNode; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold transition-colors duration-200 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]",
        muted ? "text-ink-3 hover:bg-sand-200/70 hover:text-ink-2" : "text-forest-700 hover:bg-forest-50",
      )}
    >
      {children}
    </button>
  );
}

/** The tick box: a check draws in when it's done. */
function TickBox({ done, onToggle, label, disabled }: { done: boolean; onToggle: (el: HTMLButtonElement) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => onToggle(e.currentTarget)}
      className={cn(
        "grid size-[22px] shrink-0 place-items-center rounded-[7px] transition-[background-color,box-shadow] duration-200 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)] disabled:opacity-50",
        done ? "bg-forest-700 text-paper" : "bg-white shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.25)] hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]",
      )}
    >
      {done && (
        <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="square" strokeLinejoin="miter" pathLength={1} className="draw [--dur:.3s]" />
        </svg>
      )}
    </button>
  );
}

/** Who a task is for, or who gave it: their kit avatar and first name. */
function PersonTag({ id, prefix }: { id: string; prefix: string }) {
  const { people } = useLive();
  const p = people[id];
  if (!p) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
      <Avatar id={id} size={18} />
      {prefix} <span className="font-semibold" style={{ color: kitFor(id).bg }}>{p.name.split(" ")[0]}</span>
    </span>
  );
}

/* ── The form (new task, or change one) ────────────────────── */

type FormProps = {
  me: string;
  isAdmin: boolean;
  nowMs: number;
  tickets: Ticket[];
  initial?: StoredTask;
  onSubmit: (t: TaskInput) => Promise<string | null>;
  onCancel?: () => void;
};

const dateInput = "h-9 rounded-lg bg-white px-2 text-[12.5px] text-ink shadow-[inset_0_0_0_1px_rgb(16_36_31/0.16)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]";

function TaskForm({ me, isAdmin, nowMs, tickets, initial, onSubmit, onCancel }: FormProps) {
  const { people } = useLive();
  const editing = Boolean(initial);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(initial?.notes));
  const [due, setDue] = useState<Due>(initial?.dueAtMs ? "pick" : "none");
  const [picked, setPicked] = useState(initial?.dueAtMs ? toLocalInput(initial.dueAtMs) : toLocalInput(nineAm(1, nowMs)));
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? "normal");
  const [ticketId, setTicketId] = useState(initial?.ticketId ?? "");
  const [owner, setOwner] = useState(initial?.owner ?? me);
  // A reminder pushed to their phone at a time (2026-12-08); off by default.
  const [remindOn, setRemindOn] = useState(Boolean(initial?.remindAtMs));
  const [remindAt, setRemindAt] = useState(initial?.remindAtMs ? toLocalInput(initial.remindAtMs) : toLocalInput(Math.ceil((nowMs + 3_600_000) / 900_000) * 900_000));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const goBtn = useRef<HTMLButtonElement>(null);

  const ticketOptions = useMemo(() => {
    const open = tickets.filter((t) => t.createdAtMs !== undefined && (!isClosed(t.status) || t.id === initial?.ticketId));
    const mine = (t: Ticket) => (t.team ?? []).includes(owner);
    const sorted = [...open].sort((a, b) => Number(mine(b)) - Number(mine(a)) || (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity));
    return [{ value: "", label: "None" }, ...sorted.slice(0, 60).map((t) => ({ value: t.id, label: `${t.code} · ${t.title}`, short: t.code }))];
  }, [tickets, owner, initial?.ticketId]);

  const peopleOptions = useMemo(
    () =>
      Object.values(people)
        .filter((p) => /^[0-9a-f-]{36}$/.test(p.id))
        .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)))
        .map((p) => ({ value: p.id, label: p.id === me ? `Me (${p.name})` : p.name, short: p.id === me ? "Me" : p.name })),
    [people, me],
  );

  const dueMs = dueFrom(due, picked, nowMs);
  const remindMs = remindOn && remindAt ? new Date(remindAt).getTime() : null;
  const valid = title.trim().length >= 2 && (due !== "pick" || dueMs !== null) && (!remindOn || (remindMs !== null && Number.isFinite(remindMs)));

  const submit = async () => {
    if (!valid || busy) return;
    if (remindMs !== null && remindMs !== initial?.remindAtMs && remindMs <= nowMs) return setError("Pick a reminder time that's still ahead.");
    setBusy(true);
    setError(null);
    const err = await onSubmit({ title, notes: showNotes ? notes : null, priority, dueAtMs: dueMs, remindAtMs: remindMs, ticketId: ticketId || null, owner });
    setBusy(false);
    if (err) return setError(err);
    if (!editing) {
      burstFrom(goBtn.current, HUE.forest, 10);
      setTitle("");
      setNotes("");
      setShowNotes(false);
      setRemindOn(false);
      setFlash((f) => f + 1);
      input.current?.focus();
    }
  };

  return (
    <form
      className="grid gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onCancel) onCancel();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-[220px] flex-1 items-center gap-2.5 rounded-xl bg-white px-3 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.16)] focus-within:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]">
          <IconPlus size={17} className="shrink-0 text-forest-700" />
          <span className="sr-only">{editing ? "What's the task" : "Add a task"}</span>
          <input
            ref={input}
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 200))}
            placeholder={editing ? "What's the task?" : "Add a task, e.g. call Ridgeback about the printer"}
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
            autoFocus={editing}
          />
        </label>
        <FilterSelect<Due> label="Due" value={due} fallback="none" options={DUE_CHOICES} onChange={setDue} />
        <FilterSelect<TaskPriority> label="Priority" value={priority} fallback="normal" options={(["high", "normal", "low"] as const).map((p) => ({ value: p, label: PRIORITY[p].label }))} onChange={setPriority} />
        <button ref={goBtn} type="submit" disabled={!valid || busy} className="h-10 shrink-0 rounded-xl bg-forest-700 px-4 text-[13.5px] font-semibold text-paper transition-colors duration-200 outline-none hover:bg-forest-800 focus-visible:shadow-[0_0_0_2px_var(--color-paper),0_0_0_4px_var(--color-forest-700)] disabled:bg-forest-700/40">
          {editing ? "Save" : owner === me ? "Add" : "Give task"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-10 shrink-0 rounded-xl px-3 text-[13.5px] font-semibold text-ink-2 hover:bg-sand-200/70">
            Cancel
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {due === "pick" && <input type="datetime-local" value={picked} onChange={(e) => setPicked(e.target.value)} aria-label="Due" className={dateInput} />}
        {due !== "none" && due !== "pick" && dueMs !== null && <span className="code-tag text-[11.5px] text-ink-3">due {whenLabel(dueMs, nowMs)}</span>}
        <FilterSelect label="Ticket" value={ticketId} fallback="" options={ticketOptions} onChange={setTicketId} />
        {isAdmin && !editing && <FilterSelect label="For" value={owner} fallback={me} options={peopleOptions} onChange={setOwner} />}
        <RowButton onClick={() => setRemindOn((v) => !v)} muted={!remindOn}>
          <IconBell size={14} />
          {remindOn ? `Reminding ${owner === me ? "me" : (people[owner]?.name.split(" ")[0] ?? "them")} on the phone` : "Remind on the phone"}
        </RowButton>
        {remindOn && <input type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} aria-label="Reminder time" className={dateInput} />}
        <RowButton onClick={() => setShowNotes((s) => !s)} muted={!showNotes}>
          <IconSliders size={14} />
          {showNotes ? "Hide notes" : "Notes"}
        </RowButton>
      </div>

      {showNotes && (
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value.slice(0, 2000))}
          rows={3}
          placeholder="Anything that helps: who to call, what was said, where it's kept."
          aria-label="Notes"
          className="rounded-xl bg-white px-3.5 py-2.5 text-[14px] text-ink shadow-[inset_0_0_0_1px_rgb(16_36_31/0.16)] outline-none placeholder:text-ink-3 focus:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]"
        />
      )}
      {owner !== me && !editing && (
        <p className="text-[12.5px] text-ink-3">
          <PersonTag id={owner} prefix="Giving it to" /> · they see it came from you, and you see when it&rsquo;s done.
        </p>
      )}
      {error && <Note tone="breach">{error}</Note>}
      {flash > 0 && !editing && (
        <span key={flash} role="status" className="sr-only">
          Task added.
        </span>
      )}
    </form>
  );
}

/* ── A row of your list ─────────────────────────────────────── */

function TaskRow({
  t,
  me,
  nowMs,
  ticket,
  onToggle,
  onEdit,
  onRemove,
}: {
  t: StoredTask;
  me: string;
  nowMs: number;
  ticket: Ticket | undefined;
  onToggle: (el: HTMLButtonElement) => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const done = t.doneAtMs !== null;
  const late = !done && t.dueAtMs !== null && t.dueAtMs < nowMs;
  const given = t.createdBy && t.createdBy !== me;
  const ticketClosed = ticket ? isClosed(ticket.status) : false;
  return (
    <li id={`task-t:${t.id}`} className={cn("group/row flex scroll-mt-28 items-start gap-3 px-4 py-2.5 transition-opacity duration-300", done && "opacity-60")} style={t.priority === "high" && !done ? { boxShadow: "inset 3px 0 0 #b3261e" } : undefined}>
      <span className="pt-px">
        <TickBox done={done} onToggle={onToggle} label={done ? `Not done: ${t.title}` : `Done: ${t.title}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14.5px] leading-snug break-words text-ink", done && "text-ink-3 line-through decoration-forest-700/50")}>{t.title}</p>
        {t.notes && <p className="mt-0.5 text-[12.5px] leading-snug break-words whitespace-pre-line text-ink-3">{t.notes}</p>}
        {(t.dueAtMs !== null || t.priority !== "normal" || ticket || given || t.smartKey || (!done && t.remindAtMs !== null && t.remindAtMs > nowMs)) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            {t.dueAtMs !== null && (
              <span className={cn("inline-flex items-center gap-1 code-tag text-[11px]", late ? "font-semibold text-[#b3261e]" : "text-ink-3")}>
                {late && <IconAlert size={12} />}
                {late ? `was due ${whenLabel(t.dueAtMs, nowMs)}` : whenLabel(t.dueAtMs, nowMs)}
              </span>
            )}
            {!done && t.remindAtMs !== null && t.remindAtMs > nowMs && (
              <span className="inline-flex items-center gap-1 code-tag text-[11px] text-forest-700" title="Pushed to their phone at this time">
                <IconBell size={12} />
                {whenLabel(t.remindAtMs, nowMs)}
              </span>
            )}
            {t.priority !== "normal" && (
              <span className="font-semibold" style={{ color: PRIORITY[t.priority].tone }}>
                {PRIORITY[t.priority].label}
              </span>
            )}
            {ticket && (
              <Link href={`/tickets?ticket=${ticket.code}`} className="inline-flex items-center gap-1 code-tag text-[11px] font-semibold text-forest-700 hover:underline">
                <IconTicket size={13} />
                {ticket.code}
                {ticketClosed && <span className="font-normal text-ink-3">· closed</span>}
              </Link>
            )}
            {t.smartKey && <span className="text-ink-3">spotted</span>}
            {given && <PersonTag id={t.createdBy!} prefix="From" />}
          </div>
        )}
      </div>
      {(onEdit || onRemove) && (
        <span className="flex shrink-0 items-center opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover/row:opacity-100 sm:group-focus-within/row:opacity-100">
          {onEdit && (
            <RowEdit onClick={onEdit} label={`Change: ${t.title}`}>
              <IconSliders size={15} />
            </RowEdit>
          )}
          {onRemove && (
            <RowEdit onClick={onRemove} label={`Delete: ${t.title}`}>
              <IconClose size={15} />
            </RowEdit>
          )}
        </span>
      )}
    </li>
  );
}

/* ── A smart suggestion ─────────────────────────────────────── */

function SpottedRow({ s, nowMs, onResolve }: { s: SmartTask; nowMs: number; onResolve: (how: "keep" | "done" | "dismiss", el: HTMLElement | null) => void }) {
  const tone = TONE[s.tone];
  const ref = useRef<HTMLLIElement>(null);
  return (
    <li ref={ref} id={`task-s:${s.key}`} className="flex scroll-mt-28 flex-wrap items-start gap-x-3 gap-y-1.5 px-4 py-3" style={{ boxShadow: `inset 3px 0 0 ${tone}` }}>
      <div className="min-w-0 flex-1 basis-[260px]">
        <p className="text-[14px] leading-snug font-semibold break-words text-ink">{s.title}</p>
        <p className="mt-0.5 text-[13px] leading-snug break-words text-ink-2">{s.subject}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
          <span className="font-semibold" style={{ color: tone }}>
            {s.why}
          </span>
          {s.dueAtMs !== null && s.kind !== "breached" && s.kind !== "risk" && <span className="code-tag text-[11px] text-ink-3">{dayOf(s.dueAtMs) === dayOf(nowMs) ? `today ${hm(s.dueAtMs)}` : whenLabel(s.dueAtMs, nowMs)}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-0.5">
        <Link href={hrefOf(s)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold text-forest-700 transition-colors duration-200 hover:bg-forest-50">
          {s.cta}
          <IconArrowRight size={13} />
        </Link>
        <RowButton onClick={() => onResolve("keep", ref.current)}>
          <IconPlus size={13} />
          Add to list
        </RowButton>
        <RowButton onClick={() => onResolve("done", ref.current)}>
          <IconCheck size={13} strokeWidth={2.2} />
          Done
        </RowButton>
        <RowButton muted onClick={() => onResolve("dismiss", ref.current)}>
          Not now
        </RowButton>
      </div>
    </li>
  );
}

/* ── Snag AI's plan ─────────────────────────────────────────── */

type PlanState = { status: "idle" } | { status: "thinking" } | { status: "ready"; plan: DayPlan; atMs: number } | { status: "error"; error: string };

function PlanPanel({ plan, onClose, resolve }: { plan: PlanState; onClose: () => void; resolve: (id: string) => { title: string; tone: string } | null }) {
  return (
    <section aria-labelledby="plan-title" aria-live="polite" className={cn(PANEL, "overflow-hidden")} style={{ boxShadow: `inset 0 3px 0 ${SNAG_AI.bg}, 0 0 0 1px rgb(16 36 31 / 0.09), 0 12px 32px -24px rgb(16 36 31 / 0.4)` }}>
      <header className="flex items-center gap-2 border-b border-sand-300/60 px-4 py-3">
        <span style={{ color: SNAG_AI.bg }}>
          <AiMark size={16} node={SNAG_AI.bg} thinking={plan.status === "thinking"} />
        </span>
        <h2 id="plan-title" className="text-[12.5px] font-semibold tracking-[0.08em] text-ink uppercase">
          Your day, in order
        </h2>
        <span className="ml-auto">
          <RowEdit onClick={onClose} label="Close the plan">
            <IconClose size={15} />
          </RowEdit>
        </span>
      </header>
      <div className="px-4 py-3">
        {plan.status === "ready" ? (
          <>
            <p className="text-[13.5px] leading-relaxed text-ink-2">{plan.plan.brief}</p>
            <ol className="mt-2.5 grid gap-0.5">
              {plan.plan.steps.map((step, i) => {
                const item = resolve(step.id);
                if (!item) return null;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() => document.getElementById(`task-${step.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      className="flex w-full items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors duration-200 hover:bg-sand-200/60"
                    >
                      <span className="code-tag w-5 shrink-0 pt-px text-right text-[12px] font-semibold" style={{ color: SNAG_AI.bg }}>
                        {i + 1}.
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] leading-snug font-semibold break-words text-ink">{item.title}</span>
                        {step.note && <span className="mt-0.5 block text-[12.5px] leading-snug break-words text-ink-3">{step.note}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-[11.5px] text-ink-3">Planned at {hm(plan.atMs)}. It only orders your tasks; nothing changes until you do it.</p>
          </>
        ) : plan.status === "thinking" ? (
          <p className="text-[13.5px] text-ink-3">Snag AI is putting your tasks in order…</p>
        ) : plan.status === "error" ? (
          <Note tone="breach">{plan.error}</Note>
        ) : null}
      </div>
    </section>
  );
}

/* ── The board ──────────────────────────────────────────────── */

export function TaskBoard({ orgId, me, isAdmin }: { orgId: string; me: string; isAdmin: boolean }) {
  const { tickets, nowMs } = useLive();
  const { list: stored, ready, actions } = useStoredTasks(orgId, me);
  const { list: follows } = useMyFollowUps(orgId, me);
  const trip = useOpenTrip(me);
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<PlanState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [ticking, setTicking] = useState<Set<string>>(new Set());

  const ticketById = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets]);
  const smart = useMemo(
    () =>
      smartTasks({
        me,
        isAdmin,
        tickets: tickets.filter((t) => t.createdAtMs !== undefined).map(toTaskTicket),
        followUps: follows.map((f) => ({ id: f.id, clientId: f.clientId, clientName: f.clientName, summary: f.summary, atMs: Date.parse(f.at) })),
        trip,
        nowMs,
      }),
    [me, isAdmin, tickets, follows, trip, nowMs],
  );
  const fresh = useMemo(() => (ready ? freshSuggestions(smart, stored, me) : []), [ready, smart, stored, me]);
  const mineOpen = stored.filter((t) => t.owner === me && (t.doneAtMs === null || ticking.has(t.id)));
  const doneToday = stored.filter((t) => t.owner === me && t.doneAtMs !== null && !t.dismissed && !ticking.has(t.id) && dayOf(t.doneAtMs) === dayOf(nowMs)).sort((a, b) => b.doneAtMs! - a.doneAtMs!);
  const given = stored.filter((t) => t.createdBy === me && t.owner !== me);
  const groups = groupTasks(mineOpen, nowMs);
  const overdue = mineOpen.filter((t) => t.dueAtMs !== null && t.dueAtMs < nowMs).length + fresh.filter((s) => s.urgency < 0).length;
  const spotted = showAll ? fresh : fresh.slice(0, SPOTTED_SHOWN);
  const openCount = mineOpen.filter((t) => t.doneAtMs === null).length;
  const dueToday = groups.find((g) => g.key === "today")?.tasks.length ?? 0;
  const planCount = fresh.length + openCount;
  const thinking = plan.status === "thinking";

  const report = (err: string | null) => setError(err);

  const tick = (t: StoredTask, el: HTMLButtonElement) => {
    if (t.doneAtMs !== null) return void actions.setDone(t.id, false).then(report);
    burstFrom(el, HUE.forest, 10);
    setTicking((s) => new Set(s).add(t.id));
    void actions.setDone(t.id, true).then(report);
    window.setTimeout(() => setTicking((s) => {
      const n = new Set(s);
      n.delete(t.id);
      return n;
    }), 650);
  };

  const resolveSpotted = (s: SmartTask, how: "keep" | "done" | "dismiss", el: HTMLElement | null) => {
    if (how !== "dismiss") burstFrom(el, how === "done" ? HUE.forest : TONE[s.tone], 8);
    void actions.resolve(s, how).then(report);
  };

  const askPlan = async () => {
    setPlan({ status: "thinking" });
    try {
      const res = await fetch("/api/ai/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: planItems(fresh, mineOpen.filter((t) => t.doneAtMs === null), nowMs) }) });
      const out = (await res.json()) as { ok: boolean; plan?: DayPlan; error?: string };
      setPlan(out.ok && out.plan ? { status: "ready", plan: out.plan, atMs: nowMs } : { status: "error", error: out.error ?? "Snag AI couldn't plan your day just now." });
    } catch {
      setPlan({ status: "error", error: "Snag AI couldn't be reached. Check your connection and try again." });
    }
  };

  const resolvePlan = (id: string) => {
    if (id.startsWith("s:")) {
      const s = smart.find((x) => `s:${x.key}` === id);
      return s ? { title: s.title, tone: TONE[s.tone] } : null;
    }
    const t = stored.find((x) => `t:${x.id}` === id && x.doneAtMs === null);
    return t ? { title: t.title, tone: HUE.forest } : null;
  };

  const editingTask = editing ? stored.find((t) => t.id === editing) : undefined;
  const summary = [overdue && `${overdue} late`, dueToday && `${dueToday} due today`, openCount && `${openCount} on your list`, fresh.length && `${fresh.length} spotted`].filter(Boolean).join(" · ");

  return (
    <div className="mx-auto grid max-w-[1280px] gap-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-[30px] leading-none font-[460] tracking-[-0.01em] text-ink">Tasks</h1>
        <p className="code-tag text-[12px] text-ink-3">{ready ? summary || "Nothing waiting on you" : " "}</p>
        <button
          type="button"
          onClick={() => void askPlan()}
          disabled={!planCount || thinking}
          title="Snag AI puts your tasks in order and says why"
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-paper px-3.5 text-[13.5px] font-semibold transition-colors duration-200 outline-none hover:bg-[#4b3fd1]/[0.06] focus-visible:shadow-[0_0_0_2px_#4b3fd1] disabled:opacity-45"
          style={{ color: SNAG_AI.bg, boxShadow: "inset 0 0 0 1px rgb(75 63 209 / 0.35)" }}
        >
          <AiMark size={16} node={SNAG_AI.bg} thinking={thinking} />
          {thinking ? "Planning…" : plan.status === "ready" ? "Plan again" : "Plan my day"}
        </button>
      </header>

      {error && <Note tone="breach">{error}</Note>}

      <section aria-label="Add a task" className={cn(PANEL, "p-3")}>
        <TaskForm me={me} isAdmin={isAdmin} nowMs={nowMs} tickets={tickets} onSubmit={actions.add} />
      </section>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 gap-4">
          <Panel id="list" title="Your list" count={openCount}>
            {!ready ? (
              <p className="px-4 py-4 text-[13.5px] text-ink-3">Loading your tasks…</p>
            ) : groups.length === 0 ? (
              <p className="px-4 py-4 text-[13.5px] text-ink-3">{fresh.length ? "Nothing on your list. Add one above, or add something spotted below." : "Nothing on your list. Add what you need to remember: a call to make, a part to order, a visit to book."}</p>
            ) : (
              groups.map((g) => (
                <div key={g.key} className="border-b border-sand-300/50 last:border-b-0">
                  <h3 className={cn("flex items-center gap-2 px-4 pt-3 pb-1 text-[11.5px] font-semibold tracking-[0.08em] uppercase", g.key === "overdue" ? "text-[#b3261e]" : "text-ink-3")}>
                    {g.label}
                    <span className="code-tag text-[10.5px] font-normal">{g.tasks.length}</span>
                  </h3>
                  <ul className="divide-y divide-sand-300/40 pb-1">
                    {g.tasks.map((t) =>
                      editing === t.id && editingTask ? (
                        <li key={t.id} className="bg-sand-100/60 px-4 py-3">
                          <TaskForm
                            me={me}
                            isAdmin={isAdmin}
                            nowMs={nowMs}
                            tickets={tickets}
                            initial={editingTask}
                            onCancel={() => setEditing(null)}
                            onSubmit={async (input) => {
                              const err = await actions.update(t.id, input);
                              if (!err) setEditing(null);
                              return err;
                            }}
                          />
                        </li>
                      ) : (
                        <TaskRow
                          key={t.id}
                          t={ticking.has(t.id) ? { ...t, doneAtMs: t.doneAtMs ?? nowMs } : t}
                          me={me}
                          nowMs={nowMs}
                          ticket={t.ticketId ? ticketById.get(t.ticketId) : undefined}
                          onToggle={(el) => tick(t, el)}
                          onEdit={t.createdBy === me ? () => setEditing(t.id) : undefined}
                          onRemove={t.createdBy === me ? () => void actions.remove(t.id).then(report) : undefined}
                        />
                      ),
                    )}
                  </ul>
                </div>
              ))
            )}
          </Panel>

          {fresh.length > 0 && (
            <Panel id="spotted" title="Spotted for you" count={fresh.length} action={<span className="text-[12px] text-ink-3">from your tickets, clients and trips</span>}>
              <ul className="divide-y divide-sand-300/50">
                {spotted.map((s) => (
                  <SpottedRow key={s.key} s={s} nowMs={nowMs} onResolve={(how, el) => resolveSpotted(s, how, el)} />
                ))}
              </ul>
              {fresh.length > SPOTTED_SHOWN && (
                <div className="border-t border-sand-300/50 px-2 py-1.5">
                  <RowButton onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${fresh.length}`}</RowButton>
                </div>
              )}
            </Panel>
          )}
        </div>

        <aside className="grid min-w-0 gap-4" aria-label="Plan and progress">
          {plan.status !== "idle" && <PlanPanel plan={plan} onClose={() => setPlan({ status: "idle" })} resolve={resolvePlan} />}

          <Panel id="done" title="Done today" count={doneToday.length}>
            {doneToday.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-ink-3">What you tick off today shows here, in case you need to take it back.</p>
            ) : (
              <ul className="divide-y divide-sand-300/40">
                {doneToday.slice(0, 12).map((t) => (
                  <li key={t.id} className="flex items-start gap-2.5 px-4 py-2">
                    <IconCheck size={15} strokeWidth={2.4} className="mt-0.5 shrink-0 text-forest-700" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] leading-snug break-words text-ink-2 line-through decoration-forest-700/40">{t.title}</span>
                      <span className="code-tag text-[10.5px] text-ink-3">{hm(t.doneAtMs!)}</span>
                    </span>
                    <RowButton muted onClick={() => void actions.setDone(t.id, false).then(report)}>
                      Undo
                    </RowButton>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {isAdmin && (
            <Panel id="given" title="Given by you" count={given.length}>
              {given.length === 0 ? (
                <p className="px-4 py-3 text-[13px] text-ink-3">Pick someone under &ldquo;For&rdquo; when you add a task. They see it came from you; you see when it&rsquo;s done.</p>
              ) : (
                <ul className="divide-y divide-sand-300/40">
                  {given
                    .sort((a, b) => Number(a.doneAtMs !== null) - Number(b.doneAtMs !== null) || (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity))
                    .slice(0, 20)
                    .map((t) => {
                      const late = t.doneAtMs === null && t.dueAtMs !== null && t.dueAtMs < nowMs;
                      return (
                        <li key={t.id} className="flex items-start gap-3 px-4 py-2.5">
                          <Avatar id={t.owner} size={26} />
                          <span className="min-w-0 flex-1">
                            <span className={cn("block text-[13.5px] leading-snug break-words text-ink", t.doneAtMs !== null && "text-ink-3 line-through")}>{t.title}</span>
                            <span className={cn("code-tag text-[11px]", t.doneAtMs !== null ? "text-forest-700" : late ? "font-semibold text-[#b3261e]" : "text-ink-3")}>
                              {t.doneAtMs !== null ? `done ${whenLabel(t.doneAtMs, nowMs)}` : late ? `late · was due ${whenLabel(t.dueAtMs!, nowMs)}` : t.dueAtMs !== null ? `due ${whenLabel(t.dueAtMs, nowMs)}` : "no date"}
                            </span>
                          </span>
                          <RowEdit onClick={() => void actions.remove(t.id).then(report)} label={`Take back: ${t.title}`}>
                            <IconClose size={15} />
                          </RowEdit>
                        </li>
                      );
                    })}
                </ul>
              )}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
