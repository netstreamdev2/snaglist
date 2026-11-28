"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { addMinutes, formatDuration, formatWhen, minutesBetween } from "@/lib/datetime";
import { isClosed, statusMeta, type Person, type Ticket } from "@/lib/mock-data";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/components/live/live-data";
import { prefersReducedMotion } from "@/lib/motion";
import {
  IconAlert,
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconMerge,
  IconPhone,
  IconPin,
  IconRoute,
  IconTeam,
  IconTicket,
  IconTimer,
  StatusThirdParty,
} from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark, StatusChip } from "@/components/ui/primitives";
import { slaView } from "./sla";

type Step = { when: string; title: string; detail?: string; tone?: "done" | "live" | "warn" };

/** A readable history, built from what the ticket knows. Real tickets will store their own events. */
function stepsFor(t: Ticket, people: Record<string, Person>, now: string): Step[] {
  const logger = people[t.loggedBy]?.name ?? "Operations";
  const assignee = people[t.assignee];
  const steps: Step[] = [
    { when: t.openedAt, title: `${logger} logged the call`, detail: t.contact ? `From ${t.contact}` : undefined, tone: "done" },
    { when: addMinutes(t.openedAt, 4), title: `Assigned to ${assignee?.name ?? "a technician"}`, detail: assignee?.role, tone: "done" },
  ];

  if (t.thirdParty) {
    steps.push({ when: t.thirdParty.since, title: `Handed to ${t.thirdParty.name}`, detail: `Their reference ${t.thirdParty.ref}. SLA paused.`, tone: "warn" });
  }
  if (t.pr) steps.push({ when: addMinutes(t.openedAt, 180), title: `Pull request ${t.pr} opened`, detail: "Linked from GitHub", tone: "done" });
  if (t.km !== undefined && !isClosed(t.status)) {
    steps.push({ when: addMinutes(t.openedAt, 25), title: `${assignee?.name.split(" ")[0] ?? "Technician"} headed to site`, detail: `${t.km.toFixed(1)} km by road`, tone: t.status === "en_route" ? "live" : "done" });
  }

  if (t.closedAt) {
    const outcome = t.slaResult ? (t.slaResult.met ? `SLA met with ${formatDuration(t.slaResult.marginMin)} to spare` : `SLA missed by ${formatDuration(t.slaResult.marginMin)}`) : undefined;
    steps.push({
      when: t.closedAt,
      title: t.status === "released" ? "Fix released" : `Signed off by ${t.contact?.split(",")[0] ?? "the customer"}`,
      detail: outcome,
      tone: t.slaResult && !t.slaResult.met ? "warn" : "done",
    });
  } else {
    steps.push({ when: now, title: statusMeta[t.status].label, detail: "Current status", tone: "live" });
  }
  return steps.toSorted((a, b) => minutesBetween(b.when, a.when));
}

const LEVEL_LABEL: Record<string, string> = { immediate: "Immediate", urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };
const STATUS_LABEL: Record<string, string> = { new: "New", in_progress: "In progress", en_route: "On the way", on_site: "On site", waiting_client: "Waiting on client", third_party: "Waiting on third party", done: "Closed" };

type EventRow = { id: number; kind: string; actor: string | null; detail: Record<string, unknown>; at: string };

