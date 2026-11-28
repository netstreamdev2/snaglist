"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconArrowRight, IconHardHat, IconNavigate, IconPin, IconTimer } from "@/components/icons";
import { useLive, usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { PriorityMark, SlaChip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import type { Ticket, TicketStatus } from "@/lib/mock-data";

/* ─────────────────────────────────────────────────────────────
   The field desk's dispatch board. Field tickets by stage (to dispatch
   → on the way → on site → waiting → signed off today), with their SLA,
   client, site and team; the people on a job (or an admin) move it along
   with the arrows (the database checks who may). Beside it, the
   technicians: on the road (from their trips), on a job, or free, and
   their kilometres this month. Status comes from job updates and trips,
   never GPS.
   ───────────────────────────────────────────────────────────── */

type Road = { id: string; person: string; since: string; purpose: string; client: string | null; ticket: string | null };
type Col = { key: string; title: string; hint: string; tone: string; statuses: TicketStatus[] };

const COLUMNS: Col[] = [
  { key: "dispatch", title: "To dispatch", hint: "Logged, not on the way yet", tone: "#5e6a64", statuses: ["new", "in_progress"] },
  { key: "route", title: "On the way", hint: "A technician is driving there", tone: "#b8873a", statuses: ["en_route"] },
  { key: "site", title: "On site", hint: "Being worked on now", tone: "#1a4f43", statuses: ["on_site"] },
  { key: "waiting", title: "Waiting", hint: "On the client, or a third party (clock paused)", tone: "#5b6db5", statuses: ["waiting", "third_party"] },
  { key: "done", title: "Signed off today", hint: "Closed since midnight", tone: "#1f7a4d", statuses: ["done"] },
];

const STEPS = ["new", "en_route", "on_site", "done"] as const;
const STEP_LABEL: Record<string, string> = { new: "To dispatch", en_route: "On the way", on_site: "On site", done: "Sign off" };

function stepsFor(status: TicketStatus): { back?: string; next?: string } {
  if (status === "waiting" || status === "third_party") return { back: "on_site", next: "done" };
  const at = status === "in_progress" ? 0 : STEPS.indexOf(status as (typeof STEPS)[number]);
  if (at < 0) return {};
  return { back: STEPS[at - 1], next: STEPS[at + 1] };
}

const since = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });
const drives = (title: string) => /technician|field/i.test(title);

function JobCard({ t, me, isAdmin, readOnly, index }: { t: Ticket; me: string; isAdmin: boolean; readOnly: boolean; index: number }) {
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const mine = team.includes(me);
  const can = !readOnly && (isAdmin || mine) && t.status !== "done";
  const { back, next } = stepsFor(t.status);
  const move = async (to: string) => {
    setMoving(to);
    setErr(null);
    const { data, error } = await createClient().from("tickets").update({ status: to }).eq("id", t.id).select("id");
    setMoving(null);
    if (error || !data?.length) setErr("Only the people on this job, or an admin, can move it.");
    // Live data refreshes the board on its own.
  };
  const risk = t.slaMinutesLeft !== undefined && t.slaTotal ? t.slaMinutesLeft < 0 || t.slaMinutesLeft / t.slaTotal < 0.25 : false;

  return (
    <article className={cn("rise group border bg-paper transition-[border-color,box-shadow] hover:shadow-[0_10px_24px_-16px_rgba(10,33,28,0.45)]", risk && t.status !== "done" ? "border-[#e7b3a9]" : "border-sand-300", mine && "outline-2 -outline-offset-2 outline-forest-700/25")} style={{ ["--i" as string]: Math.min(index, 8) }}>
      <Link href={`/tickets?ticket=${t.code}`} className="block px-3.5 pt-3 pb-2.5">
        <p className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-semibold text-ink">{t.code}</span>
          <PriorityMark priority={t.priority} level={t.level} />
          <span className="flex-1" />
          {t.status !== "done" && t.slaMinutesLeft !== undefined && <SlaChip left={t.slaMinutesLeft} total={t.slaTotal ?? 60} />}
        </p>
        <p className="mt-1.5 text-[14.5px] leading-snug font-semibold text-ink">{t.title}</p>
        {(t.client || t.site) && (
          <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-3">
            <IconPin size={13} className="shrink-0" />
            <span className="truncate">{[t.client, t.site].filter(Boolean).join(" · ")}</span>
          </p>
        )}
      </Link>
      <div className="flex items-center gap-2 border-t border-sand-200 px-3.5 py-2">
        {team.length ? (
          <span className="flex">
            {team.slice(0, 4).map((id, i) => (
              <span key={id} className="ring-2 ring-paper" style={{ marginLeft: i ? -6 : 0 }}>
                <Avatar id={id} size={24} />
              </span>
            ))}
          </span>
        ) : (
          <span className="border border-dashed border-sand-500 px-1.5 py-0.5 text-[11px] font-semibold text-ink-3">Needs someone</span>
        )}
        <span className="flex-1" />
        {can && back && (
          <button type="button" onClick={() => void move(back)} disabled={Boolean(moving)} aria-label={`Back to ${STEP_LABEL[back]}`} title={`Back to ${STEP_LABEL[back]}`} className="grid size-7 place-items-center border border-sand-300 text-ink-3 transition-colors hover:border-forest-700 hover:text-forest-700 disabled:opacity-40">
            <IconArrowRight size={13} className="rotate-180" />
          </button>
        )}
        {can && next && (
          <button type="button" onClick={() => void move(next)} disabled={Boolean(moving)} className="flex h-7 items-center gap-1.5 bg-forest-700 px-2.5 text-[12px] font-semibold text-paper transition-colors hover:bg-forest-800 disabled:opacity-50">
            {moving === next ? "…" : STEP_LABEL[next]}
            <IconArrowRight size={13} />
          </button>
        )}
      </div>
      {err && <p className="border-t border-sand-200 px-3.5 py-2 text-[12px] text-breach">{err}</p>}
    </article>
  );
}

