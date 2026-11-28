import Link from "next/link";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { devItems } from "@/lib/dev-board";
import { deskMeta, isClosed, people, tickets, type Desk } from "@/lib/mock-data";
import { assets, clients, assetsOf, sitesOf, slaMetRate, ticketsOf } from "@/lib/places";
import { developers, technicians } from "@/lib/team";
import { IconAlert, IconArrowRight, IconTimer } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar } from "@/components/ui/primitives";
import { warrantyExpired, TierTag } from "@/components/places/meta";

/* ─────────────────────────────────────────────────────────────
   Management: how the business is doing this month, in one page.
   Bars grow in, numbers roll. Mock numbers stand in for history
   the real tables don't have yet.
   ───────────────────────────────────────────────────────────── */

const TARGET = 90;
const WEEKS = [
  { label: "5 wk ago", opened: 41, closed: 38 },
  { label: "4 wk ago", opened: 46, closed: 44 },
  { label: "3 wk ago", opened: 39, closed: 42 },
  { label: "2 wk ago", opened: 52, closed: 47 },
  { label: "Last week", opened: 44, closed: 46 },
  { label: "This week", opened: 31, closed: 27 },
];

function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
      {note && <p className="mt-1.5 text-xs text-ink-3">{note}</p>}
    </div>
  );
}

