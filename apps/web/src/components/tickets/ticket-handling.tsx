"use client";

import { useMemo, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { formatDuration, formatWhen } from "@/lib/datetime";
import { localTime } from "@/lib/local-time";
import { isClosed, type Desk, type Level, type Ticket } from "@/lib/mock-data";
import { moveTicket, postTicketUpdate, setTicketPriority, setTicketTeam } from "@/app/actions/tickets";
import { useClock, useLive } from "@/components/live/live-data";
import { IconAlert, IconCheck, IconNavigate, IconPin, IconSearch, IconSend, IconTimer, StatusDone, StatusNew, StatusProgress, StatusThirdParty, StatusWaiting } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { PriorityPicker, PRIORITY_LOOK } from "./priority-picker";

/*
 * Working a ticket from the drawer: the SLA clock, moving it on (with the
 * details each move needs: who you're waiting on and their reference, how
 * it was resolved, why it's being reopened), written updates, and for
 * admins the team and the priority. The database has the last word on
 * every one of these (move_ticket, add_ticket_update, set_ticket_assignees).
 */

export type DbStatus = "new" | "in_progress" | "en_route" | "on_site" | "waiting_client" | "third_party" | "done";

/** The web's status names → the database's. */
export const toDb = (s: Ticket["status"]): DbStatus => (s === "waiting" ? "waiting_client" : s === "released" ? "done" : s === "in_review" ? "in_progress" : s);

/** The statuses that make sense for each desk, in working order (the same as the phone). */
export const FLOW: Record<Desk, DbStatus[]> = {
  support: ["new", "in_progress", "waiting_client", "third_party", "done"],
  field: ["new", "en_route", "on_site", "waiting_client", "third_party", "done"],
  dev: ["new", "in_progress", "waiting_client", "third_party", "done"],
};

export const STATUS_INFO: Record<DbStatus, { label: string; hint: string; Icon: (p: { size?: number; className?: string }) => ReactNode; tone: string }> = {
  new: { label: "New", hint: "Logged, not started", Icon: StatusNew, tone: "text-ink-3" },
  in_progress: { label: "In progress", hint: "Someone's working on it", Icon: StatusProgress, tone: "text-forest-600" },
  en_route: { label: "On the way", hint: "Driving to site", Icon: IconNavigate, tone: "text-forest-600" },
  on_site: { label: "On site", hint: "At the client's site", Icon: IconPin, tone: "text-forest-700" },
  waiting_client: { label: "Waiting on client", hint: "Clock keeps running", Icon: StatusWaiting, tone: "text-sand-700" },
  third_party: { label: "Waiting on third party", hint: "Clock pauses", Icon: StatusThirdParty, tone: "text-desk-dev" },
  done: { label: "Closed", hint: "Needs a resolution", Icon: StatusDone, tone: "text-ok" },
};

const THIRD_PARTIES = ["Telkom", "Openserve", "Vodacom", "MTN", "Liquid", "Vumatel", "Dell", "HP", "Microsoft", "Supplier"];

/** May this person move the ticket? The person who logged it, anyone on it, or an admin. */
export function useCanMove(t: Ticket) {
  const { viewer } = useLive();
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  return !viewer.readOnly && Boolean(viewer.id) && (viewer.isAdmin || team.includes(viewer.id) || t.loggedBy === viewer.id);
}

/* ── The SLA clock ─────────────────────────────────────────── */

/** One digit that rolls quickly to its next value (the overview countdown's motion, sized for any font). */
function TickDigit({ value }: { value: string }) {
  const [current, setCurrent] = useState(value);
  const [previous, setPrevious] = useState<string | null>(null);
  if (value !== current) {
    setPrevious(current);
    setCurrent(value);
  }
  return (
    <span className="relative inline-block h-[1.15em] w-[1ch] overflow-hidden align-top">
      {previous !== null && (
        <span key={`out-${previous}-${current}`} className="digit-out absolute inset-0 text-center leading-[1.15em]">
          {previous}
        </span>
      )}
      <span key={`in-${current}`} className="digit-in absolute inset-0 text-center leading-[1.15em]">
        {current}
      </span>
    </span>
  );
}

/** A clock that ticks every second: digits keyed from the right, so a shrinking clock doesn't reshuffle them. */
function TickClock({ value }: { value: string }) {
  const chars = value.split("");
  return (
    <span className="inline-flex h-[1.15em] items-start leading-[1.15em] tabular-nums">
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex">
        {chars.map((ch, i) => {
          const key = chars.length - i;
          // Digits roll in slots one character wide; everything else ("d", ":", the space) keeps its own width.
          return /[0-9]/.test(ch) ? <TickDigit key={key} value={ch} /> : <span key={key} className="inline-block whitespace-pre">{ch}</span>;
        })}
      </span>
    </span>
  );
}

const hms = (ms: number) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return d ? `${d}d ${pad(h)}:${pad(m)}:${pad(s % 60)}` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
};

