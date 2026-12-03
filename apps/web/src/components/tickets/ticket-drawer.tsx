"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PriorityEditor, SlaClock, TeamEditor, UpdateComposer, useCanMove, WorkPanel } from "./ticket-handling";
import { TicketFiles } from "./ticket-files";
import { TicketSignoff } from "./ticket-signoff";
import { CustomerLink } from "./customer-link";
import { cn } from "@/lib/cn";
import { addMinutes, formatDuration, formatWhen, minutesBetween } from "@/lib/datetime";
import { isClosed, statusMeta, type Person, type Ticket } from "@/lib/mock-data";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/components/live/live-data";
import { prefersReducedMotion } from "@/lib/motion";
import {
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
  StatusThirdParty,
} from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark, StatusChip } from "@/components/ui/primitives";

type Step = { when: string; title: string; detail?: string; tone?: "done" | "live" | "warn"; quote?: string; actor?: string; update?: boolean; key?: string };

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
    if (e.kind === "attachment") return { key, when, title: `${who} added ${d.what === "voice" ? "a voice note" : "a photo"}`, tone: "done" as const };
    if (e.kind === "sla_risk") return { key, when, title: "SLA at risk", detail: "Snaglist warned the team", tone: "warn" as const };
    if (e.kind === "sla_breached") return { key, when, title: "SLA breached", detail: "Snaglist told the team and the admins", tone: "warn" as const };
    return { key, when, title: `${who}: ${e.kind}`, tone: "done" as const };
  });
}

function Detail({ icon, label, action, children }: { icon: ReactNode; label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="print-label flex items-center justify-between gap-2 text-ink-3">
          {label}
          {action}
        </dt>
        <dd className="mt-1 text-[13.5px] text-ink">{children}</dd>
      </div>
    </div>
  );
}

