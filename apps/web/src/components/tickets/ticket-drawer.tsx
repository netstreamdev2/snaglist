"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PriorityEditor, SlaClock, TeamEditor, UpdateComposer, WorkPanel } from "./ticket-handling";
import { TicketFiles } from "./ticket-files";
import { TicketSignoff } from "./ticket-signoff";
import { CustomerLink } from "./customer-link";
import { PrivateTag, TicketPrivacy } from "./private-picker";
import { TicketWriteup } from "./ticket-writeup";
import { PRIORITY_LOOK } from "./priority-picker";
import { cn } from "@/lib/cn";
import { addMinutes, formatDuration, formatWhen, minutesBetween } from "@/lib/datetime";
import { isClosed, statusMeta, type Person, type Ticket } from "@/lib/mock-data";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";
import { kitFor } from "@/lib/kits";
import { monogramOf } from "@/lib/client-types";
import { useLive } from "@/components/live/live-data";
import { prefersReducedMotion } from "@/lib/motion";
import { deskHue } from "@/components/dashboard/glass";
import { IconArrowUpRight, IconChevronDown, IconClose, IconMail, IconPhone, IconPin, StatusThirdParty } from "@/components/icons";
import { Avatar, StatusChip } from "@/components/ui/primitives";
import { DESK_LOOK } from "./intake/desks";

type Step = { when: string; title: string; detail?: string; tone?: "done" | "live" | "warn"; quote?: string; actor?: string; update?: boolean; key?: string };

/** A readable history, built from what the ticket knows. Real tickets will store their own events. */
function stepsFor(t: Ticket, people: Record<string, Person>, now: string): Step[] {
  const logger = people[t.loggedBy]?.name ?? "Operations";
  const assignee = people[t.assignee];
  const steps: Step[] = [
    { when: t.openedAt, title: `${logger} logged the call`, detail: t.contact ? `From ${t.contact}` : undefined, tone: "done" },
    { when: addMinutes(t.openedAt, 4), title: `Assigned to ${assignee?.name ?? "a technician"}`, detail: assignee?.role, tone: "done" },
  ];
  if (t.thirdParty) steps.push({ when: t.thirdParty.since, title: `Handed to ${t.thirdParty.name}`, detail: `Their reference ${t.thirdParty.ref}. SLA paused.`, tone: "warn" });
  if (t.pr) steps.push({ when: addMinutes(t.openedAt, 180), title: `Pull request ${t.pr} opened`, detail: "Linked from GitHub", tone: "done" });
  if (t.km !== undefined && !isClosed(t.status)) steps.push({ when: addMinutes(t.openedAt, 25), title: `${assignee?.name.split(" ")[0] ?? "Technician"} headed to site`, detail: `${t.km.toFixed(1)} km by road`, tone: t.status === "en_route" ? "live" : "done" });
  if (t.closedAt) {
    const outcome = t.slaResult ? (t.slaResult.met ? `SLA met with ${formatDuration(t.slaResult.marginMin)} to spare` : `SLA missed by ${formatDuration(t.slaResult.marginMin)}`) : undefined;
    steps.push({ when: t.closedAt, title: t.status === "released" ? "Fix released" : `Signed off by ${t.contact?.split(",")[0] ?? "the customer"}`, detail: outcome, tone: t.slaResult && !t.slaResult.met ? "warn" : "done" });
  } else {
    steps.push({ when: now, title: statusMeta[t.status].label, detail: "Current status", tone: "live" });
  }
  return steps.toSorted((a, b) => minutesBetween(b.when, a.when));
}

const LEVEL_LABEL: Record<string, string> = { immediate: "Immediate", urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };
const STATUS_LABEL: Record<string, string> = { new: "New", in_progress: "In progress", en_route: "On the way", on_site: "On site", waiting_client: "Waiting on client", third_party: "Waiting on third party", done: "Closed" };

