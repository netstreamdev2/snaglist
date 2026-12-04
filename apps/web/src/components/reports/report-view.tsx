import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Card, TipBox } from "@/components/dashboard/card";
import { IconArrowDown, IconCheck, IconChevronRight } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Odometer } from "@/components/ui/odometer";
import { cn } from "@/lib/cn";
import { grouped } from "@/lib/crm";
import { formatDuration } from "@/lib/datetime";
import { deskMeta } from "@/lib/mock-data";
import { DESK_LABEL, nextMonth, PRIORITY_LABEL, SLA_TARGET, type Group, type Missed, type ReportDesk } from "@/lib/report-stats";
import type { Report } from "@/lib/server/reports";

/* ─────────────────────────────────────────────────────────────
   The month in one page: the figures against the month before, six
   months of closed tickets and SLAs, then where the work came from.
   ───────────────────────────────────────────────────────────── */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (m: string) => MONTHS[Number(m.slice(5)) - 1]!;
const pct = (n: number | null) => (n === null ? "—" : `${n}%`);
const took = (n: number | null) => (n === null ? "—" : formatDuration(n));
const km = (n: number) => (n ? grouped(Math.round(n)) : "—");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Kpi({ label, value, before, tone, className }: { label: string; value: string; before: string; tone?: string; className?: string }) {
  return (
    <div className={cn("bg-paper px-5 py-4", className)}>
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-2 text-[26px] leading-none font-semibold tracking-[-0.03em] whitespace-nowrap text-ink", tone)}>
        <Odometer value={value.replaceAll(" ", " ")} />
      </p>
      <p className="mt-2 text-xs text-ink-3">{before}</p>
    </div>
  );
}

type Bar = { month: string; value: number | null; label: string };

/** One measure over six months. Each bar opens its month; the one you're on is dark. */
function MonthBars({ bars, max, month, target, tip }: { bars: Bar[]; max: number; month: string; target?: number; tip: (month: string) => ReactNode }) {
  return (
    <div className="relative flex">
      {bars.map((b, i) => (
        <Link
          key={b.month}
          href={`/reports?month=${b.month}`}
          aria-current={b.month === month ? "page" : undefined}
          aria-label={`${monthName(b.month)}: ${b.label}`}
          className="group relative flex-1 text-center hover:bg-sand-100 focus-visible:bg-sand-100"
        >
          <span className="flex h-36 items-end justify-center border-b border-sand-300 px-1">
            <span
              className={cn("grow-up block w-full max-w-11", b.month === month ? "bg-forest-700" : "bg-forest-300")}
              style={{ height: `${((b.value ?? 0) / max) * 100}%`, minHeight: b.value ? 2 : 0, "--i": i } as CSSProperties}
            />
          </span>
          <span className={cn("mt-2 block font-mono text-[13px] leading-tight", b.month === month ? "font-semibold text-ink" : "text-ink-2")}>{b.value === null ? "—" : b.label}</span>
          <span className={cn("block pb-1 text-[12px]", b.month === month ? "font-semibold text-ink" : "text-ink-3")}>{monthName(b.month).slice(0, 3)}</span>
          <TipBox className={cn("bottom-full mb-1 hidden text-left whitespace-nowrap group-hover:block group-focus-visible:block", i < 2 ? "left-0" : i > 3 ? "right-0" : "left-1/2 -translate-x-1/2")}>{tip(b.month)}</TipBox>
        </Link>
      ))}
      {target !== undefined && (
        <span className="pointer-events-none absolute inset-x-0 top-0 h-36" aria-hidden="true">
          <span className="absolute inset-x-0 border-t border-dashed border-ink-3" style={{ bottom: `${(target / max) * 100}%` }} />
        </span>
      )}
    </div>
  );
}

type Line = Group & { km?: number };