/** A real ticket's own history, as readable steps (newest first). */
function stepsFromEvents(rows: EventRow[], people: Record<string, Person>): Step[] {
  const name = (id: unknown) => (typeof id === "string" ? (people[id]?.name.split(" ")[0] ?? "Someone") : "Snaglist");
  return rows.map((e) => {
    const d = e.detail;
    const who = name(e.actor);
    const when = localTime(e.at);
    if (e.kind === "created") return { when, title: `${who} logged it`, detail: d.priority ? `${LEVEL_LABEL[String(d.priority)] ?? d.priority} priority` : undefined, tone: "done" as const };
    if (e.kind === "assigned") {
      const added = (d.added as string[] | undefined) ?? [];
      const removed = (d.removed as string[] | undefined) ?? [];
      const title = added.length ? `${who} put ${added.map(name).join(", ")} on it` : removed.length ? `${who} took ${removed.map(name).join(", ")} off` : `${who} changed the team`;
      return { when, title, detail: d.lead ? `${name(d.lead)} leads` : undefined, tone: "done" as const };
    }
    if (e.kind === "status") {
      const to = String(d.to);
      return { when, title: `${who}: ${STATUS_LABEL[to] ?? to}`, detail: to === "done" ? (d.sla_met === false ? "SLA missed" : "SLA met") : to === "third_party" ? "SLA paused" : undefined, tone: to === "done" ? (d.sla_met === false ? ("warn" as const) : ("done" as const)) : to === "third_party" ? ("warn" as const) : ("live" as const) };
    }
    if (e.kind === "priority") return { when, title: `${who} made it ${LEVEL_LABEL[String(d.to)] ?? d.to}`, tone: "warn" as const };
    if (e.kind === "attachment") return { when, title: `${who} added ${d.what === "voice" ? "a voice note" : "a photo"}`, tone: "done" as const };
    return { when, title: `${who}: ${e.kind}`, tone: "done" as const };
  });
}

function Detail({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="print-label text-ink-3">{label}</dt>
        <dd className="mt-1 text-[13.5px] text-ink">{children}</dd>
      </div>
    </div>
  );
}

function SlaPanel({ t }: { t: Ticket }) {
  const sla = slaView(t);
  if (sla.kind === "none") return null;

  if (sla.kind === "met" || sla.kind === "missed") {
    const met = sla.kind === "met";
    return (
      <div className={cn("flex items-center gap-3 border p-3.5", met ? "border-forest-200 bg-forest-50" : "border-[#efc2bb] bg-[#fbe9e6]")}>
        <span className={cn("pop-in grid size-9 shrink-0 place-items-center text-paper", met ? "bg-forest-700" : "bg-breach")}>
          {met ? <IconCheck size={18} strokeWidth={2.2} /> : <IconAlert size={18} />}
        </span>
        <p className="text-[13.5px]">
          <span className={cn("font-semibold", met ? "text-forest-800" : "text-breach")}>SLA {met ? "met" : "missed"}</span>
          <span className="text-ink-2"> {met ? `with ${sla.detail}` : sla.detail}</span>
        </p>
      </div>
    );
  }

  const left = t.slaMinutesLeft ?? 0;
  const total = t.slaTotal ?? 1;
  const used = Math.min(1, Math.max(0, 1 - left / total));
  const tone = sla.kind === "breach" ? "bg-breach" : sla.kind === "risk" ? "bg-risk" : sla.kind === "paused" ? "bg-desk-dev" : "bg-forest-600";
  const text = sla.kind === "breach" ? "text-breach" : sla.kind === "risk" ? "text-risk" : sla.kind === "paused" ? "text-desk-dev" : "text-forest-700";

  return (
    <div className="border border-sand-300 bg-paper p-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex items-center gap-2 text-[13.5px]">
          <IconTimer size={16} className={text} />
          <span className={cn("font-semibold", text)}>{sla.label}</span>
          <span className="text-ink-2">· {sla.detail}</span>
        </p>
        <span className="code-tag text-[10px] text-ink-3">{Math.round(used * 100)}% used</span>
      </div>
      <div className="mt-3 h-1.5 bg-sand-200">
        <div className={cn("grow-right h-full", tone)} style={{ width: `${used * 100}%` }} />
      </div>
      {sla.kind === "paused" && <p className="mt-2 text-xs text-ink-3">The clock is paused while a third party works on it.</p>}
    </div>
  );
}

/**
 * The full ticket, sliding in from the right. A modal <dialog>, so focus
 * stays inside and Esc closes it. ↑ / ↓ step through the current list.
 */