function Card({ title, subtitle, children, index, className }: { title: string; subtitle?: string; children: React.ReactNode; index: number; className?: string }) {
  return (
    <section className={cn("paper-edge rise bg-paper", className)} style={{ "--i": index } as CSSProperties}>
      <header className="border-b border-sand-300/70 px-5 py-4">
        <h2 className="font-display text-[21px] leading-tight font-[460] text-ink">{title}</h2>
        {subtitle && <p className="mt-1 text-[13px] text-ink-3">{subtitle}</p>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Management() {
  const closed = tickets.filter((t) => t.slaResult);
  const metAll = closed.length ? Math.round((closed.filter((t) => t.slaResult?.met).length / closed.length) * 100) : 100;

  const byDesk = (["support", "field", "dev"] as Desk[]).map((d) => {
    const done = closed.filter((t) => t.desk === d);
    const rate = done.length ? Math.round((done.filter((t) => t.slaResult?.met).length / done.length) * 100) : 100;
    return { desk: d, rate, n: done.length, open: tickets.filter((t) => t.desk === d && !isClosed(t.status)).length };
  });

  const health = clients
    .map((c) => {
      const open = ticketsOf(c).filter((t) => !isClosed(t.status)).length;
      const faults = assetsOf(c.id).filter((a) => a.health === "fault").length;
      const met = slaMetRate(c);
      const score = Math.max(5, Math.min(100, (met ?? 100) - faults * 12 - open * 6));
      return { c, open, faults, met, score, sites: sitesOf(c.id).length };
    })
    .toSorted((a, b) => a.score - b.score);

  const peakWeek = Math.max(...WEEKS.flatMap((w) => [w.opened, w.closed]));
  const peakJobs = Math.max(...technicians.map((t) => t.month.jobs));
  const km = technicians.reduce((n, t) => n + t.month.km, 0);
  const expired = assets.filter((a) => warrantyExpired(a.warrantyUntil)).length;
  const failing = devItems.filter((d) => d.ci === "failing").length;
  const shipped = developers.reduce((n, d) => n + d.month.shipped, 0);

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">Organisation</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Manage<span className="display-italic text-forest-700">ment.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">How Netstream is doing this month: service, clients, people and the road.</p>
      </header>

      <section aria-label="This month" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-5 lg:divide-x [--i:1]">
        <Kpi label="SLAs met" value={`${metAll}%`} note={`Target ${TARGET}%`} tone={metAll >= TARGET ? "text-forest-700" : "text-risk"} />
        <Kpi label="Open tickets" value={String(tickets.filter((t) => !isClosed(t.status)).length)} note="Across all desks" />
        <Kpi label="First response" value="14" note="Minutes, on average" />
        <Kpi label="Road km" value={km.toLocaleString("en-GB")} note="Calculated routes" />
        <Kpi label="Shipped" value={String(shipped)} note="Dev changes released" tone="text-forest-700" />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card index={2} title="SLAs met, by desk" subtitle={`Closed tickets this month. The line is the ${TARGET}% target.`}>
          <ul className="space-y-5">
            {byDesk.map((d, i) => (
              <li key={d.desk}>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <span className="size-2.5" style={{ background: deskMeta[d.desk].color }} />
                    {deskMeta[d.desk].label}
                  </span>
                  <span className="code-tag text-[12px]">
                    <span className={cn("font-semibold", d.rate >= TARGET ? "text-forest-700" : "text-risk")}>{d.rate}%</span>
                    <span className="text-ink-3"> · {d.n} closed · {d.open} open</span>
                  </span>
                </div>
                <div className="relative h-3 bg-sand-200">
                  <div className="grow-right h-full" style={{ width: `${d.rate}%`, background: deskMeta[d.desk].color, "--i": i } as CSSProperties} />
                  <span aria-hidden="true" className="absolute -top-1 -bottom-1 w-[2px] bg-ink" style={{ left: `${TARGET}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card index={3} title="Opened and closed, by week" subtitle="Closing more than you open keeps the queue shrinking.">
          <div className="flex h-44 items-end gap-3" role="img" aria-label={WEEKS.map((w) => `${w.label}: ${w.opened} opened, ${w.closed} closed`).join("; ")}>
            {WEEKS.map((w, i) => (
              <div key={w.label} className="flex h-full flex-1 items-end justify-center gap-1">
                <span className="grow-up w-1/2 bg-sand-400" style={{ height: `${(w.opened / peakWeek) * 100}%`, "--i": i * 2 } as CSSProperties} title={`${w.opened} opened`} />
                <span className="grow-up w-1/2 bg-forest-700" style={{ height: `${(w.closed / peakWeek) * 100}%`, "--i": i * 2 + 1 } as CSSProperties} title={`${w.closed} closed`} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3">
            {WEEKS.map((w) => (
              <span key={w.label} className="flex-1 truncate text-center text-[10.5px] text-ink-3">
                {w.label}
              </span>
            ))}
          </div>
          <p className="mt-3 flex gap-4 text-xs text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 bg-sand-400" /> Opened
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 bg-forest-700" /> Closed
            </span>
          </p>
        </Card>

        <Card index={4} title="Client health" subtitle="Weakest first: open work, faults on site and SLA record." className="xl:col-span-2">
          <ul className="divide-y divide-sand-300/70">
            {health.map((h, i) => (
              <li key={h.c.id}>
                <Link href={`/clients?client=${h.c.id}`} className="group grid items-center gap-x-5 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_220px]">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="truncate text-[14px] font-semibold text-ink group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4">{h.c.name}</span>
                    <TierTag tier={h.c.tier} className="h-5 px-1 text-[9px]" />
                  </span>
                  <span className="relative h-2.5 bg-sand-200">
                    <span
                      className={cn("grow-right absolute inset-y-0 left-0", h.score >= 80 ? "bg-forest-600" : h.score >= 60 ? "bg-risk" : "bg-breach")}
                      style={{ width: `${h.score}%`, "--i": i } as CSSProperties}
                    />
                  </span>
                  <span className="code-tag text-[11px] text-ink-3 md:text-right">
                    {h.open} open · {h.faults} {h.faults === 1 ? "fault" : "faults"} · SLA {h.met === null ? "—" : `${h.met}%`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card index={5} title="Field team load" subtitle="Jobs and road kilometres this month.">
          <ul className="space-y-3">
            {technicians
              .toSorted((a, b) => b.month.jobs - a.month.jobs)
              .map((t, i) => (
                <li key={t.id} className="grid grid-cols-[28px_84px_minmax(0,1fr)_120px] items-center gap-3 text-[13px]">
                  <Avatar id={t.id} size={28} />
                  <span className="truncate font-medium text-ink">{people[t.id]?.name.split(" ")[0]}</span>
                  <span className="h-2.5 bg-sand-200">
                    <span className="grow-right block h-full bg-forest-700" style={{ width: `${(t.month.jobs / peakJobs) * 100}%`, "--i": i } as CSSProperties} />
                  </span>
                  <span className="code-tag text-right text-[11px] whitespace-nowrap text-ink-3">
                    {t.month.jobs} jobs · {t.month.km} km
                  </span>
                </li>
              ))}
          </ul>
        </Card>

        <Card index={6} title="Needs a decision" subtitle="Things worth a look before they become tickets.">
          <ul className="space-y-2.5">
            {[
              { icon: <IconAlert size={16} />, tone: "text-breach", text: `${assets.filter((a) => a.health === "fault").length} assets have faults right now`, href: "/sites" },
              { icon: <IconTimer size={16} />, tone: "text-risk", text: `${expired} assets are out of warranty`, href: "/sites" },
              { icon: <IconAlert size={16} />, tone: "text-risk", text: `${failing} pull request is failing its checks`, href: "/dev" },
              { icon: <IconTimer size={16} />, tone: "text-ink-2", text: `${tickets.filter((t) => t.status === "third_party").length} tickets are waiting on a third party`, href: "/tickets" },
            ].map((row, i) => (
              <li key={row.text} className="rise" style={{ "--i": i + 6 } as CSSProperties}>
                <Link href={row.href} className="group flex items-center gap-3 border border-sand-300 p-3 transition hover:border-forest-700">
                  <span className={row.tone}>{row.icon}</span>
                  <span className="flex-1 text-[13.5px] text-ink">{row.text}</span>
                  <IconArrowRight size={15} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-forest-700" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-3">Dev team this month: {developers.map((d) => `${people[d.id]?.name.split(" ")[0]} shipped ${d.month.shipped}`).join(" · ")}.</p>
        </Card>
      </div>
    </div>
  );
}