export function FieldBoard({ me, isAdmin, readOnly, onRoad, kmMonth, closedToday }: { me: string; isAdmin: boolean; readOnly: boolean; onRoad: Road[]; kmMonth: Record<string, number>; closedToday: string[] }) {
  const { tickets } = useLive();
  const people = usePeople();
  const [mineOnly, setMineOnly] = useState(false);
  const closed = useMemo(() => new Set(closedToday), [closedToday]);

  const field = useMemo(
    () =>
      tickets
        .filter((t) => t.desk === "field" && (t.status !== "done" || closed.has(t.id)))
        .filter((t) => !mineOnly || (t.team ?? [t.assignee]).includes(me))
        .sort((a, b) => (a.slaMinutesLeft ?? 1e9) - (b.slaMinutesLeft ?? 1e9)),
    [tickets, closed, mineOnly, me],
  );
  const open = field.filter((t) => t.status !== "done");
  const unassigned = open.filter((t) => !(t.team?.length || t.assignee)).length;
  const atRisk = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft / t.slaTotal < 0.25).length;

  // Technicians: everyone whose job title is a field one, plus anyone on a field job or on the road.
  const techIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of Object.values(people)) if (/^[0-9a-f-]{36}$/.test(p.id) && drives(p.role)) ids.add(p.id);
    for (const t of tickets) if (t.desk === "field" && t.status !== "done") for (const id of t.team ?? []) ids.add(id);
    for (const r of onRoad) ids.add(r.person);
    return [...ids].filter((id) => people[id]);
  }, [people, tickets, onRoad]);
  const techs = techIds
    .map((id) => {
      const road = onRoad.find((r) => r.person === id);
      const jobs = tickets.filter((t) => t.desk === "field" && t.status !== "done" && (t.team ?? [t.assignee]).includes(id));
      const now = jobs.find((t) => t.status === "on_site") ?? jobs.find((t) => t.status === "en_route");
      const state = road ? "road" : now?.status === "on_site" ? "site" : now ? "route" : jobs.length ? "assigned" : "free";
      return { id, road, now, jobs: jobs.length, state, km: kmMonth[id] ?? 0 };
    })
    .sort((a, b) => ["road", "site", "route", "assigned", "free"].indexOf(a.state) - ["road", "site", "route", "assigned", "free"].indexOf(b.state));

  const stat = (label: string, value: number, tone?: string) => (
    <div className="px-5 py-3.5">
      <p className="print-label flex items-center gap-2 text-ink-3">
        {tone && <span className="size-2" style={{ background: tone }} aria-hidden="true" />}
        {label}
      </p>
      <p className="mt-1.5 font-mono text-[26px] leading-none text-ink">{value}</p>
    </div>
  );

  return (
    <div className="mx-auto grid w-full max-w-[1500px] gap-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="print-label flex items-center gap-2 text-ink-3">
            <IconHardHat size={14} /> Field desk
          </p>
          <h1 className="font-display mt-2 text-[40px] leading-none tracking-[-0.02em] text-ink">
            Field <em className="text-forest-700">jobs</em>
          </h1>
          <p className="mt-2 max-w-xl text-[14px] text-ink-2">Every site visit from logged to signed off. Where people are comes from job updates and trips, never GPS.</p>
        </div>
        <div className="flex items-center gap-5 border-b border-sand-300" role="tablist" aria-label="Whose jobs">
          {[
            [false, "Everyone's"],
            [true, "Mine"],
          ].map(([v, label]) => (
            <button key={String(v)} type="button" role="tab" aria-selected={mineOnly === v} onClick={() => setMineOnly(v as boolean)} className={cn("relative -mb-px pb-2 text-[14px] font-semibold transition-colors", mineOnly === v ? "text-forest-800" : "text-ink-3 hover:text-ink")}>
              {label as string}
              <span aria-hidden="true" className={cn("absolute inset-x-0 bottom-0 h-[3px] origin-left bg-forest-700 transition-transform duration-300", mineOnly === v ? "scale-x-100" : "scale-x-0")} />
            </button>
          ))}
        </div>
      </header>

      <section className="card-lift grid grid-cols-2 divide-x divide-sand-200 border border-sand-300 bg-paper sm:grid-cols-4">
        {stat("Open jobs", open.length)}
        {stat("Needs someone", unassigned, unassigned ? "#b45309" : undefined)}
        {stat("SLA at risk", atRisk, atRisk ? "#b3261e" : undefined)}
        {stat("On the road now", onRoad.length, onRoad.length ? "#b8873a" : undefined)}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* The board */}
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-5 md:overflow-visible" style={{ gridAutoColumns: "minmax(240px, 1fr)" }}>
          {COLUMNS.map((c) => {
            const items = field.filter((t) => c.statuses.includes(t.status));
            return (
              <section key={c.key} aria-label={c.title} className="flex min-w-[240px] flex-col border border-sand-300 bg-sand-100/60">
                <header className="border-b border-sand-300 bg-paper px-3.5 py-3" style={{ borderTop: `3px solid ${c.tone}` }}>
                  <p className="flex items-center gap-2">
                    <span className="text-[14px] font-bold text-ink">{c.title}</span>
                    <span className="ml-auto grid h-6 min-w-6 place-items-center bg-sand-100 px-1.5 font-mono text-[11px] text-ink-2">{items.length}</span>
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-ink-3">{c.hint}</p>
                </header>
                <div className="grid content-start gap-2 p-2">
                  {items.map((t, i) => (
                    <JobCard key={t.id} t={t} me={me} isAdmin={isAdmin} readOnly={readOnly} index={i} />
                  ))}
                  {!items.length && <p className="px-2 py-6 text-center text-[12.5px] text-ink-3">Nothing here</p>}
                </div>
              </section>
            );
          })}
        </div>

        {/* Technicians */}
        <aside className="grid content-start gap-3" aria-label="Technicians">
          <h2 className="print-label text-ink-3">Technicians · {techs.length}</h2>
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
              <article key={p.id} className="rise flex items-stretch border border-sand-300 bg-paper" style={{ ["--i" as string]: i }}>
                <span className="w-1.5 shrink-0" style={{ background: look.tone }} aria-hidden="true" />
                <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
                  <Avatar id={p.id} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-ink">
                      {person.name}
                      {p.id === me && <span className="font-normal text-ink-3"> (you)</span>}
                    </p>
                    <p className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: look.tone }}>
                      <Icon size={13} />
                      {look.label}
                    </p>
                    <p className="truncate text-[11.5px] text-ink-3">{look.line}</p>
                  </div>
                  <span className="text-right">
                    <span className="block font-mono text-[14px] text-ink">{p.km.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}</span>
                    <span className="print-label text-ink-3">km · month</span>
                  </span>
                </div>
              </article>
            );
          })}
          {!techs.length && <p className="border border-dashed border-sand-400 p-4 text-[13px] text-ink-3">No one with a technician or field title yet. Admins set job titles in Administration.</p>}
          <Link href="/mileage" className="flex items-center justify-between border border-sand-300 bg-paper px-4 py-3 text-[13.5px] font-semibold text-forest-700 hover:bg-sand-50">
            Trips & mileage <IconArrowRight size={15} />
          </Link>
        </aside>
      </div>
    </div>
  );
}
