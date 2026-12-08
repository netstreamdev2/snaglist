"use client";

import Link from "next/link";
import { Fragment, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
import { IconAlert, IconArrowRight, IconCalendar, IconCheck, IconClose, IconPlus, IconSliders, IconTasks, IconTicket, IconBell } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar } from "@/components/ui/primitives";
import { FilterSelect } from "@/components/ui/filter-select";
import { GlassIcon, GlassSegmented, HUE, SheenRoot } from "@/components/dashboard/glass";
import { Note, RowEdit, Section, SoftButton, ToneTag, goCls, goStyle } from "@/components/clients/glass-bits";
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

function Tile({ label, value, detail, hue, icon, index }: { label: string; value: number; detail: string; hue: string; icon: ReactNode; index: number }) {
  return (
    <div className="glass rise flex min-w-0 items-center gap-3.5 rounded-[22px] p-4" style={{ "--i": index } as CSSProperties}>
      <GlassIcon hue={hue} size={42}>
        {icon}
      </GlassIcon>
      <span className="min-w-0">
        <span className="block text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{label}</span>
        <span className="block font-display text-[30px] leading-none text-ink">
          <Odometer value={String(value)} />
        </span>
        <span className="mt-1 block text-[12px] text-ink-3">{detail}</span>
      </span>
    </div>
  );
}