export function TicketDrawer({
  ticket,
  position,
  onClose,
  onStep,
}: {
  ticket: Ticket | null;
  position?: { index: number; total: number };
  onClose: () => void;
  onStep: (direction: -1 | 1) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (ticket && d && !d.open) d.showModal();
  }, [ticket]);

  function finish() {
    setClosing(false);
    dialog.current?.close();
    onClose();
  }

  function requestClose() {
    if (prefersReducedMotion()) finish();
    else setClosing(true);
  }

  const t = ticket;
  const { people, now, live } = useLive();
  const logger = t ? people[t.loggedBy] : undefined;
  const team = t ? (t.team?.length ? t.team : t.assignee ? [t.assignee] : []) : [];

  // Real tickets carry their own history; read it when the drawer opens (and again when the ticket changes).
  const [events, setEvents] = useState<{ id: string; rows: EventRow[] } | null>(null);
  const ticketId = t?.id;
  const stamp = t ? `${t.status}|${t.level}|${team.join(",")}` : "";
  useEffect(() => {
    if (!live || !ticketId || ticketId.startsWith("t-")) return;
    let alive = true;
    createClient()
      .from("ticket_events")
      .select("id, kind, actor, detail, at")
      .eq("ticket_id", ticketId)
      .order("at", { ascending: false })
      .limit(40)
      .then(({ data }) => alive && setEvents({ id: ticketId, rows: (data ?? []) as EventRow[] }));
    return () => {
      alive = false;
    };
  }, [live, ticketId, stamp]);
  const steps = t ? (events && events.id === t.id ? stepsFromEvents(events.rows, people) : stepsFor(t, people, now)) : [];

  return (
    <dialog
      ref={dialog}
      aria-label={t ? `${t.code}: ${t.title}` : "Ticket"}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClick={(e) => e.target === dialog.current && requestClose()}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          onStep(e.key === "ArrowDown" ? 1 : -1);
        }
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[560px] bg-transparent p-0 backdrop:animate-[fade-in_0.3s_ease] backdrop:bg-forest-950/40 backdrop:backdrop-blur-[2px]"
    >
      {t && (
        <div
          className={cn("flex h-full flex-col bg-sand-100 shadow-[-24px_0_48px_-12px_rgb(10_33_28/0.35)]", closing ? "drawer-out" : "drawer-right")}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) finish();
          }}
        >
          {/* Top bar */}
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-sand-300 bg-paper px-4">
            <span className="code-tag text-[11px] text-ink-3">
              {position ? `${position.index + 1} of ${position.total}` : ""}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <button type="button" onClick={() => onStep(-1)} aria-label="Previous ticket" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
                <IconChevronDown size={18} className="rotate-180" />
              </button>
              <button type="button" onClick={() => onStep(1)} aria-label="Next ticket" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
                <IconChevronDown size={18} />
              </button>
              <span className="mx-1 h-5 w-px bg-sand-300" />
              <button type="button" onClick={requestClose} aria-label="Close" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
                <IconClose size={18} />
              </button>
            </div>
          </div>

          {/* Body: re-keyed per ticket so each one arrives with its own entrance */}
          <div key={t.id} className="panel-in flex-1 overflow-y-auto">
            <header className="border-b border-sand-300 bg-paper px-6 pt-5 pb-6">
              <div className="flex items-center gap-3">
                <DeskBadge desk={t.desk} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2 text-xs">
                    <span className="code-tag text-[12px] font-semibold text-ink">{t.code}</span>
                    <span className="text-sand-500">/</span>
                    <DeskTag desk={t.desk} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-3">{t.client}</p>
                </div>
                <PriorityMark priority={t.priority} level={t.level} />
              </div>
              <h2 className="mt-4 font-display text-[26px] leading-[1.15] font-[440] text-ink">{t.title}</h2>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <StatusChip status={t.status} />
                <span className="code-tag text-[11px] text-ink-3">Opened {formatWhen(t.openedAt, now)}</span>
              </div>
            </header>

            <div className="space-y-6 px-6 py-6">
              <SlaPanel t={t} />

              {t.thirdParty && (
                <div className="flex gap-3 border border-[#cdd2ec] bg-[#f1f2fa] p-3.5">
                  <span className="grid size-9 shrink-0 place-items-center bg-desk-dev text-paper">
                    <StatusThirdParty size={18} />
                  </span>
                  <div className="min-w-0 text-[13.5px]">
                    <p>
                      <span className="font-semibold text-ink">Waiting on {t.thirdParty.name}</span>
                      <span className="text-ink-2"> for {formatDuration(minutesBetween(t.thirdParty.since, now))}</span>
                    </p>
                    <p className="code-tag mt-1 text-[11px] text-ink-3">
                      Ref {t.thirdParty.ref} · since {formatWhen(t.thirdParty.since, now)}
                    </p>
                  </div>
                </div>
              )}

              <section>
                <h3 className="print-label mb-2 text-ink-3">What&rsquo;s wrong</h3>
                <p className="text-[14px] leading-relaxed text-ink-2">{t.description}</p>
              </section>

              <dl className="divide-y divide-sand-300/70 border-y border-sand-300/70">
                <Detail icon={<IconTeam size={17} />} label={team.length > 1 ? `On it · ${team.length}` : "Assigned to"}>
                  {team.length ? (
                    <span className="flex flex-col gap-1.5">
                      {team.map((id, i) => (
                        <span key={id} className="flex items-center gap-2.5">
                          <Avatar id={id} size={26} />
                          <span>
                            <span className="font-semibold">{people[id]?.name ?? "Someone"}</span>
                            <span className="text-ink-3"> · {i === 0 && team.length > 1 ? "lead" : (people[id]?.role ?? "")}</span>
                          </span>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-ink-3">Nobody yet</span>
                  )}
                </Detail>
                {t.category && (
                  <Detail icon={<IconTicket size={17} />} label="Category">
                    {t.category}
                  </Detail>
                )}
                <Detail icon={<IconPhone size={17} />} label="Customer contact">
                  {t.contact ?? "Not recorded"}
                </Detail>
                <Detail icon={<IconBuilding size={17} />} label="Client">
                  {t.client}
                </Detail>
                {(t.site || t.asset) && (
                  <Detail icon={<IconPin size={17} />} label="Site and asset">
                    {[t.site, t.asset].filter(Boolean).join(" · ")}
                  </Detail>
                )}
                {t.km !== undefined && (
                  <Detail icon={<IconRoute size={17} />} label="Road distance">
                    {t.km.toFixed(1)} km, calculated route
                  </Detail>
                )}
                {t.pr && (
                  <Detail icon={<IconMerge size={17} />} label="Pull request">
                    {t.pr}
                  </Detail>
                )}
                <Detail icon={<IconCheck size={17} />} label="Logged by">
                  {logger?.name ?? "Operations"} · {formatWhen(t.openedAt, now)}
                  {t.closedAt && <span className="block text-ink-3">Closed {formatWhen(t.closedAt, now)}</span>}
                </Detail>
              </dl>

              <section>
                <h3 className="print-label mb-3 text-ink-3">Timeline</h3>
                <ol className="relative">
                  <span aria-hidden="true" className="grow-up absolute top-2 bottom-2 left-[5px] w-px bg-sand-400" style={{ transformOrigin: "top" }} />
                  {steps.map((s, i) => (
                    <li key={`${s.when}-${s.title}`} className="rise relative flex gap-4 pb-4 last:pb-0" style={{ "--i": i + 2 } as CSSProperties}>
                      <span
                        className={cn(
                          "relative z-10 mt-1 size-[11px] shrink-0 border",
                          s.tone === "live" ? "live-node border-forest-700 bg-paper" : s.tone === "warn" ? "border-risk bg-risk" : "border-forest-700 bg-forest-700",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold text-ink">{s.title}</p>
                        {s.detail && <p className="text-xs text-ink-3">{s.detail}</p>}
                      </div>
                      <span className="code-tag shrink-0 pt-0.5 text-[10.5px] text-ink-3">{formatWhen(s.when, now)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>

          {/* Actions */}
          <div className="flex shrink-0 gap-2 border-t border-sand-300 bg-paper p-4">
            <button type="button" className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
              {isClosed(t.status) ? "Reopen ticket" : "Update status"}
            </button>
            <button type="button" className="h-10 flex-1 border border-sand-300 text-[13px] font-medium text-ink transition hover:border-forest-700">
              Reassign
            </button>
            <button type="button" className="h-10 flex-1 border border-sand-300 text-[13px] font-medium text-ink transition hover:border-forest-700">
              Add note
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
