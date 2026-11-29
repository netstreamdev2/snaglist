"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { IconArrowRight, IconHardHat, IconNavigate, IconPin, IconTimer } from "@/components/icons";
import { useLive, usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { PriorityMark, SlaChip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { moveTicket } from "@/app/actions/tickets";
import type { Ticket, TicketStatus } from "@/lib/mock-data";

/* ─────────────────────────────────────────────────────────────
   The field desk. A pipeline bar (to dispatch → on the way → on site →
   waiting → signed off today) that filters, then every field job as a
   full-width row, most urgent first, each with its own progress track:
   square nodes for the steps, the current one ringed, a paused marker
   while it waits on the client or a third party. The people on a job (or
   an admin) move it with the next-step button or by clicking a node; the
   database checks who may. Above, the technicians: on the road (from their
   trips), on a job or free, with km this month. Never GPS.
   ───────────────────────────────────────────────────────────── */

type Road = { id: string; person: string; since: string; purpose: string; client: string | null; ticket: string | null };
type StageKey = "dispatch" | "route" | "site" | "waiting" | "done";

const STAGES: { key: StageKey; title: string; hint: string; tone: string; statuses: TicketStatus[] }[] = [
  { key: "dispatch", title: "To dispatch", hint: "Logged, not on the way yet", tone: "#5e6a64", statuses: ["new", "in_progress"] },
  { key: "route", title: "On the way", hint: "Driving there", tone: "#b8873a", statuses: ["en_route"] },
  { key: "site", title: "On site", hint: "Being worked on", tone: "#1a4f43", statuses: ["on_site"] },
  { key: "waiting", title: "Waiting", hint: "Client or third party · clock paused", tone: "#5b6db5", statuses: ["waiting", "third_party"] },
  { key: "done", title: "Signed off today", hint: "Closed since midnight", tone: "#1f7a4d", statuses: ["done"] },
];
const stageOf = (s: TicketStatus) => STAGES.find((x) => x.statuses.includes(s))?.key ?? "dispatch";

// The track a job walks: the database's statuses for each node.
const TRACK = [
  { db: "new", label: "To dispatch", next: "Dispatch" },
  { db: "en_route", label: "On the way", next: "On the way" },
  { db: "on_site", label: "On site", next: "On site" },
  { db: "done", label: "Signed off", next: "Sign off" },
] as const;
const nodeOf = (s: TicketStatus) => (s === "en_route" ? 1 : s === "on_site" || s === "waiting" || s === "third_party" ? 2 : s === "done" ? 3 : 0);

const since = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });
const drives = (title: string) => /technician|field/i.test(title);

/* ── One job ──────────────────────────────────────────────── */