/** The round-cornered tick box: a check draws in when it's done. */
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
        "grid size-[26px] shrink-0 place-items-center rounded-[9px] transition-[background-color,box-shadow,transform] duration-300 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)] active:scale-90 disabled:opacity-50",
        done ? "bg-forest-700 text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_6px_14px_-6px_#1a4f43]" : "bg-paper/90 shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.22)] hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)] hover:scale-105",
      )}
    >
      {done && (
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="square" strokeLinejoin="miter" pathLength={1} className="draw [--dur:.35s]" />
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

/* ── The form (new task, or edit one you gave) ─────────────── */

type FormProps = {
  me: string;
  isAdmin: boolean;
  nowMs: number;
  tickets: Ticket[];
  initial?: StoredTask;
  onSubmit: (t: TaskInput) => Promise<string | null>;
  onCancel?: () => void;
};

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
    return [{ value: "", label: "No ticket" }, ...sorted.slice(0, 60).map((t) => ({ value: t.id, label: `${t.code} · ${t.title}`, short: t.code }))];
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
      burstFrom(goBtn.current, HUE.forest, 12);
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
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onCancel) onCancel();
      }}
    >
      <div className="flex flex-wrap items-stretch gap-2.5">
        <label className="field relative flex min-w-[240px] flex-1 items-center gap-2.5 border px-3.5">
          <IconPlus size={18} className={cn("shrink-0 text-forest-700 transition-transform duration-500", title && "rotate-90")} />
          <span className="sr-only">{editing ? "What's the task" : "Add a task"}</span>
          <input
            ref={input}
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 200))}
            placeholder={editing ? "What's the task?" : "Add a task: call Ridgeback about the printer…"}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
            autoFocus={editing}
          />
        </label>
        <button ref={goBtn} type="submit" disabled={!valid || busy} className={cn(goCls, "h-12 rounded-2xl px-5 text-[14px]")} style={goStyle}>
          {editing ? "Save" : owner === me ? "Add task" : "Give task"}
          <span className="shine" aria-hidden="true" />
        </button>
        {onCancel && (
          <SoftButton onClick={onCancel} size="lg" tone="ink">
            Cancel
          </SoftButton>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="When it's due">
          <IconCalendar size={16} className="mr-0.5 text-ink-3" />
          {DUE_CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={due === c.value}
              onClick={() => setDue(c.value)}
              className={cn("choice h-8 border px-2.5 text-[12.5px] font-medium", due === c.value ? "border-forest-700 bg-forest-700 text-paper" : "text-ink-2")}
            >
              {c.label}
            </button>
          ))}
          {due === "pick" && (
            <input type="datetime-local" value={picked} onChange={(e) => setPicked(e.target.value)} aria-label="Due" className="field h-8 border px-2 text-[12.5px] text-ink outline-none" />
          )}
          {due !== "none" && due !== "pick" && dueMs !== null && <span className="code-tag text-[11px] text-ink-3">{whenLabel(dueMs, nowMs)}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Reminder">
          <button type="button" aria-pressed={remindOn} onClick={() => setRemindOn((v) => !v)} className={cn("choice flex h-8 items-center gap-1.5 border px-2.5 text-[12.5px] font-medium", remindOn ? "border-forest-700 bg-forest-700 text-paper" : "text-ink-2")}>
            <IconBell size={14} />
            {remindOn ? `Remind ${owner === me ? "me" : (people[owner]?.name.split(" ")[0] ?? "them")}` : "Remind on the phone"}
          </button>
          {remindOn && <input type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} aria-label="Reminder time" className="field h-8 border px-2 text-[12.5px] text-ink outline-none" />}
        </div>
        <GlassSegmented<TaskPriority>
          label="Priority"
          value={priority}
          onChange={setPriority}
          options={(["high", "normal", "low"] as const).map((p) => ({ value: p, label: PRIORITY[p].label, dot: PRIORITY[p].tone }))}
        />
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <FilterSelect block label="About a ticket" value={ticketId} fallback="" options={ticketOptions} onChange={setTicketId} />
        {isAdmin && !editing ? (
          <FilterSelect block label="For" value={owner} fallback={me} options={peopleOptions} onChange={setOwner} />
        ) : (
          <button type="button" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes} className="choice flex h-10 items-center gap-2 border px-3 text-left text-[13px] font-medium text-ink-2">
            <IconSliders size={15} className="text-ink-3" />
            {showNotes ? "Hide notes" : "Add notes"}
          </button>
        )}
      </div>
      {isAdmin && !editing && (
        <button type="button" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes} className="justify-self-start text-[12.5px] font-semibold text-forest-700 hover:underline">
          {showNotes ? "Hide notes" : "Add notes"}
        </button>
      )}
      {showNotes && (
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 2000))} rows={3} placeholder="Anything that helps: who to call, what was said, where it's kept." aria-label="Notes" className="field border px-3.5 py-2.5 text-[14px] text-ink outline-none placeholder:text-ink-3" />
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
  index,
  onToggle,
  onEdit,
  onRemove,
}: {
  t: StoredTask;
  me: string;
  nowMs: number;
  ticket: Ticket | undefined;
  index: number;
  onToggle: (el: HTMLButtonElement) => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const done = t.doneAtMs !== null;
  const late = !done && t.dueAtMs !== null && t.dueAtMs < nowMs;
  const given = t.createdBy && t.createdBy !== me;
  const ticketClosed = ticket ? isClosed(ticket.status) : false;
  return (
    <li id={`task-t:${t.id}`} className="rise group/row scroll-mt-28" style={{ "--i": index } as CSSProperties}>
      <div className={cn("glass-inset flex items-start gap-3 rounded-2xl px-3.5 py-3 transition-opacity duration-300", done && "opacity-70")} style={t.priority === "high" && !done ? { boxShadow: "inset 3px 0 0 #b3261e, inset 0 1px 0 rgb(255 255 255 / 0.9), 0 0 0 1px rgb(16 36 31 / 0.06), 0 8px 18px -12px rgb(16 36 31 / 0.28)" } : undefined}>
        <span className="pt-0.5">
          <TickBox done={done} onToggle={onToggle} label={done ? `Not done: ${t.title}` : `Done: ${t.title}`} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[14.5px] leading-snug font-medium break-words text-ink", done && "text-ink-3 line-through decoration-forest-700/50")}>{t.title}</p>
          {t.notes && <p className="mt-0.5 text-[12.5px] leading-snug break-words whitespace-pre-line text-ink-3">{t.notes}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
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
            {t.priority !== "normal" && <ToneTag tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</ToneTag>}
            {ticket && (
              <Link href={`/tickets?ticket=${ticket.code}`} className="inline-flex items-center gap-1 code-tag text-[11px] font-semibold text-forest-700 hover:underline">
                <IconTicket size={13} />
                {ticket.code}
                {ticketClosed && <span className="font-normal text-ink-3">· closed</span>}
              </Link>
            )}
            {t.smartKey && <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-3"><AiMark size={12} node={SNAG_AI.node} />spotted</span>}
            {given && <PersonTag id={t.createdBy!} prefix="From" />}
          </div>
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
      </div>
    </li>
  );
}

/* ── A smart suggestion ─────────────────────────────────────── */

function SpottedCard({ s, index, nowMs, onResolve }: { s: SmartTask; index: number; nowMs: number; onResolve: (how: "keep" | "done" | "dismiss", el: HTMLElement | null) => void }) {
  const tone = TONE[s.tone];
  const ref = useRef<HTMLLIElement>(null);
  return (
    <li ref={ref} id={`task-s:${s.key}`} className="rise scroll-mt-28" style={{ "--i": index } as CSSProperties}>
      <div className="glass-inset lift relative overflow-hidden rounded-[20px] py-3.5 pr-3.5 pl-5" style={{ boxShadow: `inset 4px 0 0 ${tone}, inset 0 1px 0 rgb(255 255 255 / 0.9), 0 0 0 1px rgb(16 36 31 / 0.06), 0 10px 22px -14px ${tone}` }}>
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-[260px]">
            <p className="text-[14.5px] leading-snug font-semibold break-words text-ink">{s.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug break-words text-ink-2">{s.subject}</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-2">
              <ToneTag tone={tone}>{s.why}</ToneTag>
              {s.dueAtMs !== null && s.kind !== "breached" && s.kind !== "risk" && <span className="code-tag text-[11px] text-ink-3">{dayOf(s.dueAtMs) === dayOf(nowMs) ? `today ${hm(s.dueAtMs)}` : whenLabel(s.dueAtMs, nowMs)}</span>}
            </p>
          </div>
          <Link href={hrefOf(s)} className={cn(goCls, "h-9 shrink-0 rounded-xl px-3.5 text-[12.5px]")} style={{ ...goStyle, background: `linear-gradient(160deg, color-mix(in oklab, ${tone} 72%, white), ${tone} 60%)`, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.3), 0 12px 24px -14px ${tone}` }}>
            {s.cta}
            <IconArrowRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5" />
            <span className="shine" aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <SoftButton size="sm" onClick={() => onResolve("keep", ref.current)}>
            <IconPlus size={14} />
            Add to my list
          </SoftButton>
          <SoftButton size="sm" onClick={() => onResolve("done", ref.current)}>
            <IconCheck size={14} strokeWidth={2.2} />
            Done
          </SoftButton>
          <SoftButton size="sm" tone="ink" onClick={() => onResolve("dismiss", ref.current)}>
            Not now
          </SoftButton>
        </div>
      </div>
    </li>
  );
}

/* ── Snag AI's plan ─────────────────────────────────────────── */

type PlanState = { status: "idle" } | { status: "thinking" } | { status: "ready"; plan: DayPlan; atMs: number } | { status: "error"; error: string };

function PlanCard({ count, plan, onPlan, resolve }: { count: number; plan: PlanState; onPlan: () => void; resolve: (id: string) => { title: string; tone: string } | null }) {
  const thinking = plan.status === "thinking";
  return (
    <section aria-labelledby="plan-title" className="glass-dark rise relative overflow-hidden rounded-[28px] p-5 sm:p-6 [--i:3]" style={{ background: `linear-gradient(155deg, color-mix(in oklab, ${SNAG_AI.bg} 88%, black), rgb(22 18 64 / 0.94))` }}>
      <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full opacity-50 blur-3xl" style={{ background: SNAG_AI.node }} />
      <header className="relative flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-[14px] bg-white/10 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]">
          <AiMark size={24} thinking={thinking} node={SNAG_AI.node} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="plan-title" className="font-display text-[21px] leading-tight text-white">
            Plan my day
          </h2>
          <p className="text-[12.5px] text-white/70">Snag AI puts your tasks in order and says why.</p>
        </div>
      </header>

      <div className="relative mt-4" aria-live="polite">
        {plan.status === "ready" ? (
          <>
            <p className="text-[14px] leading-relaxed text-white/90">{plan.plan.brief}</p>
            <ol className="mt-4 grid gap-2">
              {plan.plan.steps.map((step, i) => {
                const item = resolve(step.id);
                if (!item) return null;
                return (
                  <li key={step.id} className="rise" style={{ "--i": i } as CSSProperties}>
                    <button
                      type="button"
                      onClick={() => document.getElementById(`task-${step.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      className="flex w-full items-start gap-3 rounded-2xl bg-white/[0.07] px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)] transition-[background-color,translate] duration-300 hover:-translate-y-px hover:bg-white/[0.12]"
                    >
                      <span className="code-tag grid size-6 shrink-0 place-items-center rounded-lg text-[11px] font-semibold text-[#14123a]" style={{ background: SNAG_AI.node }}>
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] leading-snug font-semibold break-words text-white">{item.title}</span>
                        {step.note && <span className="mt-0.5 block text-[12.5px] leading-snug break-words text-white/70">{step.note}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </>
        ) : thinking ? (
          <div className="grid gap-2" aria-label="Snag AI is planning">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-11 rounded-2xl bg-white/[0.07] motion-safe:animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
            ))}
          </div>
        ) : plan.status === "error" ? (
          <p className="rounded-xl bg-white/10 px-3.5 py-2.5 text-[13px] text-white/90">{plan.error}</p>
        ) : (
          <p className="text-[13.5px] leading-relaxed text-white/75">{count ? `${count} thing${count === 1 ? "" : "s"} on your plate. Ask for the order to take them in: what's late comes first, then whoever is waiting on you.` : "Nothing on your plate right now. Add a task, or come back when work comes in."}</p>
        )}
      </div>

      <button
        type="button"
        onClick={onPlan}
        disabled={!count || thinking}
        className="group relative mt-4 inline-flex h-11 items-center gap-2 overflow-hidden rounded-xl px-4 text-[13.5px] font-semibold text-[#14123a] transition-[translate,filter] duration-300 hover:-translate-y-0.5 hover:brightness-105 disabled:translate-y-0 disabled:opacity-50"
        style={{ background: SNAG_AI.node, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.5), 0 14px 28px -14px ${SNAG_AI.node}` }}
      >
        {thinking ? "Planning…" : plan.status === "ready" ? "Plan again" : "Plan my day"}
        <IconArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-0.5" />
        <span className="shine" aria-hidden="true" />
      </button>
      {plan.status === "ready" && <p className="mt-2 text-[11.5px] text-white/55">Planned at {hm(plan.atMs)}. It only orders your tasks; nothing changes until you do it.</p>}
    </section>
  );
}

/* ── The board ──────────────────────────────────────────────── */

export function TaskBoard({ orgId, me, firstName, isAdmin }: { orgId: string; me: string; firstName: string; isAdmin: boolean }) {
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

  const report = (err: string | null) => setError(err);

  const tick = (t: StoredTask, el: HTMLButtonElement) => {
    if (t.doneAtMs !== null) return void actions.setDone(t.id, false).then(report);
    burstFrom(el, HUE.forest, 12);
    setTicking((s) => new Set(s).add(t.id));
    void actions.setDone(t.id, true).then(report);
    window.setTimeout(() => setTicking((s) => {
      const n = new Set(s);
      n.delete(t.id);
      return n;
    }), 650);
  };

  const resolveSpotted = (s: SmartTask, how: "keep" | "done" | "dismiss", el: HTMLElement | null) => {
    if (how !== "dismiss") burstFrom(el, how === "done" ? HUE.forest : TONE[s.tone], 10);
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
  const words = ["Your", "tasks."];
  const openCount = mineOpen.filter((t) => t.doneAtMs === null).length;
  const greeting = (() => {
    const h = Number(hm(nowMs).slice(0, 2));
    return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
  })();

  return (
    <SheenRoot className="mx-auto grid max-w-[1480px] gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </p>
          <h1 className="mt-1 font-display text-[clamp(36px,4vw,50px)] leading-[1.02] font-[420] tracking-[-0.02em] text-ink">
            {words.map((w, i) => (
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
          <p className="mt-1.5 max-w-[64ch] text-[14.5px] text-ink-2 [animation:rise_.6s_var(--ease-soft)_.2s_both]">What your work needs from you next, spotted from your tickets, clients and trips, and anything you add yourself.{isAdmin ? " You can give tasks to anyone in the workspace." : ""}</p>
        </div>
      </header>

      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile index={1} label="On your list" value={openCount} detail={openCount ? `${groups.find((g) => g.key === "today")?.tasks.length ?? 0} due today` : "Nothing added yet"} hue={HUE.forest} icon={<IconTasks size={19} />} />
        <Tile index={2} label="Spotted for you" value={fresh.length} detail={fresh.length ? "From your tickets and clients" : "Nothing needs you"} hue={HUE.violet} icon={<AiMark size={19} node={SNAG_AI.node} />} />
        <Tile index={3} label="Overdue" value={overdue} detail={overdue ? "Late, or past an SLA" : "Nothing late"} hue={overdue ? HUE.brick : HUE.olive} icon={overdue ? <IconAlert size={19} /> : <IconCheck size={19} strokeWidth={2.2} />} />
        <Tile index={4} label="Done today" value={doneToday.length} detail={doneToday.length ? "Ticked off since midnight" : "Tick one off"} hue={HUE.teal} icon={<IconCheck size={19} strokeWidth={2.2} />} />
      </section>

      {error && <Note tone="breach">{error}</Note>}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="grid min-w-0 gap-5">
          <section aria-label="Add a task" className="glass rise relative z-10 rounded-[28px] p-4 sm:p-5 [--i:4]">
            <TaskForm me={me} isAdmin={isAdmin} nowMs={nowMs} tickets={tickets} onSubmit={actions.add} />
          </section>

          {fresh.length > 0 && (
            <Section id="spotted" index={5} title="Spotted for you" meta={String(fresh.length)} action={<span className="inline-flex items-center gap-1.5 text-[12px] text-ink-3"><AiMark size={14} node={SNAG_AI.node} />Worked out from your work, live</span>}>
              <ul className="grid gap-2.5">
                {spotted.map((s, i) => (
                  <SpottedCard key={s.key} s={s} index={i} nowMs={nowMs} onResolve={(how, el) => resolveSpotted(s, how, el)} />
                ))}
              </ul>
              {fresh.length > SPOTTED_SHOWN && (
                <div className="mt-3">
                  <SoftButton onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${fresh.length}`}</SoftButton>
                </div>
              )}
            </Section>
          )}

          <Section id="list" index={6} title="Your list" meta={openCount ? String(openCount) : undefined}>
            {!ready ? (
              <div className="grid gap-2">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="glass-inset h-[62px] rounded-2xl motion-safe:animate-pulse" />
                ))}
              </div>
            ) : groups.length === 0 ? (
              <div className="grid place-items-center px-4 py-10 text-center">
                <GlassIcon hue={HUE.forest} size={52}>
                  <IconTasks size={24} />
                </GlassIcon>
                <p className="mt-4 font-display text-[22px] text-ink">A clear list.</p>
                <p className="mt-1 max-w-sm text-[13.5px] text-ink-3">{fresh.length ? "Keep something you spotted above, or add your own." : "Add what you need to remember: a call to make, a part to order, a visit to book."}</p>
              </div>
            ) : (
              <div className="grid gap-5">
                {groups.map((g) => (
                  <div key={g.key}>
                    <h4 className={cn("mb-2 flex items-center gap-2 text-[12px] font-semibold tracking-wide uppercase", g.key === "overdue" ? "text-[#b3261e]" : "text-ink-3")}>
                      {g.label}
                      <span className="code-tag text-[10.5px] font-normal">{g.tasks.length}</span>
                    </h4>
                    <ul className="grid gap-2">
                      {g.tasks.map((t, i) =>
                        editing === t.id && editingTask ? (
                          <li key={t.id} className="glass-inset rounded-2xl p-3.5">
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
                            index={i}
                            onToggle={(el) => tick(t, el)}
                            onEdit={t.createdBy === me ? () => setEditing(t.id) : undefined}
                            onRemove={t.createdBy === me ? () => void actions.remove(t.id).then(report) : undefined}
                          />
                        ),
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        <aside className="grid min-w-0 gap-5 xl:sticky xl:top-[100px]" aria-label="Plan and progress">
          <PlanCard count={fresh.length + openCount} plan={plan} onPlan={() => void askPlan()} resolve={resolvePlan} />

          <Section id="done" index={7} title="Done today" meta={doneToday.length ? String(doneToday.length) : undefined}>
            {doneToday.length === 0 ? (
              <p className="text-[13.5px] text-ink-3">What you tick off today lands here, in case you need to take it back.</p>
            ) : (
              <ul className="grid gap-1.5">
                {doneToday.slice(0, 12).map((t) => (
                  <li key={t.id} className="flex items-start gap-2.5 rounded-xl px-1 py-1.5">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md bg-forest-700/12 text-forest-700">
                      <IconCheck size={13} strokeWidth={2.4} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] leading-snug break-words text-ink-2 line-through decoration-forest-700/40">{t.title}</span>
                      <span className="code-tag text-[10.5px] text-ink-3">{hm(t.doneAtMs!)}</span>
                    </span>
                    <button type="button" onClick={() => void actions.setDone(t.id, false).then(report)} className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-forest-700 hover:bg-paper/80">
                      Undo
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {isAdmin && (
            <Section id="given" index={8} title="Given by you" meta={given.length ? String(given.length) : undefined}>
              {given.length === 0 ? (
                <p className="text-[13.5px] text-ink-3">Pick someone under &ldquo;For&rdquo; when you add a task. They see it came from you; you see when it&rsquo;s done.</p>
              ) : (
                <ul className="grid gap-2">
                  {given
                    .sort((a, b) => Number(a.doneAtMs !== null) - Number(b.doneAtMs !== null) || (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity))
                    .slice(0, 20)
                    .map((t) => {
                      const late = t.doneAtMs === null && t.dueAtMs !== null && t.dueAtMs < nowMs;
                      return (
                        <li key={t.id} className="glass-inset flex items-start gap-3 rounded-2xl px-3 py-2.5">
                          <Avatar id={t.owner} size={28} />
                          <span className="min-w-0 flex-1">
                            <span className={cn("block text-[13.5px] leading-snug font-medium break-words text-ink", t.doneAtMs !== null && "text-ink-3 line-through")}>{t.title}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-2">
                              {t.doneAtMs !== null ? (
                                <ToneTag tone={HUE.forest}>Done {whenLabel(t.doneAtMs, nowMs)}</ToneTag>
                              ) : late ? (
                                <ToneTag tone="#b3261e">Late · was due {whenLabel(t.dueAtMs!, nowMs)}</ToneTag>
                              ) : (
                                <span className="code-tag text-[11px] text-ink-3">{t.dueAtMs !== null ? `due ${whenLabel(t.dueAtMs, nowMs)}` : "no date"}</span>
                              )}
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
            </Section>
          )}
        </aside>
      </div>
    </SheenRoot>
  );
}
