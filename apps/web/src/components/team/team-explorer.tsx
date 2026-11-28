"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { STAGES } from "@/lib/dev-board";
import { people } from "@/lib/mock-data";
import { developers, devReviews, devWork, openJobsFor, signOffsBy, statusMeta, stopsFor, technicians, type Developer, type Technician } from "@/lib/team";
import { useUrlSelection } from "@/lib/use-url-selection";
import { IconArrowRight, IconBranch, IconMerge, IconPhone, IconPlus, IconRoute, IconShield } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar, StatusChip } from "@/components/ui/primitives";
import { slaView } from "@/components/tickets/sla";

/* ─────────────────────────────────────────────────────────────
   The team: field technicians and developers. A list on the left,
   the chosen person on the right. Technician status comes from the
   job updates they tap ("On the way", "On site"), never GPS.
   ───────────────────────────────────────────────────────────── */

const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));
const WEEKS = ["5 wk ago", "4 wk ago", "3 wk ago", "2 wk ago", "Last week", "This week"];

function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-4 py-3.5">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
    </div>
  );
}

/** A square status light; it breathes while someone is out on a job. */
function StatusLight({ status }: { status: Technician["status"] }) {
  const live = status === "on_site" || status === "en_route";
  return (
    <span className="relative inline-grid size-2.5 shrink-0 place-items-center">
      {live && <span className={cn("ring-out absolute -inset-[3px] border", status === "on_site" ? "border-forest-600" : "border-desk-field")} />}
      <span className={cn("size-2.5", statusMeta[status].dot)} />
    </span>
  );
}

function SectionTitle({ children, aside }: { children: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="font-display text-[20px] font-[450] text-ink">{children}</h3>
      {aside}
    </div>
  );
}

/* ── Technicians ───────────────────────────────────────────── */

function TechRow({ t, selected, onPick, index }: { t: Technician; selected: boolean; onPick: () => void; index: number }) {
  const person = people[t.id];
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn("card-lift rise group relative flex w-full items-center gap-3.5 p-3.5 text-left hover:-translate-y-0.5", selected ? "bg-forest-50" : "bg-paper")}
      style={{ "--i": index } as CSSProperties}
    >
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}
      <Avatar id={t.id} size={42} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold text-ink">{person?.name}</span>
        <span className="mt-1 flex items-center gap-2 text-xs">
          <StatusLight status={t.status} />
          <span className={cn("font-semibold", statusMeta[t.status].text)}>{statusMeta[t.status].label}</span>
          <span className="truncate text-ink-3">· {t.area}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="code-tag block text-[15px] font-semibold text-ink">{t.month.km}</span>
        <span className="print-label block text-ink-3">km</span>
      </span>
    </button>
  );
}