function JobRow({ t, me, isAdmin, readOnly, index }: { t: Ticket; me: string; isAdmin: boolean; readOnly: boolean; index: number }) {
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const [resolution, setResolution] = useState("");
  const can = !readOnly && (isAdmin || team.includes(me) || t.loggedBy === me) && t.status !== "done";
  const at = nodeOf(t.status);
  const waiting = t.status === "waiting" || t.status === "third_party";
  const next = at < 3 ? TRACK[at + 1] : null;
  const stage = STAGES.find((s) => s.key === stageOf(t.status))!;
  const risk = t.status !== "done" && t.slaMinutesLeft !== undefined && t.slaTotal ? t.slaMinutesLeft < 0 || t.slaMinutesLeft / t.slaTotal < 0.25 : false;

  // Signing off needs a resolution, so "done" opens a short form first.
  const move = async (to: string) => {
    if (to === "done" && !closing) return setClosing(true);
    setMoving(to);
    setErr(null);
    const r = await moveTicket({ ticket: t.id, status: to, resolution });
    setMoving(null);
    if (!r.ok) return setErr(r.error);
    setClosing(false);
    setResolution("");
    router.refresh();
  };

  return (
    <article className={cn("rise grid min-w-0 border bg-paper transition-shadow hover:shadow-[0_12px_28px_-18px_rgba(10,33,28,0.5)]", risk ? "border-[#e7b3a9]" : "border-sand-300")} style={{ ["--i" as string]: Math.min(index, 10) }}>
      <div className="flex min-w-0 items-stretch">
        <span className="w-1.5 shrink-0" style={{ background: stage.tone }} aria-hidden="true" />
        <div className="grid min-w-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)_minmax(0,1fr)] lg:items-center">
          {/* What and where */}
          <Link href={`/tickets?ticket=${t.code}`} className="group min-w-0">
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-mono text-[12px] font-semibold whitespace-nowrap text-ink">{t.code}</span>
              <PriorityMark priority={t.priority} level={t.level} />
              {t.status !== "done" && t.slaMinutesLeft !== undefined && <SlaChip left={t.slaMinutesLeft} total={t.slaTotal ?? 60} />}
            </p>
            <p className="mt-1.5 text-[15.5px] leading-snug font-semibold text-ink group-hover:text-forest-800">{t.title}</p>
            {(t.client || t.site) && (
              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-ink-3">
                <IconPin size={14} className="shrink-0" />
                <span className="truncate">{[t.client, t.site].filter(Boolean).join(" · ")}</span>
              </p>
            )}
          </Link>

          {/* Where it is: the track */}
          <div className="min-w-0">
            <ol className="flex items-start" aria-label={`Progress: ${stage.title}`}>
              {TRACK.map((n, i) => {
                const done = i < at || t.status === "done";
                const now = i === at && t.status !== "done";
                const clickable = can && i !== at;
                return (
                  <li key={n.db} className="relative flex flex-1 flex-col items-center">
                    {i > 0 && <span aria-hidden="true" className={cn("absolute top-[9px] right-1/2 h-[2px] w-full", i <= at ? "bg-forest-700" : "bg-sand-300", waiting && i === 3 && "bg-[repeating-linear-gradient(90deg,#5b6db5_0_5px,transparent_5px_9px)]")} />}
                    <button
                      type="button"
                      disabled={!clickable || Boolean(moving)}
                      onClick={() => void move(n.db)}
                      title={clickable ? `Move to ${n.label}` : n.label}
                      aria-label={`${n.label}${now ? " (now)" : done ? " (done)" : ""}`}
                      className={cn("relative z-[1] grid size-5 place-items-center border-2 transition-colors", done ? "border-forest-700 bg-forest-700" : now ? "border-forest-700 bg-paper" : "border-sand-400 bg-paper", clickable && "cursor-pointer hover:border-forest-700")}
                    >
                      {now && <span aria-hidden="true" className="size-2 bg-forest-700" />}
                      {now && !waiting && <span aria-hidden="true" className="absolute -inset-[5px] border-2 border-forest-700/40 [animation:pulse-ring_1.8s_ease-out_infinite] motion-reduce:hidden" />}
                    </button>
                    <span className={cn("mt-1.5 text-center text-[11px] leading-tight", now ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}>{n.label}</span>
                  </li>
                );
              })}
            </ol>
            {waiting && (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-[11.5px] font-semibold text-[#5b6db5]">
                <IconTimer size={13} /> {t.status === "third_party" ? "Waiting on a third party · clock paused" : "Waiting on the client"}
              </p>
            )}
          </div>

          {/* Who, and the next step */}
          <div className="flex items-center justify-between gap-3 lg:justify-end">
            {team.length ? (
              <span className="flex">
                {team.slice(0, 4).map((id, i) => (
                  <span key={id} className="ring-2 ring-paper" style={{ marginLeft: i ? -7 : 0 }}>
                    <Avatar id={id} size={28} />
                  </span>
                ))}
              </span>
            ) : (
              <span className="border border-dashed border-sand-500 px-2 py-1 text-[11.5px] font-semibold whitespace-nowrap text-ink-3">Needs someone</span>
            )}
            {can && next ? (
              <button type="button" onClick={() => void move(next.db)} disabled={Boolean(moving)} className="flex h-9 shrink-0 items-center gap-2 bg-forest-700 px-3.5 text-[13px] font-semibold whitespace-nowrap text-paper transition-colors hover:bg-forest-800 disabled:opacity-50">
                {moving === next.db ? "Moving…" : next.next}
                <IconArrowRight size={15} />
              </button>
            ) : t.status === "done" ? (
              <span className="text-[12.5px] font-semibold whitespace-nowrap text-ok">Signed off</span>
            ) : (
              <Link href={`/tickets?ticket=${t.code}`} className="flex h-9 shrink-0 items-center gap-1.5 border border-sand-300 px-3 text-[13px] font-semibold whitespace-nowrap text-ink-2 hover:bg-sand-50">
                Open <IconArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </div>
      {closing && (
        <div className="panel-in flex flex-col gap-2 border-t border-sand-200 bg-sand-50 px-5 py-3 sm:flex-row sm:items-start">
          <label className="min-w-0 flex-1">
            <span className="print-label text-ink-2">How was it resolved?</span>
            <textarea autoFocus rows={2} value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={2000} placeholder="Replaced the faulty PoE switch; client signed off on site." className="mt-1 w-full resize-none border border-sand-300 bg-paper px-3 py-2 text-[13.5px] outline-none focus:border-forest-700" />
          </label>
          <div className="flex gap-2 sm:pt-5">
            <button type="button" disabled={Boolean(moving) || !resolution.trim()} onClick={() => void move("done")} className="h-9 bg-forest-700 px-3.5 text-[13px] font-semibold whitespace-nowrap text-paper hover:bg-forest-800 disabled:opacity-50">
              {moving === "done" ? "Signing off…" : "Sign off"}
            </button>
            <button type="button" onClick={() => setClosing(false)} className="h-9 border border-sand-300 px-3 text-[13px] text-ink-2 hover:border-forest-700">
              Cancel
            </button>
          </div>
        </div>
      )}
      {err && <p className="border-t border-sand-200 px-5 py-2 text-[12.5px] text-breach">{err}</p>}
    </article>
  );
}

/* ── The page ─────────────────────────────────────────────── */

export function FieldBoard({ me, isAdmin, readOnly, onRoad, kmMonth, closedToday }: { me: string; isAdmin: boolean; readOnly: boolean; onRoad: Road[]; kmMonth: Record<string, number>; closedToday: string[] }) {
  const { tickets } = useLive();
  const people = usePeople();
  const [mineOnly, setMineOnly] = useState(false);
  const [stage, setStage] = useState<StageKey | null>(null);
  const closed = useMemo(() => new Set(closedToday), [closedToday]);

  const field = useMemo(
    () =>
      tickets
        .filter((t) => t.desk === "field" && (t.status !== "done" || closed.has(t.id)))
        .filter((t) => !mineOnly || (t.team ?? [t.assignee]).includes(me))
        .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || (a.slaMinutesLeft ?? 1e9) - (b.slaMinutesLeft ?? 1e9)),
    [tickets, closed, mineOnly, me],
  );
  const shown = stage ? field.filter((t) => stageOf(t.status) === stage) : field;
  const open = field.filter((t) => t.status !== "done");
  const unassigned = open.filter((t) => !(t.team?.length || t.assignee)).length;
  const atRisk = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft / t.slaTotal < 0.25).length;

  // Technicians: field/technician titles, plus anyone on a field job or on the road.
  const techIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of Object.values(people)) if (/^[0-9a-f-]{36}$/.test(p.id) && drives(p.role)) ids.add(p.id);
    for (const t of tickets) if (t.desk === "field" && t.status !== "done") for (const id of t.team ?? []) ids.add(id);
    for (const r of onRoad) ids.add(r.person);
    return [...ids].filter((id) => people[id]);
  }, [people, tickets, onRoad]);
  const order = ["road", "site", "route", "assigned", "free"];
  const techs = techIds
    .map((id) => {
      const road = onRoad.find((r) => r.person === id);
      const jobs = tickets.filter((t) => t.desk === "field" && t.status !== "done" && (t.team ?? [t.assignee]).includes(id));
      const now = jobs.find((t) => t.status === "on_site") ?? jobs.find((t) => t.status === "en_route");
      const state = road ? "road" : now?.status === "on_site" ? "site" : now ? "route" : jobs.length ? "assigned" : "free";
      return { id, road, now, jobs: jobs.length, state, km: kmMonth[id] ?? 0 };
    })
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));

  return (
    <div className="mx-auto grid w-full max-w-[1400px] min-w-0 gap-6">
      <header className="rise flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="print-label flex items-center gap-2 text-ink-3">
            <IconHardHat size={14} /> Field desk
          </p>
          <h1 className="font-display mt-2 text-[40px] leading-none tracking-[-0.02em] text-ink">
            Field <em className="text-forest-700">jobs</em>
          </h1>
          <p className="mt-2 max-w-xl text-[14px] text-ink-2">Every site visit from logged to signed off. Where people are comes from job updates and trips, never GPS.</p>
        </div>
        <div className="flex shrink-0 items-center gap-5 border-b border-sand-300" role="tablist" aria-label="Whose jobs">
          {(
            [
              [false, "Everyone's"],
              [true, "Mine"],
            ] as const
          ).map(([v, label]) => (
            <button key={label} type="button" role="tab" aria-selected={mineOnly === v} onClick={() => setMineOnly(v)} className={cn("relative -mb-px pb-2 text-[14px] font-semibold whitespace-nowrap transition-colors", mineOnly === v ? "text-forest-800" : "text-ink-3 hover:text-ink")}>
              {label}
              <span aria-hidden="true" className={cn("absolute inset-x-0 bottom-0 h-[3px] origin-left bg-forest-700 transition-transform duration-300", mineOnly === v ? "scale-x-100" : "scale-x-0")} />
            </button>
          ))}
        </div>
      </header>

      {/* The pipeline: counts per stage, and a filter */}
      <section aria-label="Pipeline" className="card-lift grid min-w-0 grid-cols-2 border border-sand-300 bg-paper sm:grid-cols-3 lg:grid-cols-5">
        {STAGES.map((s, i) => {
          const n = field.filter((t) => stageOf(t.status) === s.key).length;
          const on = stage === s.key;
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setStage(on ? null : s.key)}
              className={cn("relative min-w-0 border-sand-200 px-4 pt-4 pb-3.5 text-left transition-colors", i > 0 && "lg:border-l", on ? "bg-sand-100" : "hover:bg-sand-50")}
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ background: s.tone, opacity: stage && !on ? 0.35 : 1 }} />
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13.5px] font-bold text-ink">{s.title}</span>
                <span className="font-mono text-[24px] leading-none" style={{ color: n ? s.tone : "var(--color-ink-3)" }}>
                  {n}
                </span>
              </span>
              <span className="mt-1 block truncate text-[11.5px] text-ink-3">{s.hint}</span>
              {on && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[3px] bg-forest-700" />}
            </button>
          );
        })}
      </section>

      {/* Technicians */}
      <section className="grid min-w-0 gap-2" aria-label="Technicians">
        <div className="flex items-center justify-between gap-3">
          <h2 className="print-label text-ink-3">
            Technicians · {techs.length} · {onRoad.length} on the road · {unassigned} job{unassigned === 1 ? "" : "s"} need{unassigned === 1 ? "s" : ""} someone · {atRisk} at risk
          </h2>
          <Link href="/mileage" className="flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-forest-700 hover:text-forest-800">
            Trips & mileage <IconArrowRight size={14} />
          </Link>
        </div>
        {techs.length ? (
          <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {techs.map((p, i) => {
              const person = people[p.id]!;
              const look =
                p.state === "road"
                  ? { tone: "#b8873a", label: "On the road", icon: IconNavigate, line: `Since ${since(p.road!.since)} · ${p.road!.purpose}${p.road!.client ? ` · ${p.road!.client}` : ""}` }
                  : p.state === "site"
                    ? { tone: "#1a4f43", label: "On site", icon: IconPin, line: `${p.now!.code} · ${p.now!.client ?? p.now!.title}` }
                    : p.state === "route"
                      ? { tone: "#b8873a", label: "On the way", icon: IconNavigate, line: `${p.now!.code} · ${p.now!.client ?? p.now!.title}` }
                      : p.state === "assigned"
                        ? { tone: "#5b6db5", label: `${p.jobs} job${p.jobs === 1 ? "" : "s"} waiting`, icon: IconTimer, line: "Not on the move yet" }
                        : { tone: "#9aa39f", label: "Free", icon: IconHardHat, line: "No open field jobs" };
              const Icon = look.icon;
              return (
                <article key={p.id} className="rise flex min-w-0 items-stretch border border-sand-300 bg-paper" style={{ ["--i" as string]: i }}>
                  <span className="w-1.5 shrink-0" style={{ background: look.tone }} aria-hidden="true" />
                  <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
                    <Avatar id={p.id} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-ink">
                        {person.name}
                        {p.id === me && <span className="font-normal text-ink-3"> (you)</span>}
                      </p>
                      <p className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold" style={{ color: look.tone }}>
                        <Icon size={13} className="shrink-0" />
                        <span className="truncate">{look.label}</span>
                      </p>
                      <p className="truncate text-[11.5px] text-ink-3">{look.line}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-2">{p.km.toLocaleString("en-ZA", { maximumFractionDigits: 0 })} km this month</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="border border-dashed border-sand-400 p-4 text-[13px] text-ink-3">No one with a technician or field title yet. Admins set job titles in Administration.</p>
        )}
      </section>

      {/* The jobs */}
      <section className="grid min-w-0 gap-2" aria-label="Jobs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="print-label text-ink-3">
            {stage ? STAGES.find((s) => s.key === stage)!.title : "All field jobs"} · {shown.length} · most urgent first
          </h2>
          {stage && (
            <button type="button" onClick={() => setStage(null)} className="text-[13px] font-semibold text-forest-700 hover:text-forest-800">
              Show all
            </button>
          )}
        </div>
        {shown.map((t, i) => (
          <JobRow key={t.id} t={t} me={me} isAdmin={isAdmin} readOnly={readOnly} index={i} />
        ))}
        {!shown.length && <p className="border border-dashed border-sand-400 bg-paper px-5 py-10 text-center text-[14px] text-ink-3">{stage ? "Nothing at this stage right now." : mineOnly ? "You're not on any field jobs." : "No field jobs open."}</p>}
      </section>
    </div>
  );
}