/**
 * A live SLA clock: the time left (or over) ticking every second, a meter
 * of the whole window with the last quarter marked, and the facts that
 * explain it: when it's due, the window for its priority, how long it has
 * been paused, and how often it was reopened. Closed tickets show whether
 * the SLA was met, by how much, and how long it took.
 */
export function SlaClock({ t }: { t: Ticket }) {
  const nowMs = useClock(1000);
  const { now } = useLive();
  if (t.dueAtMs === undefined || !t.slaTotal) return null;
  const span = t.slaTotal * 60000;
  const pausedLive = t.pausedAtMs ? nowMs - t.pausedAtMs : 0;
  const pausedMin = (t.pausedTotalMin ?? 0) + pausedLive / 60000;
  const level = t.level ? PRIORITY_LOOK[t.level] : undefined;

  if (t.closedAtMs || isClosed(t.status)) {
    const met = t.slaResult?.met ?? true;
    const took = t.closedAtMs && t.createdAtMs ? (t.closedAtMs - t.createdAtMs) / 60000 - (t.pausedTotalMin ?? 0) : undefined;
    return (
      <div className={cn("border", met ? "border-forest-200 bg-forest-50" : "border-[#efc2bb] bg-[#fbe9e6]")}>
        <div className="flex items-center gap-3 p-3.5">
          <span className={cn("pop-in grid size-10 shrink-0 place-items-center text-paper", met ? "bg-forest-700" : "bg-breach")}>{met ? <IconCheck size={19} strokeWidth={2.2} /> : <IconAlert size={19} />}</span>
          <div className="min-w-0 flex-1">
            <p className={cn("font-mono text-[10.5px] tracking-[0.12em] uppercase", met ? "text-forest-700" : "text-breach")}>SLA {met ? "met" : "missed"}</p>
            <p className="mt-0.5 text-[15px] font-semibold text-ink">{t.slaResult ? (met ? `${formatDuration(t.slaResult.marginMin)} to spare` : `${formatDuration(t.slaResult.marginMin)} over`) : "Closed"}</p>
          </div>
          {took !== undefined && (
            <div className="text-right">
              <p className="print-label text-ink-3">Took</p>
              <p className="font-mono text-[13px] text-ink">{formatDuration(took)}</p>
            </div>
          )}
        </div>
        <Facts
          items={[
            ["Window", `${formatDuration(t.slaTotal)}${level ? ` · ${level.label}` : ""}`],
            ["Paused", pausedMin >= 1 ? formatDuration(pausedMin) : "Never"],
            ["Reopened", t.reopenCount ? (t.reopenCount === 1 ? "Once" : `${t.reopenCount} times`) : "No"],
          ]}
        />
      </div>
    );
  }

  const paused = Boolean(t.pausedAtMs);
  const left = t.dueAtMs - (t.pausedAtMs ?? nowMs);
  const used = Math.max(0, Math.min(1, 1 - left / span));
  const breached = left < 0;
  const risk = !breached && (left / span < 0.25 || left <= 90 * 60000);
  const state = paused ? "paused" : breached ? "breach" : risk ? "risk" : "ok";
  const look = {
    ok: { label: "On track", text: "text-forest-700", bar: "bg-forest-600" },
    risk: { label: "At risk", text: "text-risk", bar: "bg-risk" },
    breach: { label: "Breached", text: "text-breach", bar: "bg-breach" },
    paused: { label: "Paused", text: "text-desk-dev", bar: "bg-desk-dev" },
  }[state];
  const dueNow = t.dueAtMs + pausedLive;

  return (
    <div className="border border-sand-300 bg-paper" aria-live="off">
      <div className="flex items-end justify-between gap-4 p-4 pb-3">
        <div className="min-w-0">
          <p className={cn("flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase", look.text)}>
            <IconTimer size={14} />
            SLA · {look.label}
          </p>
          <p className={cn("mt-1 font-mono text-[34px] font-medium", breached ? "text-breach" : "text-ink")}>
            <TickClock value={hms(left)} />
          </p>
          <p className="mt-1.5 text-[12.5px] text-ink-3">{paused ? "left, standing still while a third party works on it" : breached ? "over the SLA" : "left on the SLA"}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="print-label text-ink-3">{breached ? "Was due" : "Due"}</p>
          <p className="mt-1 font-mono text-[13px] text-ink">{formatWhen(localTime(dueNow), now)}</p>
          {paused && <p className="mt-0.5 font-mono text-[10.5px] text-desk-dev">moves while paused</p>}
        </div>
      </div>

      {/* The window: the last quarter is the risk zone; breached runs off the end. */}
      <div className="px-4 pb-4">
        <div className="relative h-2.5 bg-sand-200">
          <span aria-hidden="true" className="absolute inset-y-0 right-0 w-1/4 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgb(180_83_9/0.18)_4px_6px)]" />
          <div className={cn("grow-right relative h-full transition-[width] duration-700 ease-out motion-reduce:transition-none", look.bar, paused && "bg-[repeating-linear-gradient(135deg,var(--color-desk-dev)_0_6px,rgb(91_109_181/0.55)_6px_10px)]")} style={{ width: `${used * 100}%` }} />
          {!breached && <span aria-hidden="true" className="absolute -top-1 -bottom-1 w-[2px] bg-ink transition-[left] duration-700 ease-out motion-reduce:transition-none" style={{ left: `calc(${used * 100}% - 1px)` }} />}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[10px] text-ink-3">
          <span>Logged</span>
          <span>{Math.round(used * 100)}% used</span>
          <span>{formatDuration(t.slaTotal)}</span>
        </div>
      </div>

      <Facts
        items={[
          ["Window", `${formatDuration(t.slaTotal)}${level ? ` · ${level.label}` : ""}`],
          ["Paused", pausedMin >= 1 ? `${formatDuration(pausedMin)}${paused ? " so far" : ""}` : "Never"],
          ["Reopened", t.reopenCount ? (t.reopenCount === 1 ? "Once" : `${t.reopenCount} times`) : "No"],
        ]}
      />
    </div>
  );
}