function Breakdown({ what, rows, name, none }: { what: string; rows: Line[]; name: (key: string) => ReactNode; none: string }) {
  if (!rows.length) return <p className="text-[14px] text-ink-3">{none}</p>;
  const withKm = rows[0]!.km !== undefined;
  const th = "pb-2 pl-2 text-right align-bottom font-medium sm:pl-3";
  const td = "py-2.5 pl-2 text-right font-mono text-[12px] whitespace-nowrap text-ink-2 sm:pl-3 sm:text-[13px]";
  return (
    <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="border-b border-sand-300 text-[12px] text-ink-3">
            <th scope="col" className="pb-2 text-left font-medium">{what}</th>
            <th scope="col" className={th}>Logged</th>
            <th scope="col" className={th}>Closed</th>
            <th scope="col" className={th}>SLAs met</th>
            <th scope="col" className={th}>To close</th>
            {withKm && <th scope="col" className={th}>Km</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-sand-200">
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="min-w-20 py-2.5 text-left font-medium text-ink">{name(r.key)}</th>
              <td className={td}>{r.logged}</td>
              <td className={td}>{r.closed}</td>
              <td className={cn(td, r.sla !== null && r.sla < SLA_TARGET && "font-semibold text-risk")}>{pct(r.sla)}</td>
              <td className={td}>{took(r.closeMin)}</td>
              {withKm && <td className={cn(td, "max-sm:pl-5")}>{km(r.km ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MissedList({ rows }: { rows: Missed[] }) {
  return (
    <ul className="-my-2 divide-y divide-sand-200">
      {rows.map((t) => (
        <li key={t.code}>
          <Link href={`/tickets?ticket=${t.code}`} className="flex items-baseline gap-3 py-2.5 text-[14px] hover:bg-sand-50">
            <span className="code-tag shrink-0 text-[12px] font-semibold text-ink">{t.code}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ink">{t.title}</span>
              {t.client && <span className="block truncate text-[13px] text-ink-3">{t.client}</span>}
            </span>
            <span className="shrink-0 font-mono text-[12px] text-breach sm:text-[13px]">{formatDuration(t.overMin)} late</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ReportView({ r, thisMonth, canExport }: { r: Report; thisMonth: string; canExport: boolean }) {
  const { now, before, month } = r;
  const last = monthName(nextMonth(month, -1));
  const vs = (value: string) => (value === "—" ? `None in ${last}` : `${value} in ${last}`);
  const any = r.months.some((m) => m.logged || m.closed) || now.km > 0 || before.km > 0;
  const of = (m: string) => r.months.find((x) => x.month === m)!;
  const tip = (m: string) => (
    <>
      <span className="block font-semibold">{`${monthName(m)} ${m.slice(0, 4)}`}</span>
      <span className="block">{`${of(m).closed} closed · ${of(m).logged} logged`}</span>
      <span className="block">{of(m).sla === null ? "No SLAs to count" : `${of(m).sla}% of SLAs met`}</span>
    </>
  );
  const arrow = "grid w-11 place-items-center hover:bg-sand-50";

  return (
    <div className="mx-auto grid w-full max-w-[1480px] grid-cols-[minmax(0,1fr)] gap-6">
      <header className="rise flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow mb-2 text-ink-3">{r.mine ? "Your work" : r.org.name}</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Report, <span className="display-italic text-forest-700">{r.monthLabel}</span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">{r.mine ? "The tickets you were on and the kilometres you drove." : "Every ticket and trip in the workspace."}</p>
        </div>
        <div className="flex flex-wrap items-stretch gap-3">
          <nav aria-label="Month" className="flex h-11 items-stretch border border-sand-300 bg-paper">
            <Link href={`/reports?month=${nextMonth(month, -1)}`} className={cn(arrow, "border-r border-sand-300")} aria-label="Previous month">
              <IconChevronRight className="size-4 rotate-180" />
            </Link>
            <span className="grid place-items-center px-4 font-mono text-[13px] text-ink">{month}</span>
            {month < thisMonth ? (
              <Link href={`/reports?month=${nextMonth(month)}`} className={cn(arrow, "border-l border-sand-300")} aria-label="Next month">
                <IconChevronRight className="size-4" />
              </Link>
            ) : (
              <span className="grid w-11 place-items-center border-l border-sand-300 text-ink-3 opacity-40" aria-hidden="true">
                <IconChevronRight className="size-4" />
              </span>
            )}
          </nav>
          {canExport && any && (
            <div className="flex h-11 border border-forest-700">
              {(["xlsx", "pdf"] as const).map((f) => (
                <a key={f} href={`/api/reports/export?month=${month}&format=${f}`} download className={cn("flex items-center gap-2 px-5 text-[14px] font-semibold", f === "xlsx" ? "bg-forest-700 text-paper hover:bg-forest-800" : "bg-paper text-forest-800 hover:bg-sand-50")}>
                  <IconArrowDown className="size-4" />
                  {f === "xlsx" ? "Excel" : "PDF"}
                </a>
              ))}
            </div>
          )}
        </div>
      </header>

      {!any ? (
        <section className="paper-edge rise bg-paper px-6 py-14 text-center [--i:1]">
          <h2 className="font-display text-[26px] text-ink">Nothing to report yet</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-ink-2">
            {r.mine ? "Once you're on a ticket or log a trip, your month adds up here." : "Once tickets and trips are logged, the month adds up here."}
          </p>
          {canExport && (
            <Link href="/tickets/new" className="mt-6 inline-flex h-11 items-center bg-forest-700 px-5 text-[14px] font-semibold text-paper hover:bg-forest-800">
              Log a ticket
            </Link>
          )}
        </section>
      ) : (
        <>
          <section aria-label={r.monthLabel} className="paper-edge rise grid grid-cols-2 gap-px bg-sand-300/70 [--i:1] sm:grid-cols-4 2xl:grid-cols-7">
            <Kpi label="Logged" value={String(now.logged)} before={vs(String(before.logged))} />
            <Kpi label="Closed" value={String(now.closed)} before={vs(String(before.closed))} />
            <Kpi label="SLAs met" value={pct(now.sla)} before={vs(pct(before.sla))} tone={now.sla !== null && now.sla < SLA_TARGET ? "text-risk" : undefined} />
            <Kpi label="Time to start" value={took(now.startMin)} before={vs(took(before.startMin))} />
            <Kpi label="Time to close" value={took(now.closeMin)} before={vs(took(before.closeMin))} />
            <Kpi label="Client rating" value={now.rating === null ? "—" : now.rating.toFixed(1)} before={now.rating === null ? "No ratings this month" : `Out of 5, from ${plural(now.ratings, "sign-off")}`} />
            <Kpi label="Kilometres" value={grouped(Math.round(now.km))} before={vs(grouped(Math.round(before.km)))} className="max-sm:col-span-2 sm:col-span-2 2xl:col-span-1" />
          </section>
          <p className="-mt-3 text-[13px] text-ink-3">Times are the typical ticket: half were quicker, half took longer. Waiting on third parties isn&apos;t counted in time to close.</p>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
            <Card index={2} title="Tickets closed" subtitle="Six months. Pick a month to open it.">
              <MonthBars month={month} tip={tip} max={Math.max(1, ...r.months.map((m) => m.closed))} bars={r.months.map((m) => ({ month: m.month, value: m.closed, label: String(m.closed) }))} />
            </Card>
            <Card index={3} title="SLAs met" subtitle={`Of the tickets closed. The dashed line is the ${SLA_TARGET}% target.`}>
              <MonthBars month={month} tip={tip} max={100} target={SLA_TARGET} bars={r.months.map((m) => ({ month: m.month, value: m.sla, label: m.sla === null ? "no SLAs to count" : `${m.sla}%` }))} />
            </Card>
          </div>

          <Card index={4} title="Clients" subtitle="Tickets and kilometres for each client.">
            <Breakdown what="Client" rows={r.clients} name={(k) => k} none={`No tickets or trips in ${r.monthLabel}.`} />
          </Card>

          {!r.mine && (
            <Card index={5} title="People" subtitle="A ticket counts for everyone on it.">
              <Breakdown
                what="Person"
                rows={r.people}
                none={`Nobody had a ticket or a trip in ${r.monthLabel}.`}
                name={(id) => (
                  <span className="flex items-center gap-3">
                    <span className="size-7 shrink-0 bg-sand-200">
                      <Avatar id={id} size={28} />
                    </span>
                    {r.names[id]}
                  </span>
                )}
              />
            </Card>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
              <Card index={6} title="Desks">
                <Breakdown
                  what="Desk"
                  rows={r.desks}
                  none=""
                  name={(d) => (
                    <span className="flex items-center gap-2.5">
                      <span className="size-2.5" style={{ background: deskMeta[d as ReportDesk].color }} />
                      {DESK_LABEL[d as ReportDesk]}
                    </span>
                  )}
                />
              </Card>
              <Card index={7} title="Priorities">
                <Breakdown what="Priority" rows={r.priorities} name={(p) => PRIORITY_LABEL[p] ?? p} none="" />
              </Card>
              <Card index={8} title="Categories">
                <Breakdown what="Category" rows={r.categories} name={(k) => k} none={`No tickets in ${r.monthLabel}.`} />
              </Card>
            </div>
            <Card index={9} title="Missed SLAs" subtitle="Closed after they were due, latest first.">
              {r.missed.length === 0 ? (
                <p className="flex items-center gap-2 text-[14px] text-ink-2">
                  {now.sla !== null && <IconCheck size={16} className="text-forest-700" />}
                  {now.sla === null ? `No tickets closed in ${r.monthLabel}.` : "None. Every closed ticket met its SLA."}
                </p>
              ) : (
                <>
                  <MissedList rows={r.missed.slice(0, 10)} />
                  {r.missed.length > 10 && (
                    <details className="group mt-4">
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[14px] font-semibold text-forest-800 group-open:mb-4 [&::-webkit-details-marker]:hidden">
                        <IconChevronRight className="size-4 transition-transform group-open:rotate-90" />
                        {`The other ${r.missed.length - 10}`}
                      </summary>
                      <MissedList rows={r.missed.slice(10)} />
                    </details>
                  )}
                </>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