function TechProfile({ t }: { t: Technician }) {
  const person = people[t.id];
  const stops = stopsFor(t.id);
  const open = openJobsFor(t.id);
  const done = signOffsBy(t.id);
  const peak = Math.max(...t.weeklyKm, 1);

  return (
    <div className="space-y-5">
      <section key={`head-${t.id}`} className="paper-edge panel-in bg-paper">
        <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
          <Avatar id={t.id} size={60} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[30px] leading-[1.1] font-[440] text-ink">{person?.name}</h2>
            <p className="mt-1 text-[13.5px] text-ink-3">
              Field technician · since {t.since} · {t.area}
            </p>
            <p className="mt-3 flex items-center gap-2 text-[13.5px]">
              <StatusLight status={t.status} />
              <span className={cn("font-semibold", statusMeta[t.status].text)}>{statusMeta[t.status].label}</span>
              <span className="text-ink-2">· {t.statusNote}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="inline-flex h-9 items-center gap-2 border border-sand-300 px-3.5 text-[13px] font-medium text-ink transition hover:border-forest-700">
              <IconPhone size={15} className="text-forest-700" />
              <span className="code-tag text-[12px]">{t.phone}</span>
            </button>
            <button type="button" className="inline-flex h-9 items-center gap-2 bg-forest-700 px-3.5 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
              <IconPlus size={15} strokeWidth={2} />
              Assign a job
            </button>
          </div>
        </div>
        <p className="flex items-center gap-2 border-t border-sand-300/70 px-5 py-2.5 text-xs text-ink-3 sm:px-6">
          <IconShield size={14} className="text-forest-700" />
          Status comes from the job updates {person?.name.split(" ")[0]} taps on their phone. Snaglist never tracks where technicians drive.
        </p>
        <div className="grid grid-cols-3 divide-sand-300/70 border-t border-sand-300/70 max-md:divide-y md:grid-cols-6 md:divide-x">
          <Kpi label="Km this month" value={String(t.month.km)} />
          <Kpi label="Trips" value={String(t.month.trips)} />
          <Kpi label="Sites" value={String(t.month.sites)} />
          <Kpi label="Jobs" value={String(t.month.jobs)} />
          <Kpi label="SLAs met" value={`${t.month.slaMet}%`} tone="text-forest-700" />
          <Kpi label="Rating" value={t.month.rating.toFixed(1)} />
        </div>
      </section>

      <div key={`more-${t.id}`} className="grid gap-5 2xl:grid-cols-2">
        <section className="paper-edge rise bg-paper p-5 [--i:1]">
          <SectionTitle aside={<span className="code-tag text-[11px] text-ink-3">{stops.length} {stops.length === 1 ? "job" : "jobs"}</span>}>Today</SectionTitle>
          {stops.length ? (
            <ol className="relative">
              <span aria-hidden="true" className="grow-up absolute top-2 bottom-2 left-[5px] w-px bg-sand-400" style={{ transformOrigin: "top" }} />
              {stops.map((s, i) => (
                <li key={`${s.time}-${s.job}`} className="rise relative flex gap-4 pb-4 last:pb-0" style={{ "--i": i + 2 } as CSSProperties}>
                  <span
                    className={cn(
                      "relative z-10 mt-1 size-[11px] shrink-0 border",
                      s.state === "done" ? "border-forest-700 bg-forest-700" : s.state === "scheduled" ? "border-sand-500 bg-paper" : "live-node border-forest-700 bg-paper",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-ink">{s.job}</p>
                    <p className="text-xs text-ink-3">
                      {s.client} · {s.site}
                    </p>
                    <p className="code-tag mt-1 inline-flex items-center gap-1 text-[10.5px] text-ink-3">
                      <IconRoute size={12} /> {s.km.toFixed(1)} km from {s.from}
                    </p>
                  </div>
                  <span className="code-tag shrink-0 text-[11px] text-ink-2">{s.time}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-3">No jobs booked today.</p>
          )}
        </section>

        <section className="paper-edge rise bg-paper p-5 [--i:2]">
          <SectionTitle aside={<span className="code-tag text-[11px] text-ink-3">from odometer readings</span>}>Kilometres by week</SectionTitle>
          <div className="flex h-36 items-end gap-2.5" role="img" aria-label={`Kilometres per week: ${t.weeklyKm.join(", ")}`}>
            {t.weeklyKm.map((km, i) => (
              <div key={WEEKS[i]} className="flex h-full flex-1 flex-col justify-end gap-1.5">
                <span className="code-tag text-center text-[10.5px] text-ink-2">{km}</span>
                <span
                  className={cn("grow-up w-full", i === t.weeklyKm.length - 1 ? "bg-forest-400" : "bg-forest-700")}
                  style={{ height: `${Math.max(2, (km / peak) * 100)}%`, "--i": i } as CSSProperties}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2.5">
            {WEEKS.map((w) => (
              <span key={w} className="flex-1 truncate text-center text-[10px] text-ink-3">
                {w}
              </span>
            ))}
          </div>
          <div className="mt-5">
            <p className="print-label mb-2 text-ink-3">Good at</p>
            <ul className="flex flex-wrap gap-1.5">
              {t.skills.map((s, i) => (
                <li key={s} className="pop-in border border-sand-300 bg-sand-50 px-2 py-1 text-[12px] text-ink-2" style={{ "--d": `${0.2 + i * 0.07}s` } as CSSProperties}>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="paper-edge rise bg-paper p-5 [--i:3] 2xl:col-span-2">
          <SectionTitle aside={<Link href="/tickets" className="text-[12.5px] font-medium text-forest-700 underline-offset-4 hover:underline">All tickets</Link>}>Jobs</SectionTitle>
          {open.length + done.length ? (
            <ul className="divide-y divide-sand-300/70">
              {[...open, ...done].map((tk) => {
                const sla = slaView(tk);
                return (
                  <li key={tk.id}>
                    <Link href={`/tickets?ticket=${tk.code}`} className="group flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="code-tag block text-[10.5px] font-semibold text-ink-3">
                          {tk.code} · {tk.client}
                        </span>
                        <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{tk.title}</span>
                      </span>
                      {(sla.kind === "met" || sla.kind === "missed") && (
                        <span className={cn("code-tag text-[11px]", sla.kind === "met" ? "text-ok" : "font-semibold text-breach")}>
                          SLA {sla.label.toLowerCase()} {sla.detail}
                        </span>
                      )}
                      <StatusChip status={tk.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">No jobs on record yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/* ── Developers ────────────────────────────────────────────── */

function DevRow({ d, selected, onPick, index }: { d: Developer; selected: boolean; onPick: () => void; index: number }) {
  const person = people[d.id];
  const work = devWork(d.id);
  const building = work.filter((it) => it.stage === "doing").length;
  const inReview = work.filter((it) => it.stage === "review").length;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn("card-lift rise group relative flex w-full items-center gap-3.5 p-3.5 text-left hover:-translate-y-0.5", selected ? "bg-forest-50" : "bg-paper")}
      style={{ "--i": index } as CSSProperties}
    >
      {selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-forest-700" />}
      <Avatar id={d.id} size={42} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[14.5px] font-semibold text-ink">{person?.name}</span>
          {d.onCall && <span className="print-label inline-flex h-5 items-center border border-forest-700 px-1 text-[9px] text-forest-700">On call</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-ink-3">{d.focus.join(" · ")}</span>
      </span>
      <span className="code-tag shrink-0 text-right text-[10.5px] text-ink-3">
        <span className="block">
          <span className="font-semibold text-ink">{building}</span> building
        </span>
        <span className="block">
          <span className="font-semibold text-ink">{inReview}</span> in review
        </span>
      </span>
    </button>
  );
}

function DevProfile({ d }: { d: Developer }) {
  const person = people[d.id];
  const work = devWork(d.id).toSorted((a, b) => STAGES.findIndex((s) => s.key === b.stage) - STAGES.findIndex((s) => s.key === a.stage));
  const reviewing = devReviews(d.id);

  return (
    <div className="space-y-5">
      <section key={`head-${d.id}`} className="paper-edge panel-in bg-paper">
        <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
          <Avatar id={d.id} size={60} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[30px] leading-[1.1] font-[440] text-ink">{person?.name}</h2>
              {d.onCall && <span className="print-label inline-flex h-6 items-center border border-forest-700 bg-forest-50 px-1.5 text-forest-700">On call this week</span>}
            </div>
            <p className="mt-1 text-[13.5px] text-ink-3">
              Developer · since {d.since} · <span className="code-tag">@{d.github}</span>
            </p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {d.focus.map((f, i) => (
                <li key={f} className="pop-in border border-sand-300 bg-sand-50 px-2 py-1 text-[12px] text-ink-2" style={{ "--d": `${0.15 + i * 0.07}s` } as CSSProperties}>
                  {f}
                </li>
              ))}
            </ul>
          </div>
          <Link href={`/dev?person=${d.id}`} className="group inline-flex h-9 items-center gap-2 bg-forest-700 px-3.5 text-[13px] font-semibold text-paper transition hover:bg-forest-800">
            Their Dev board
            <IconArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-0.5" />
          </Link>
        </div>
        <div className="grid grid-cols-3 divide-sand-300/70 border-t border-sand-300/70 max-md:divide-y md:grid-cols-5 md:divide-x">
          <Kpi label="Building" value={String(work.filter((it) => it.stage === "doing").length)} />
          <Kpi label="In review" value={String(work.filter((it) => it.stage === "review").length)} />
          <Kpi label="Reviews waiting" value={String(reviewing.length)} tone={reviewing.length ? "text-risk" : undefined} />
          <Kpi label="Shipped this month" value={String(d.month.shipped)} tone="text-forest-700" />
          <Kpi label="PRs merged" value={String(d.month.prsMerged)} />
        </div>
      </section>

      <div key={`more-${d.id}`} className="grid gap-5 2xl:grid-cols-2">
        <section className="paper-edge rise bg-paper p-5 [--i:1]">
          <SectionTitle aside={<span className="code-tag text-[11px] text-ink-3">{work.length} items</span>}>Working on</SectionTitle>
          {work.length ? (
            <ul className="space-y-2">
              {work.map((it, i) => (
                <li key={it.id} className="rise border border-sand-300/80 p-3" style={{ "--i": i + 2 } as CSSProperties}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="code-tag text-[11px] font-semibold text-ink">{it.code}</span>
                    <span className="print-label text-ink-3">{STAGE_LABEL[it.stage]}</span>
                  </div>
                  <p className="mt-1 text-[13.5px] font-semibold text-ink">{it.title}</p>
                  <p className="code-tag mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-ink-3">
                    {it.branch && (
                      <span className="inline-flex items-center gap-1">
                        <IconBranch size={12} />
                        {it.branch}
                      </span>
                    )}
                    {it.pr && (
                      <span className="inline-flex items-center gap-1">
                        <IconMerge size={12} />
                        PR #{it.pr.number}
                      </span>
                    )}
                    {it.ci === "failing" && <span className="font-semibold text-breach">checks failing</span>}
                    {it.blockedBy && <span className="text-risk">waiting on {it.blockedBy}</span>}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">Nothing in progress.</p>
          )}
        </section>

        <section className="paper-edge rise bg-paper p-5 [--i:2]">
          <SectionTitle>Reviews waiting on them</SectionTitle>
          {reviewing.length ? (
            <ul className="divide-y divide-sand-300/70">
              {reviewing.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-2.5">
                  <Avatar id={it.assignee} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="code-tag block text-[10.5px] text-ink-3">
                      {it.code} · PR #{it.pr?.number} by {people[it.assignee]?.name.split(" ")[0]}
                    </span>
                    <span className="block truncate text-[13.5px] font-semibold text-ink">{it.title}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">No reviews waiting.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/* ── The pages ────────────────────────────────────────────── */

function PageHeader({ title, accent, blurb }: { title: string; accent: string; blurb: string }) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="eyebrow mb-2 text-ink-3">People</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          {title} <span className="display-italic text-forest-700">{accent}</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">{blurb}</p>
      </div>
    </header>
  );
}

export function TechniciansView() {
  const [techId, setTechId] = useState(technicians[0]!.id);
  useUrlSelection("person", techId, (id) => {
    if (technicians.some((t) => t.id === id)) setTechId(id);
  });
  const tech = technicians.find((t) => t.id === techId) ?? technicians[0]!;
  const count = (s: Technician["status"]) => technicians.filter((t) => t.status === s).length;

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <PageHeader title="Field" accent="technicians." blurb="Who’s on site, who’s on the way, and how the month is going." />
      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="On site now" value={String(count("on_site"))} tone="text-forest-700" />
        <Kpi label="On the way" value={String(count("en_route"))} tone="text-[#7d5a1f]" />
        <Kpi label="Available" value={String(count("available"))} />
        <Kpi label="Road km this month" value={technicians.reduce((n, t) => n + t.month.km, 0).toLocaleString("en-GB")} />
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        <section aria-label="Field technicians" className="space-y-2 xl:sticky xl:top-24">
          {technicians.map((t, i) => (
            <TechRow key={t.id} t={t} index={i} selected={t.id === tech.id} onPick={() => setTechId(t.id)} />
          ))}
        </section>
        <TechProfile t={tech} />
      </div>
    </div>
  );
}

export function DevelopersView() {
  const [devId, setDevId] = useState(developers[0]!.id);
  useUrlSelection("person", devId, (id) => {
    if (developers.some((d) => d.id === id)) setDevId(id);
  });
  const dev = developers.find((d) => d.id === devId) ?? developers[0]!;
  const onCall = developers.find((d) => d.onCall);

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <PageHeader title="The dev" accent="team." blurb="What each developer is building, reviewing and shipping." />
      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="Building" value={String(developers.reduce((n, d) => n + devWork(d.id).filter((it) => it.stage === "doing").length, 0))} />
        <Kpi label="In review" value={String(developers.reduce((n, d) => n + devWork(d.id).filter((it) => it.stage === "review").length, 0))} />
        <Kpi label="Shipped this month" value={String(developers.reduce((n, d) => n + d.month.shipped, 0))} tone="text-forest-700" />
        <div className="px-4 py-3.5">
          <p className="print-label text-ink-3">On call this week</p>
          <p className="mt-1.5 flex items-center gap-2 text-[16px] font-semibold text-ink">
            {onCall && <Avatar id={onCall.id} size={26} />}
            {onCall ? people[onCall.id]?.name : "Nobody"}
          </p>
        </div>
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        <section aria-label="Developers" className="space-y-2 xl:sticky xl:top-24">
          {developers.map((d, i) => (
            <DevRow key={d.id} d={d} index={i} selected={d.id === dev.id} onPick={() => setDevId(d.id)} />
          ))}
        </section>
        <DevProfile d={dev} />
      </div>
    </div>
  );
}