type EventRow = { id: number; kind: string; actor: string | null; detail: Record<string, unknown>; at: string };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/** A real ticket's own history, as readable steps (newest first): moves with their notes, waits with their times, resolutions, reopens and updates. */
function stepsFromEvents(rows: EventRow[], people: Record<string, Person>): Step[] {
  const name = (id: unknown) => (typeof id === "string" ? (people[id]?.name.split(" ")[0] ?? "Someone") : "Snaglist");
  return rows.map((e) => {
    const d = e.detail;
    const who = name(e.actor);
    const when = localTime(e.at);
    const key = String(e.id);
    const actor = e.actor ?? undefined;
    if (e.kind === "update") return { key, when, title: `${who} posted an update`, quote: str(d.body), actor, update: true, tone: "done" as const };
    if (e.kind === "created") return { key, when, title: `${who} logged it`, detail: d.priority ? `${LEVEL_LABEL[String(d.priority)] ?? d.priority} priority` : undefined, tone: "done" as const };
    if (e.kind === "assigned") {
      const added = (d.added as string[] | undefined) ?? [];
      const removed = (d.removed as string[] | undefined) ?? [];
      const title = added.length ? `${who} put ${added.map(name).join(", ")} on it` : removed.length ? `${who} took ${removed.map(name).join(", ")} off` : `${who} changed the team`;
      return { key, when, title, detail: d.lead ? `${name(d.lead)} leads` : undefined, tone: "done" as const };
    }
    if (e.kind === "status") {
      const to = String(d.to);
      const facts: string[] = [];
      if (typeof d.waited_min === "number") facts.push(`Waited ${formatDuration(d.waited_min)}${str(d.waited_on) ? ` on ${d.waited_on}` : ""}`);
      if (d.reopened) facts.push(`Reopened after ${formatDuration(Number(d.closed_min ?? 0))} closed`);
      if (to === "third_party") facts.push(`On ${str(d.waiting_on) ?? "a third party"}${str(d.waiting_ref) ? ` · ref ${d.waiting_ref}` : ""} · SLA paused`);
      if (to === "waiting_client") facts.push(`On ${str(d.waiting_on) ?? "the client"}${str(d.waiting_ref) ? ` · ref ${d.waiting_ref}` : ""}`);
      if (to === "done") facts.push(d.sla_met === false ? `SLA missed${typeof d.margin_min === "number" ? ` by ${formatDuration(-d.margin_min)}` : ""}` : `SLA met${typeof d.margin_min === "number" ? ` with ${formatDuration(d.margin_min)} spare` : ""}`);
      const title = d.reopened ? `${who} reopened it: ${STATUS_LABEL[to] ?? to}` : to === "done" ? `${who} closed it` : `${who}: ${STATUS_LABEL[to] ?? to}`;
      const tone = to === "done" ? (d.sla_met === false ? ("warn" as const) : ("done" as const)) : to === "third_party" || d.reopened ? ("warn" as const) : ("live" as const);
      return { key, when, title, detail: facts.join(" · ") || undefined, quote: to === "done" ? str(d.resolution) : str(d.note), tone };
    }
    if (e.kind === "waiting") return { key, when, title: `${who} updated the wait`, detail: `On ${str(d.waiting_on) ?? "—"}${str(d.waiting_ref) ? ` · ref ${d.waiting_ref}` : ""}`, quote: str(d.note), tone: "done" as const };
    if (e.kind === "resolution") return { key, when, title: `${who} edited the resolution`, quote: str(d.resolution), tone: "done" as const };
    if (e.kind === "priority") return { key, when, title: `${who} made it ${LEVEL_LABEL[String(d.to)] ?? d.to}`, detail: `Was ${LEVEL_LABEL[String(d.from)] ?? d.from}`, tone: "warn" as const };
    if (e.kind === "customer_link") return { key, when, title: d.action === "revoked" ? `${who} stopped the customer link` : d.action === "renewed" ? `${who} sent the customer a new link` : `${who} shared the ticket with the customer`, detail: str(d.hint) ? `Link ending …${d.hint}` : undefined, tone: "done" as const };
    if (e.kind === "customer_message") return d.from_customer ? { key, when, title: `${str(d.name) ?? "The customer"} wrote (customer)`, quote: str(d.body), tone: "warn" as const } : { key, when, title: `${who} wrote to the customer`, quote: str(d.body), tone: "done" as const };
    if (e.kind === "signoff") {
      const rated = typeof d.rating === "number" ? `Rated ${d.rating}/5` : undefined;
      return d.signed
        ? { key, when, title: `${who} collected the client’s signature`, detail: [str(d.name) && `Signed by ${d.name}`, rated].filter(Boolean).join(" · ") || undefined, quote: str(d.comment), tone: "done" as const }
        : { key, when, title: `${who} closed it without a client signature`, detail: str(d.no_signature), tone: "warn" as const };
    }
    if (e.kind === "privacy") {
      const added = (d.added as string[] | undefined) ?? [];
      const removed = (d.removed as string[] | undefined) ?? [];
      const facts = [added.length ? `Shared with ${added.map(name).join(", ")}` : "", removed.length ? `No longer ${removed.map(name).join(", ")}` : ""].filter(Boolean).join(" · ");
      const title = d.private ? (d.was_private ? `${who} changed who can see it` : `${who} made it private`) : `${who} opened it to everyone`;
      return { key, when, title, detail: facts || undefined, tone: "done" as const };
    }
    if (e.kind === "attachment") return { key, when, title: `${who} added ${d.what === "voice" ? "a voice note" : "a photo"}`, tone: "done" as const };
    if (e.kind === "sla_risk") return { key, when, title: "SLA at risk", detail: "Snaglist warned the team", tone: "warn" as const };
    if (e.kind === "sla_breached") return { key, when, title: "SLA breached", detail: "Snaglist told the team and the admins", tone: "warn" as const };
    return { key, when, title: `${who}: ${e.kind}`, tone: "done" as const };
  });
}