function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-3 divide-x divide-sand-300/70 border-t border-sand-300/70">
      {items.map(([k, v]) => (
        <div key={k} className="px-3.5 py-2.5">
          <dt className="print-label text-ink-3">{k}</dt>
          <dd className="mt-0.5 truncate font-mono text-[12px] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ── Moving it on ──────────────────────────────────────────── */

const field = "h-10 w-full border border-sand-300 bg-paper px-3 text-[13.5px] text-ink outline-none transition placeholder:text-ink-3 focus:border-forest-700";
const area = "w-full resize-none border border-sand-300 bg-paper px-3 py-2.5 text-[13.5px] leading-relaxed text-ink outline-none transition placeholder:text-ink-3 focus:border-forest-700";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="print-label text-ink-2">{label}</span>
        {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="panel-in border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">{text}</p>;
}

/**
 * Status, done properly: every status the desk uses as a tile, the current
 * one stamped with how long it has been there. Pick another and the details
 * it needs open underneath: who you're waiting on and their reference, how
 * it was resolved (with what that means for the SLA), or just a note. A
 * closed ticket shows its resolution and can be reopened with a reason.
 */
export function WorkPanel({ t, sinceMs, id }: { t: Ticket; sinceMs?: number; id?: string }) {
  const router = useRouter();
  const nowMs = useClock(30000);
  const { people, now } = useLive();
  const canMove = useCanMove(t);
  const current = toDb(t.status);
  const closed = current === "done";
  const flow = FLOW[t.desk];

  const [pick, setPick] = useState<DbStatus | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reopenTo, setReopenTo] = useState<DbStatus>(t.desk === "field" ? "new" : "in_progress");
  const [note, setNote] = useState("");
  const [on, setOn] = useState("");
  const [ref, setRef] = useState("");
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const choose = (s: DbStatus) => {
    setError(null);
    if (s === pick) return setPick(null);
    setPick(s);
    // Editing the current waiting state starts from what's recorded.
    setOn(s === current ? (t.waiting?.on ?? "") : s === "waiting_client" ? (t.client ?? "") : "");
    setRef(s === current ? (t.waiting?.ref ?? "") : "");
  };

  const submit = (status: DbStatus) => {
    setError(null);
    start(async () => {
      const r = await moveTicket({ ticket: t.id, status, note, waitingOn: on, waitingRef: ref, resolution });
      if (!r.ok) return setError(r.error);
      setPick(null);
      setReopening(false);
      setNote("");
      setOn("");
      setRef("");
      setResolution("");
      router.refresh();
    });
  };

  // What closing now would mean for the SLA.
  const closingSla = t.dueAtMs !== undefined ? t.dueAtMs + (t.pausedAtMs ? nowMs - t.pausedAtMs : 0) - nowMs : undefined;
  const closer = t.closedBy ? people[t.closedBy]?.name : undefined;

  if (closed) {
    return (
      <section id={id} className="scroll-mt-4">
        <h3 className="print-label mb-2 text-ink-3">Resolution</h3>
        <div className="border border-sand-300 bg-paper">
          <div className="flex items-start gap-3 p-4">
            <span className="grid size-9 shrink-0 place-items-center bg-forest-700 text-paper">
              <StatusDone size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-ink">
                Closed{closer ? ` by ${closer}` : ""}
                {t.closedAt && <span className="font-normal text-ink-3"> · {formatWhen(t.closedAt, now)}</span>}
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed whitespace-pre-line text-ink-2">{t.resolution ?? "No resolution was written."}</p>
            </div>
          </div>
          {canMove && !reopening && (
            <div className="border-t border-sand-300/70 p-3">
              <button type="button" onClick={() => setReopening(true)} className="h-10 w-full border border-sand-300 text-[13px] font-semibold text-ink transition hover:border-forest-700 hover:text-forest-800">
                Reopen ticket
              </button>
            </div>
          )}
          {reopening && (
            <div className="panel-in grid gap-3 border-t border-sand-300/70 bg-sand-50 p-4">
              <Field label="Why is it being reopened?" hint="Required">
                <textarea autoFocus rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="The client called back: the link dropped again at 09:10." className={area} />
              </Field>
              <div className="grid gap-1.5">
                <span className="print-label text-ink-2">Reopen as</span>
                <div className="flex flex-wrap gap-1.5">
                  {flow
                    .filter((s) => s !== "done" && s !== "third_party" && s !== "waiting_client")
                    .map((s) => (
                      <button key={s} type="button" aria-pressed={reopenTo === s} onClick={() => setReopenTo(s)} className={cn("h-9 border px-3 text-[12.5px] font-medium transition", reopenTo === s ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")}>
                        {STATUS_INFO[s].label}
                      </button>
                    ))}
                </div>
              </div>
              <p className="text-[12px] text-ink-3">The SLA picks up where it stopped: the time it spent closed doesn&rsquo;t count.</p>
              <ErrorLine text={error} />
              <div className="flex gap-2">
                <button type="button" disabled={pending || !note.trim()} onClick={() => submit(reopenTo)} className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50">
                  {pending ? "Reopening…" : "Reopen ticket"}
                </button>
                <button type="button" onClick={() => setReopening(false)} className="h-10 border border-sand-300 px-4 text-[13px] text-ink-2 transition hover:border-forest-700">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  const inStatus = sinceMs ? (nowMs - sinceMs) / 60000 : undefined;
  return (
    <section id={id} className="scroll-mt-4">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="print-label text-ink-3">Move it on</h3>
        {!canMove && <span className="text-[11.5px] text-ink-3">Only whoever logged it, the people on it, or an admin</span>}
      </div>

      {t.waiting && (
        <div className={cn("mb-2 flex gap-3 border p-3.5", t.waiting.kind === "third_party" ? "border-[#cdd2ec] bg-[#f1f2fa]" : "border-sand-300 bg-sand-50")}>
          <span className={cn("grid size-9 shrink-0 place-items-center text-paper", t.waiting.kind === "third_party" ? "bg-desk-dev" : "bg-sand-600")}>{t.waiting.kind === "third_party" ? <StatusThirdParty size={18} /> : <StatusWaiting size={18} />}</span>
          <div className="min-w-0 flex-1 text-[13.5px]">
            <p>
              <span className="font-semibold text-ink">Waiting on {t.waiting.on ?? (t.waiting.kind === "client" ? "the client" : "a third party")}</span>
              <span className="text-ink-2"> for {formatDuration((nowMs - t.waiting.sinceMs) / 60000)}</span>
            </p>
            <p className="code-tag mt-1 text-[11px] text-ink-3">
              {t.waiting.ref ? `Ref ${t.waiting.ref} · ` : ""}since {formatWhen(localTime(t.waiting.sinceMs), now)}
              {t.waiting.kind === "third_party" ? " · SLA paused" : " · SLA running"}
            </p>
          </div>
        </div>
      )}

      <div role="radiogroup" aria-label="Status" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {flow.map((s, i) => {
          const info = STATUS_INFO[s];
          const isNow = s === current;
          const editable = isNow && (s === "waiting_client" || s === "third_party");
          const selected = pick === s;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={isNow}
              disabled={!canMove || pending || (isNow && !editable)}
              onClick={() => choose(s)}
              className={cn(
                "rise group relative flex min-h-[64px] flex-col items-start gap-1 border p-2.5 text-left transition",
                isNow ? "border-forest-700 bg-forest-50" : selected ? "border-forest-700 bg-paper shadow-[inset_0_0_0_1px_var(--color-forest-700)]" : "border-sand-300 bg-paper",
                canMove && !isNow && "hover:border-forest-700",
                !canMove && !isNow && "opacity-60",
                "disabled:cursor-default",
              )}
              style={{ "--i": i } as CSSProperties}
            >
              <span className="flex w-full items-center gap-1.5">
                <info.Icon size={15} className={info.tone} />
                <span className="truncate text-[12.5px] font-semibold text-ink">{info.label}</span>
              </span>
              <span className="text-[11px] leading-tight text-ink-3">{isNow ? (inStatus !== undefined ? `Now · ${formatDuration(inStatus)}` : "Now") : info.hint}</span>
              {isNow && <span aria-hidden="true" className="absolute top-0 right-0 size-2 bg-forest-700" />}
              {editable && <span className="text-[10.5px] font-medium text-forest-700 underline-offset-2 group-hover:underline">Edit details</span>}
            </button>
          );
        })}
      </div>

      {pick && (
        <div key={pick} className="panel-in mt-2 grid gap-3 border border-forest-700 bg-paper p-4">
          {(pick === "waiting_client" || pick === "third_party") && (
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <Field label={pick === "third_party" ? "Waiting on who?" : "Waiting on"} hint={pick === "third_party" ? "Required" : undefined}>
                <input autoFocus value={on} onChange={(e) => setOn(e.target.value)} maxLength={120} list={pick === "third_party" ? "third-parties" : undefined} placeholder={pick === "third_party" ? "Telkom, a supplier, a vendor…" : (t.client ?? "The client")} className={field} />
              </Field>
              <Field label="Their reference">
                <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} placeholder="INC-4471" className={cn(field, "font-mono text-[13px]")} />
              </Field>
              <datalist id="third-parties">
                {THIRD_PARTIES.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </div>
          )}
          {pick === "done" ? (
            <>
              <Field label="How was it resolved?" hint="Required">
                <textarea autoFocus rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={2000} placeholder="Replaced the faulty PoE switch; all six cameras back online. Client signed off." className={area} />
              </Field>
              {closingSla !== undefined && (
                <p className={cn("flex items-center gap-2 text-[12.5px] font-medium", closingSla >= 0 ? "text-forest-700" : "text-breach")}>
                  {closingSla >= 0 ? <IconCheck size={15} /> : <IconAlert size={15} />}
                  Closing now: SLA {closingSla >= 0 ? `met with ${formatDuration(closingSla / 60000)} to spare` : `missed by ${formatDuration(-closingSla / 60000)}`}
                </p>
              )}
            </>
          ) : (
            <Field label="Note for the history" hint="Optional">
              <textarea autoFocus={pick !== "waiting_client" && pick !== "third_party"} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={pick === "third_party" ? "Logged a fault with Telkom; they're sending a tech." : "What changed?"} className={area} />
            </Field>
          )}
          {pick === "third_party" && <p className="text-[12px] text-ink-3">The SLA clock pauses until you move it on; the wait is kept in the history.</p>}
          {pick === "waiting_client" && <p className="text-[12px] text-ink-3">The SLA keeps running while you wait on the client.</p>}
          <ErrorLine text={error} />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending || (pick === "third_party" && !on.trim()) || (pick === "done" && !resolution.trim())}
              onClick={() => submit(pick)}
              className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50"
            >
              {pending ? "Saving…" : pick === "done" ? "Close ticket" : pick === current ? "Save details" : `Move to ${STATUS_INFO[pick].label}`}
            </button>
            <button type="button" onClick={() => setPick(null)} className="h-10 border border-sand-300 px-4 text-[13px] text-ink-2 transition hover:border-forest-700">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Updates ───────────────────────────────────────────────── */

/** Post a written update to the ticket's history. Everyone on the team hears about it. */
export function UpdateComposer({ t, id, onPosted }: { t: Ticket; id?: string; onPosted: () => void }) {
  const { viewer } = useLive();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (viewer.readOnly || !viewer.id) return null;
  const post = () => {
    if (!body.trim()) return;
    setError(null);
    start(async () => {
      const r = await postTicketUpdate({ ticket: t.id, body });
      if (!r.ok) return setError(r.error);
      setBody("");
      onPosted();
    });
  };
  return (
    <section id={id} className="scroll-mt-4">
      <h3 className="print-label mb-2 text-ink-3">Post an update</h3>
      <div className="border border-sand-300 bg-paper focus-within:border-forest-700">
        <div className="flex gap-3 p-3">
          <Avatar id={viewer.id} size={28} />
          <textarea
            id={id ? `${id}-input` : undefined}
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                post();
              }
            }}
            maxLength={2000}
            placeholder="Spoke to the client; they'll be on site from 14:00…"
            className="min-h-[52px] flex-1 resize-y bg-transparent text-[13.5px] leading-relaxed text-ink outline-none placeholder:text-ink-3"
          />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-sand-300/70 px-3 py-2">
          <span className="font-mono text-[10.5px] text-ink-3">Ctrl + Enter posts · the team is told</span>
          <button type="button" disabled={pending || !body.trim()} onClick={post} className="flex h-8 items-center gap-1.5 bg-forest-700 px-3 text-[12.5px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50">
            <IconSend size={14} />
            {pending ? "Posting…" : "Post"}
          </button>
        </div>
      </div>
      <ErrorLine text={error} />
    </section>
  );
}

/* ── Admins: the team and the priority ─────────────────────── */

const FITS: Record<Desk, RegExp> = { support: /support|service desk|help ?desk|operations/i, field: /technician|field/i, dev: /develop|programmer|software/i };

/** Who's on it: search people, tick them, make one the lead. Workload counts open tickets. */
export function TeamEditor({ t, id, onDone }: { t: Ticket; id?: string; onDone: () => void }) {
  const router = useRouter();
  const { people, tickets, viewer } = useLive();
  const start0 = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const [team, setTeam] = useState<string[]>(start0);
  const [lead, setLead] = useState<string>(start0[0] ?? "");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of tickets) if (!isClosed(x.status)) for (const p of x.team?.length ? x.team : x.assignee ? [x.assignee] : []) m.set(p, (m.get(p) ?? 0) + 1);
    return m;
  }, [tickets]);
  // Real people only (the demo directory has made-up ids).
  const everyone = Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id));
  const fit = everyone.filter((p) => FITS[t.desk].test(p.role));
  const suggested = fit.toSorted((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0]?.id;
  const shown = everyone
    .filter((p) => !q.trim() || `${p.name} ${p.role}`.toLowerCase().includes(q.trim().toLowerCase()))
    .toSorted((a, b) => Number(team.includes(b.id)) - Number(team.includes(a.id)) || Number(FITS[t.desk].test(b.role)) - Number(FITS[t.desk].test(a.role)) || a.name.localeCompare(b.name));

  if (!viewer.isAdmin) return null;
  const toggle = (pid: string) => {
    const next = team.includes(pid) ? team.filter((x) => x !== pid) : [...team, pid].slice(0, 12);
    setTeam(next);
    if (!next.includes(lead)) setLead(next[0] ?? "");
  };
  const save = () => {
    setError(null);
    start(async () => {
      const r = await setTicketTeam({ ticket: t.id, team, lead });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onDone();
    });
  };

  return (
    <section id={id} className="panel-in scroll-mt-4 border border-forest-700 bg-paper">
      <div className="flex items-center gap-2 border-b border-sand-300/70 px-3">
        <IconSearch size={15} className="text-ink-3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" className="h-11 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-3" />
        <span className="font-mono text-[10.5px] text-ink-3">{team.length} on it</span>
      </div>
      <ul className="max-h-[300px] divide-y divide-sand-300/60 overflow-y-auto">
        {shown.map((p) => {
          const on = team.includes(p.id);
          const n = load.get(p.id) ?? 0;
          return (
            <li key={p.id} className={cn("flex items-center gap-3 px-3 py-2", on && "bg-forest-50")}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className={cn("grid size-[18px] shrink-0 place-items-center border", on ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-400 bg-paper")}>{on && <IconCheck size={12} strokeWidth={2.4} />}</span>
                <Avatar id={p.id} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-ink">{p.name}</span>
                    {p.id === suggested && <span className="code-tag border border-forest-700 px-1 text-[9.5px] text-forest-700">SUGGESTED</span>}
                  </span>
                  <span className="block truncate text-[11.5px] text-ink-3">{p.role || "No title"}</span>
                </span>
              </button>
              <span className="flex shrink-0 items-center gap-[3px]" title={`${n} open ticket${n === 1 ? "" : "s"}`}>
                {Array.from({ length: 5 }, (_, i) => (
                  <span key={i} className={cn("size-[7px]", i < n ? (n >= 5 ? "bg-breach" : n >= 3 ? "bg-risk" : "bg-forest-600") : "bg-sand-200")} />
                ))}
              </span>
              {on && (
                <button type="button" onClick={() => setLead(p.id)} aria-pressed={lead === p.id} className={cn("h-7 shrink-0 border px-2 font-mono text-[10px] tracking-wide uppercase transition", lead === p.id ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-300 text-ink-2 hover:border-forest-700")}>
                  {lead === p.id ? "Lead" : "Make lead"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2 border-t border-sand-300/70 p-3">
        <ErrorLine text={error} />
        <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={save} className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50">
            {pending ? "Saving…" : team.length ? `Save team of ${team.length}` : "Leave unassigned"}
          </button>
          <button type="button" onClick={onDone} className="h-10 border border-sand-300 px-4 text-[13px] text-ink-2 transition hover:border-forest-700">
            Cancel
          </button>
        </div>
      </div>
    </section>
  );
}

/** Admins re-prioritise: the thermometer, then confirm. The due time is recalculated (pauses kept). */
export function PriorityEditor({ t }: { t: Ticket }) {
  const router = useRouter();
  const { viewer } = useLive();
  const [level, setLevel] = useState<Level | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!viewer.isAdmin || !t.level || isClosed(t.status)) return null;
  const shown = level ?? t.level;
  return (
    <section>
      <h3 className="print-label mb-2 text-ink-3">Priority · admins</h3>
      <div className="border border-sand-300 bg-paper p-4">
        <PriorityPicker value={shown} onChange={setLevel} />
        {level && level !== t.level && (
          <div className="panel-in mt-3 grid gap-2">
            <p className="text-[12px] text-ink-3">The SLA is recalculated from when it was logged; time spent paused still doesn&rsquo;t count.</p>
            <ErrorLine text={error} />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await setTicketPriority({ ticket: t.id, priority: level });
                    if (!r.ok) return setError(r.error);
                    setLevel(null);
                    router.refresh();
                  })
                }
                className="h-10 flex-1 text-[13px] font-semibold text-paper transition disabled:opacity-50"
                style={{ background: PRIORITY_LOOK[level].tone }}
              >
                {pending ? "Saving…" : `Make it ${PRIORITY_LOOK[level].label}`}
              </button>
              <button type="button" onClick={() => setLevel(null)} className="h-10 border border-sand-300 px-4 text-[13px] text-ink-2 transition hover:border-forest-700">
                Keep {PRIORITY_LOOK[t.level].label}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