let channelSeq = 0;
const FALLBACK = { id: "", code: "", desk: "support", priority: 3, title: "", status: "new", assignee: "", openedAgo: "", openedAt: "", loggedBy: "", description: "" } as Ticket;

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
  const canMove = useCanMove(t ?? FALLBACK);
  const liveViewer = useLive().viewer;
  const isAdmin = liveViewer.isAdmin;
  // How long it has been in its current status: the latest move, else when it was logged.
  const lastMove = events && events.id === t?.id ? events.rows.find((e) => e.kind === "status") : undefined;
  const sinceMs = lastMove ? new Date(lastMove.at).getTime() : t?.createdAtMs;
  const focus = (target: string) => {
    const el = document.getElementById(target);
    el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    (document.getElementById(`${target}-input`) as HTMLTextAreaElement | null)?.focus({ preventScroll: true });
  };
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
              <SlaClock t={t} />
              {!t.waiting && t.thirdParty && (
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
              {live && t.dueAtMs !== undefined && <WorkPanel key={`${t.id}-${t.status}`} t={t} sinceMs={sinceMs} id="ticket-work" />}
              {live && t.dueAtMs !== undefined && <CustomerLink t={t} version={version + (events?.rows.length ?? 0)} />}
              {live && t.dueAtMs !== undefined && isClosed(t.status) && <TicketSignoff ticketId={t.id} version={version + (events?.rows.length ?? 0)} people={people} />}

              <section>
                <h3 className="print-label mb-2 text-ink-3">What&rsquo;s wrong</h3>
                <p className="text-[14px] leading-relaxed text-ink-2">{t.description}</p>
              </section>

              <dl className="divide-y divide-sand-300/70 border-y border-sand-300/70">
                <Detail
                  icon={<IconTeam size={17} />}
                  label={team.length > 1 ? `On it · ${team.length}` : "Assigned to"}
                  action={
                    isAdmin && live && t.dueAtMs !== undefined && editingTeam !== t.id ? (
                      <button type="button" onClick={() => setEditingTeam(t.id)} className="font-mono text-[10.5px] tracking-wide text-forest-700 uppercase hover:underline">
                        Reassign
                      </button>
                    ) : undefined
                  }
                >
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
                <Detail icon={<IconBuilding size={17} />} label="Client">
                  {t.clientId ? (
                    <Link href={`/clients?client=${t.clientId}`} className="font-semibold text-forest-800 underline-offset-4 hover:underline">
                      {t.client}
                    </Link>
                  ) : (
                    (t.client ?? <span className="text-ink-3">None</span>)
                  )}
                </Detail>
                <Detail icon={<IconPhone size={17} />} label="Who called">
                  {t.contactInfo ? (
                    <span className="flex flex-col">
                      <span>
                        <span className="font-semibold">{t.contactInfo.name}</span>
                        {t.contactInfo.role && <span className="text-ink-3"> · {t.contactInfo.role}</span>}
                      </span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px]">
                        {t.contactInfo.phone && (
                          <a href={`tel:${t.contactInfo.phone.replace(/[\s]+/g, "")}`} className="font-mono text-forest-700 hover:underline">
                            {t.contactInfo.phone}
                          </a>
                        )}
                        {t.contactInfo.email && (
                          <a href={`mailto:${t.contactInfo.email}`} className="text-forest-700 hover:underline">
                            {t.contactInfo.email}
                          </a>
                        )}
                      </span>
                    </span>
                  ) : (
                    (t.contact ?? <span className="text-ink-3">Not recorded</span>)
                  )}
                </Detail>
                {(t.site || t.asset) && (
                  <Detail icon={<IconPin size={17} />} label={t.asset ? "Site and asset" : "Site"}>
                    {[t.site, t.asset].filter(Boolean).join(" · ")}
                    {t.siteInfo?.address && <span className="block text-[12.5px] text-ink-3">{t.siteInfo.address}</span>}
                    {t.assetInfo && (
                      <span className="mt-1 flex items-center gap-2 text-[12.5px]">
                        <span className="size-2 shrink-0" style={{ background: t.assetInfo.health === "fault" ? "#b3261e" : t.assetInfo.health === "watch" ? "#b45309" : "#1f7a4d" }} />
                        <span className="text-ink-2">{[t.assetInfo.makeModel, t.assetInfo.serial ? "S/N " + t.assetInfo.serial : null].filter(Boolean).join(" · ") || "Equipment on record"}</span>
                      </span>
                    )}
                    {t.siteInfo?.access && <span className="mt-1 block border-l-2 border-sand-400 bg-sand-50 px-2 py-1 text-[12.5px] text-ink-2">Getting in: {t.siteInfo.access}</span>}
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

              {live && t.dueAtMs !== undefined && <TicketFiles ticketId={t.id} version={version} canAdd={!liveViewer.readOnly} />}
              {editingTeam === t.id && <TeamEditor t={t} id="ticket-team" onDone={() => setEditingTeam(null)} />}
              {live && t.dueAtMs !== undefined && <PriorityEditor key={`${t.id}-${t.level}`} t={t} />}
              {live && t.dueAtMs !== undefined && <UpdateComposer t={t} id="ticket-update" onPosted={() => setVersion((v) => v + 1)} />}

              <section>
                <h3 className="print-label mb-3 text-ink-3">History</h3>
                <ol className="relative">
                  <span aria-hidden="true" className="grow-up absolute top-2 bottom-2 left-[5px] w-px bg-sand-400" style={{ transformOrigin: "top" }} />
                  {steps.map((s, i) => (
                    <li key={s.key ?? `${s.when}-${s.title}`} className="rise relative flex gap-4 pb-4 last:pb-0" style={{ "--i": Math.min(i, 10) + 2 } as CSSProperties}>
                      <span
                        className={cn(
                          "relative z-10 mt-1 size-[11px] shrink-0 border",
                          s.tone === "live" ? "live-node border-forest-700 bg-paper" : s.tone === "warn" ? "border-risk bg-risk" : "border-forest-700 bg-forest-700",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold text-ink">{s.title}</p>
                        {s.detail && <p className="text-xs text-ink-3">{s.detail}</p>}
                        {s.quote && (
                          <div className={cn("mt-1.5 flex gap-2.5 border-l-2 py-1.5 pr-2 pl-3", s.update ? "border-forest-700 bg-paper" : "border-sand-400 bg-sand-50")}>
                            {s.update && s.actor && <Avatar id={s.actor} size={22} />}
                            <p className="min-w-0 flex-1 text-[13px] leading-relaxed whitespace-pre-line text-ink-2">{s.quote}</p>
                          </div>
                        )}
                      </div>
                      <span className="code-tag shrink-0 pt-0.5 text-[10.5px] text-ink-3">{formatWhen(s.when, now)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>

          {/* Actions */}
          {live && t.dueAtMs !== undefined && (
            <div className="flex shrink-0 gap-2 border-t border-sand-300 bg-paper p-4">
              {canMove && (
                <button type="button" onClick={() => focus("ticket-work")} className="h-10 flex-1 bg-forest-700 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
                  {isClosed(t.status) ? "Reopen ticket" : "Update status"}
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTeam(t.id);
                    window.setTimeout(() => focus("ticket-team"), 60);
                  }}
                  className="h-10 flex-1 border border-sand-300 text-[13px] font-medium text-ink transition hover:border-forest-700"
                >
                  Reassign
                </button>
              )}
              <button type="button" onClick={() => focus("ticket-update")} className="h-10 flex-1 border border-sand-300 text-[13px] font-medium text-ink transition hover:border-forest-700">
                Post update
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