/** A card inside the ticket: translucent paper with its name on top. */
function Card({ title, action, children, className, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("glass-inset scroll-mt-3 rounded-[20px] p-4", className)}>
      {title && (
        <header className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{title}</h3>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

let channelSeq = 0;

/**
 * The full ticket (2026-12-05, glass). It grows out of the card that was
 * clicked into a wide panel over the blurred list, and shrinks back into it
 * when closed. One scroll (the header stays put): the story on the left
 * (the write-up, moving it on, posting an update, the history), the facts
 * beside it (the live SLA, the client and who called, the team, the
 * priority, the customer link, photos). A modal <dialog>: focus stays
 * inside and Esc closes it. Previous and next are buttons in the header
 * (‹ 3 of 24 ›); the arrow keys are left alone, for scrolling and typing.
 */
export function TicketDrawer({
  ticket,
  origin,
  position,
  onClose,
  onStep,
}: {
  ticket: Ticket | null;
  /** Where the card that opened it is, to grow out of (null: it slides in). */
  origin?: DOMRect | null;
  position?: { index: number; total: number };
  onClose: () => void;
  onStep: (direction: -1 | 1) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const from = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    from.current = origin ?? null;
  });

  // Opening: the dialog comes up, and the panel grows out of the card (or slides in).
  const isOpen = Boolean(ticket);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    const el = panel.current;
    if (!el || prefersReducedMotion()) return;
    const r = el.getBoundingClientRect();
    const o = from.current;
    const clamp = (n: number) => Math.max(0, n);
    const start = o ? `inset(${clamp(o.top - r.top)}px ${clamp(r.right - o.right)}px ${clamp(r.bottom - o.bottom)}px ${clamp(o.left - r.left)}px round 22px)` : "inset(0px 0px 0px 0px round 28px)";
    el.animate(
      o
        ? [{ clipPath: start }, { clipPath: "inset(0px 0px 0px 0px round 28px)" }]
        : [
            { clipPath: start, opacity: 0, transform: "translateX(48px)" },
            { clipPath: start, opacity: 1, transform: "none" },
          ],
      { duration: o ? 640 : 420, easing: "cubic-bezier(0.7, 0, 0.2, 1)" },
    );
  }, [isOpen]);

  function finish() {
    setClosing(false);
    dialog.current?.close();
    onClose();
  }

  // Closing: it shrinks back into its card (or slides away), the blur lifts.
  function requestClose() {
    const el = panel.current;
    if (prefersReducedMotion() || !el || closing) return finish();
    setClosing(true);
    const r = el.getBoundingClientRect();
    const o = from.current;
    const clamp = (n: number) => Math.max(0, n);
    const anim = o
      ? el.animate([{ clipPath: "inset(0px 0px 0px 0px round 28px)" }, { clipPath: `inset(${clamp(o.top - r.top)}px ${clamp(r.right - o.right)}px ${clamp(r.bottom - o.bottom)}px ${clamp(o.left - r.left)}px round 22px)`, opacity: 0.6 }], { duration: 460, easing: "cubic-bezier(0.7, 0, 0.2, 1)", fill: "forwards" })
      : el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(48px)" }], { duration: 300, easing: "ease-in", fill: "forwards" });
    anim.onfinish = finish;
  }

  const t = ticket;
  const { people, now, live, viewer } = useLive();
  const isAdmin = viewer.isAdmin;
  const team = t ? (t.team?.length ? t.team : t.assignee ? [t.assignee] : []) : [];

  // Real tickets carry their own history; read it when the ticket opens (and again when it changes).
  const [events, setEvents] = useState<{ id: string; rows: EventRow[] } | null>(null);
  const [version, setVersion] = useState(0);
  const [editingTeam, setEditingTeam] = useState<string | null>(null);
  const ticketId = t?.id;
  const stamp = t ? `${t.status}|${t.level}|${team.join(",")}|${t.waiting?.on}|${t.waiting?.ref}|${t.resolution}` : "";
  useEffect(() => {
    if (!live || !ticketId || ticketId.startsWith("t-")) return;
    let alive = true;
    createClient()
      .from("ticket_events")
      .select("id, kind, actor, detail, at")
      .eq("ticket_id", ticketId)
      .order("at", { ascending: false })
      .limit(80)
      .then(({ data }) => alive && setEvents({ id: ticketId, rows: (data ?? []) as EventRow[] }));
    return () => {
      alive = false;
    };
  }, [live, ticketId, stamp, version]);
  // Updates from anyone (the phone, another browser) land here as they're posted.
  useEffect(() => {
    if (!live || !ticketId || ticketId.startsWith("t-")) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`ticket-history:${ticketId}:${++channelSeq}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `ticket_id=eq.${ticketId}` }, () => setVersion((v) => v + 1))
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [live, ticketId]);

  // How long it has been in its current status: the latest move, else when it was logged.
  const lastMove = events && events.id === t?.id ? events.rows.find((e) => e.kind === "status") : undefined;
  const sinceMs = lastMove ? new Date(lastMove.at).getTime() : t?.createdAtMs;
  const steps = t ? (events && events.id === t.id ? stepsFromEvents(events.rows, people) : stepsFor(t, people, now)) : [];
  const real = Boolean(live && t && t.dueAtMs !== undefined);
  const hue = t ? deskHue[t.desk] : "#1a4f43";
  const look = t ? DESK_LOOK[t.desk] : null;
  const level = t?.level ? PRIORITY_LOOK[t.level] : undefined;
  const logger = t ? people[t.loggedBy] : undefined;

  return (
    <dialog
      ref={dialog}
      aria-label={t ? `${t.code}: ${t.title}` : "Ticket"}
      data-closing={closing || undefined}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      className="ticket-dialog m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0"
    >
      {t && look && (
        <div className="flex h-full w-full justify-center p-2 sm:p-4 xl:p-5" onClick={(e) => e.target === e.currentTarget && requestClose()}>
          <div ref={panel} className="glass relative flex h-full w-full max-w-[1520px] flex-col overflow-hidden rounded-[28px] shadow-[0_40px_120px_-30px_rgb(7_24_20/0.7)]" style={{ "--hue": hue } as CSSProperties}>
            {/* The desk's colour washing down from the top */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${hue} 18%, transparent), transparent)` }} />

            {/* Header: what it is, how hot, where it stands; stepping and closing */}
            <header className="relative shrink-0 px-5 pt-4 sm:px-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="grid size-11 shrink-0 place-items-center rounded-[14px] text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]" style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${hue} 72%, white), ${hue})`, boxShadow: `0 12px 26px -12px ${hue}` }}>
                  <look.icon size={21} />
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 text-[12.5px]">
                    <span className="font-mono text-[13px] font-semibold text-ink">{t.code}</span>
                    <span className="font-semibold" style={{ color: hue }}>
                      {look.label} desk
                    </span>
                  </p>
                  <p className="text-[12.5px] text-ink-3">
                    Logged by {logger?.name ?? "Operations"} · {formatWhen(t.openedAt, now)}
                    {t.category ? ` · ${t.category}` : ""}
                  </p>
                </div>
                <span className="flex flex-wrap items-center gap-1.5">
                  {level && (
                    <span key={t.level} className="slam inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-paper" style={{ background: level.tone, boxShadow: `0 8px 20px -8px ${level.tone}` }}>
                      <span className="size-1.5 rounded-full bg-paper/80" aria-hidden="true" />
                      {level.label}
                    </span>
                  )}
                  <StatusChip status={t.status} />
                  {t.private && <PrivateTag className="h-7" />}
                </span>
                <div className="ml-auto flex items-center gap-2">
                  {position && position.total > 1 && (
                    <span className="flex items-center gap-1 rounded-full bg-paper/70 p-1 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]">
                      <button type="button" onClick={() => onStep(-1)} aria-label="Previous ticket in the list" title="Previous ticket in the list" className="grid size-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper hover:text-ink">
                        <IconChevronDown size={17} className="rotate-90" />
                      </button>
                      <span className="min-w-[64px] text-center font-mono text-[11.5px] text-ink-2">
                        {position.index + 1} of {position.total}
                      </span>
                      <button type="button" onClick={() => onStep(1)} aria-label="Next ticket in the list" title="Next ticket in the list" className="grid size-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper hover:text-ink">
                        <IconChevronDown size={17} className="-rotate-90" />
                      </button>
                    </span>
                  )}
                  <RoundButton label="Close" onClick={requestClose} dark>
                    <IconClose size={18} />
                  </RoundButton>
                </div>
              </div>
              <h2 key={`t-${t.id}`} className="font-display mt-3 max-w-5xl text-[clamp(22px,2.4vw+8px,34px)] leading-[1.12] font-[440] text-ink [animation:rise_.5s_var(--ease-soft)_both]">
                {t.title}
              </h2>
            </header>

            {/* Body: one scroll; the story on the left, the facts beside it (one column on narrow screens) */}
            <div key={t.id} className="stage-scroll relative min-h-0 flex-1 [animation:rise_.45s_var(--ease-soft)_both]">
              <div className="grid content-start gap-4 px-5 pt-4 pb-6 sm:px-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
                {/* The story */}
                <div className="grid min-w-0 content-start gap-4">
                  <TicketWriteup text={t.description} />
                  {real && <WorkPanel key={`${t.id}-${t.status}`} t={t} sinceMs={sinceMs} id="ticket-work" />}
                  {real && isClosed(t.status) && <TicketSignoff ticketId={t.id} version={version + (events?.rows.length ?? 0)} people={people} />}
                  {real && <UpdateComposer t={t} id="ticket-update" onPosted={() => setVersion((v) => v + 1)} />}
                  <Card title="History">
                    <ol className="relative">
                      <span aria-hidden="true" className="grow-up absolute top-2 bottom-2 left-[6px] w-px bg-[rgb(16_36_31/0.14)]" style={{ transformOrigin: "top" }} />
                      {steps.map((s, i) => (
                        <li key={s.key ?? `${s.when}-${s.title}`} className="relative flex gap-3.5 pb-4 last:pb-0 [animation:rise_.45s_var(--ease-soft)_both]" style={{ animationDelay: `${Math.min(i, 12) * 45 + 120}ms` }}>
                          <span
                            className={cn("relative z-10 mt-1 size-[13px] shrink-0 rounded-full border-2", s.tone === "live" ? "live-node border-forest-700 bg-paper" : s.tone === "warn" ? "border-risk bg-risk" : "border-forest-700 bg-forest-700")}
                            style={s.tone === "live" ? { boxShadow: `0 0 0 4px color-mix(in oklab, ${hue} 18%, transparent)` } : undefined}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-baseline justify-between gap-3">
                              <span className="text-[13.5px] leading-snug font-semibold text-ink">{s.title}</span>
                              <span className="shrink-0 font-mono text-[10.5px] text-ink-3">{formatWhen(s.when, now)}</span>
                            </p>
                            {s.detail && <p className="text-[12px] text-ink-3">{s.detail}</p>}
                            {s.quote && (
                              <div className={cn("mt-1.5 flex gap-2.5 rounded-2xl px-3 py-2", s.update ? "bg-paper/90 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]" : "bg-[rgb(16_36_31/0.04)]")}>
                                {s.update && s.actor && <Avatar id={s.actor} size={22} />}
                                <p className="min-w-0 flex-1 text-[13px] leading-relaxed whitespace-pre-line text-ink-2">{s.quote}</p>
                              </div>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </Card>
                </div>

                {/* The facts */}
                <div className="grid min-w-0 content-start gap-4">
                  <SlaClock t={t} />
                  {!t.waiting && t.thirdParty && (
                    <Card>
                      <div className="flex gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-desk-dev text-paper">
                          <StatusThirdParty size={18} />
                        </span>
                        <div className="min-w-0 text-[13.5px]">
                          <p>
                            <span className="font-semibold text-ink">Waiting on {t.thirdParty.name}</span>
                            <span className="text-ink-2"> for {formatDuration(minutesBetween(t.thirdParty.since, now))}</span>
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-ink-3">
                            Ref {t.thirdParty.ref} · since {formatWhen(t.thirdParty.since, now)}
                          </p>
                        </div>
                      </div>
                    </Card>
                  )}
                  <ClientCard t={t} />
                  <Card
                    title={team.length > 1 ? `On it · ${team.length}` : "On it"}
                    id="ticket-team"
                    action={
                      isAdmin && real && editingTeam !== t.id ? (
                        <button type="button" onClick={() => setEditingTeam(t.id)} className="rounded-lg px-2 py-1 text-[12px] font-semibold text-forest-700 hover:bg-forest-50">
                          Reassign
                        </button>
                      ) : undefined
                    }
                  >
                    {editingTeam === t.id ? (
                      <TeamEditor t={t} onDone={() => setEditingTeam(null)} />
                    ) : team.length ? (
                      <ul className="grid gap-2">
                        {team.map((id, i) => (
                          <li key={id} className="flex items-center gap-2.5">
                            <Avatar id={id} size={32} />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13.5px] leading-tight font-semibold text-ink">{people[id]?.name ?? "Someone"}</span>
                              <span className="block text-[12px] text-ink-3">{people[id]?.role || "No title"}</span>
                            </span>
                            {i === 0 && team.length > 1 && <span className="rounded-md bg-forest-900 px-1.5 py-0.5 text-[10.5px] font-semibold text-paper">Lead</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[13.5px] text-ink-3">Nobody yet{isAdmin ? ": Reassign puts someone on it." : ". An admin assigns it."}</p>
                    )}
                  </Card>
                  {real && <TicketPrivacy key={`${t.id}-${t.private ? "p" : "o"}-${(t.viewers ?? []).join(".")}`} t={t} team={team} me={viewer.id} canEdit={!viewer.readOnly && (t.loggedBy === viewer.id || isAdmin)} />}
                  {real && <PriorityEditor key={`${t.id}-${t.level}`} t={t} />}
                  {real && <CustomerLink t={t} version={version + (events?.rows.length ?? 0)} />}
                  {real && <TicketFiles ticketId={t.id} version={version} canAdd={!viewer.readOnly} />}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

function RoundButton({ label, onClick, children, dark }: { label: string; onClick: () => void; children: ReactNode; dark?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn("grid size-10 place-items-center rounded-full transition-[background-color,transform] duration-300 hover:scale-105 active:scale-95", dark ? "bg-forest-900 text-paper hover:rotate-90 hover:bg-forest-800" : "bg-paper/70 text-ink-2 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)] hover:bg-paper hover:text-ink")}
    >
      {children}
    </button>
  );
}

/** The client, where, who called and how to reach them, the equipment, and how to get in. */
function ClientCard({ t }: { t: Ticket }) {
  if (!t.client && !t.contactInfo && !t.site) {
    return (
      <Card title="Who it's for">
        <p className="text-[13.5px] text-ink-3">No client on this one{t.contact ? `: ${t.contact}` : "."}</p>
      </Card>
    );
  }
  const kit = kitFor(t.clientId ?? t.client ?? "client");
  const health = t.assetInfo ? (t.assetInfo.health === "fault" ? { tone: "#b3261e", word: "Fault" } : t.assetInfo.health === "watch" ? { tone: "#b45309", word: "Keep an eye on" } : { tone: "#1f7a4d", word: "Healthy" }) : null;
  return (
    <Card title="Who it's for">
      {t.client && (
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[30%] font-display text-[16px] font-semibold" style={{ background: kit.bg, color: kit.fg, boxShadow: `0 10px 22px -12px ${kit.bg}` }} aria-hidden="true">
            {monogramOf(t.client)}
          </span>
          <div className="min-w-0 flex-1">
            {t.clientId ? (
              <Link href={`/clients?client=${t.clientId}`} className="group inline-flex items-center gap-1 text-[15px] leading-tight font-semibold text-ink hover:text-forest-800">
                {t.client}
                <IconArrowUpRight size={13} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            ) : (
              <p className="text-[15px] leading-tight font-semibold text-ink">{t.client}</p>
            )}
            {t.site && (
              <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-ink-3">
                <IconPin size={12} />
                {t.site}
                {t.siteInfo?.address ? ` · ${t.siteInfo.address}` : ""}
              </p>
            )}
          </div>
        </div>
      )}
      {t.contactInfo ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-[rgb(16_36_31/0.04)] px-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink">{t.contactInfo.name}</span>
            {t.contactInfo.role && <span className="block text-[12px] text-ink-3">{t.contactInfo.role}</span>}
          </span>
          {t.contactInfo.phone && (
            <a href={`tel:${t.contactInfo.phone.replace(/\s+/g, "")}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-forest-700 px-2.5 text-[12px] font-semibold text-paper hover:bg-forest-800">
              <IconPhone size={13} /> {t.contactInfo.phone}
            </a>
          )}
          {t.contactInfo.email && (
            <a href={`mailto:${t.contactInfo.email}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-paper/90 px-2.5 text-[12px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] hover:text-ink">
              <IconMail size={13} /> Email
            </a>
          )}
        </div>
      ) : (
        t.contact && <p className="mt-2.5 text-[13px] text-ink-2">Called by {t.contact}</p>
      )}
      {t.assetInfo && health && (
        <div className="mt-2.5 flex items-start gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: `color-mix(in oklab, ${health.tone} 8%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${health.tone} 22%, transparent)` }}>
          <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: health.tone, boxShadow: `0 0 10px ${health.tone}` }} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold text-ink">
              {t.assetInfo.name} <span className="font-medium" style={{ color: health.tone }}>· {health.word}</span>
            </span>
            <span className="block text-[12px] text-ink-3">{[t.assetInfo.makeModel, t.assetInfo.serial ? `S/N ${t.assetInfo.serial}` : null].filter(Boolean).join(" · ") || "Equipment on record"}</span>
          </span>
        </div>
      )}
      {t.siteInfo?.access && <p className="mt-2.5 rounded-2xl bg-[rgb(16_36_31/0.04)] px-3 py-2 text-[12.5px] text-ink-2">Getting in: {t.siteInfo.access}</p>}
    </Card>
  );
}
