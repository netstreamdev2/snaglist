"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useLive } from "@/components/live/live-data";
import { deskMeta } from "@/lib/mock-data";
import { byDay, closedSince, DESKS, monthStart, openTickets, slaRate } from "@/lib/ticket-stats";
import { IconAlert, IconArrowRight, IconTimer } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Avatar } from "@/components/ui/primitives";

/* ─────────────────────────────────────────────────────────────
   Management: how the business is doing this month, in one page.
   Counted from the real tickets; bars grow in, numbers roll.
   ───────────────────────────────────────────────────────────── */

const TARGET = 90;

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

export function Management({ orgName, km }: { orgName: string; km: number }) {
  const { tickets, people, nowMs } = useLive();
  const start = monthStart(nowMs);
  const open = openTickets(tickets);
  const closed = closedSince(tickets, start);
  const metAll = slaRate(closed);

  const desks = DESKS.map((desk) => {
    const done = closed.filter((t) => t.desk === desk);
    return { desk, rate: slaRate(done), n: done.length, open: open.filter((t) => t.desk === desk).length };
  });

  const days = byDay(tickets, nowMs, 42);
  const weeks = Array.from({ length: 6 }, (_, i) => {
    const w = days.slice(i * 7, i * 7 + 7);
    return {
      label: i === 5 ? "Last 7 days" : `${5 - i} wk before`,
      opened: w.reduce((s, d) => s + d.opened.support + d.opened.field + d.opened.dev, 0),
      closed: w.reduce((s, d) => s + d.closed, 0),
    };
  });
  const peakWeek = Math.max(1, ...weeks.flatMap((w) => [w.opened, w.closed]));

  const clients = [...new Set(open.map((t) => t.client).filter((c): c is string => Boolean(c)))]
    .map((name) => ({ name, open: open.filter((t) => t.client === name).length, late: open.filter((t) => t.client === name && (t.slaMinutesLeft ?? 0) < 0).length }))
    .toSorted((a, b) => b.late - a.late || b.open - a.open)
    .slice(0, 8);
  const peakClient = Math.max(1, ...clients.map((c) => c.open));

  const load = Object.values(people)
    .map((p) => ({ p, open: open.filter((t) => t.team?.includes(p.id)).length, closed: closed.filter((t) => t.team?.includes(p.id)).length }))
    .toSorted((a, b) => b.open - a.open || b.closed - a.closed || a.p.name.localeCompare(b.p.name));
  const peakLoad = Math.max(1, ...load.map((l) => l.open));

  const decisions = [
    { icon: <IconAlert size={16} />, tone: "text-breach", n: open.filter((t) => (t.slaMinutesLeft ?? 0) < 0).length, text: "over SLA" },
    { icon: <IconTimer size={16} />, tone: "text-risk", n: open.filter((t) => !t.team?.length).length, text: "with no one assigned" },
    { icon: <IconTimer size={16} />, tone: "text-ink-2", n: open.filter((t) => t.status === "third_party").length, text: "waiting on a third party" },
    { icon: <IconTimer size={16} />, tone: "text-ink-2", n: open.filter((t) => t.status === "waiting").length, text: "waiting on the client" },
  ].filter((d) => d.n > 0);

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">Organisation</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Manage<span className="display-italic text-forest-700">ment.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">How {orgName} is doing this month: service, clients, people and the road.</p>
      </header>

      <section aria-label="This month" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="SLAs met" value={metAll === null ? "—" : `${metAll}%`} note={`Target ${TARGET}%`} tone={metAll === null ? undefined : metAll >= TARGET ? "text-forest-700" : "text-risk"} />
        <Kpi label="Open tickets" value={String(open.length)} note="Across all desks" />
        <Kpi label="Closed" value={String(closed.length)} note="This month" />
        <Kpi label="Kilometres" value={String(Math.round(km))} note="Logged trips this month" />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card index={2} title="SLAs met, by desk" subtitle={`Closed tickets this month. The line is the ${TARGET}% target.`}>
          <ul className="space-y-5">
            {desks.map((d, i) => (
              <li key={d.desk}>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <span className="size-2.5" style={{ background: deskMeta[d.desk].color }} />
                    {deskMeta[d.desk].label}
                  </span>
                  <span className="code-tag text-[12px]">
                    <span className={cn("font-semibold", d.rate === null ? "text-ink-3" : d.rate >= TARGET ? "text-forest-700" : "text-risk")}>{d.rate === null ? "—" : `${d.rate}%`}</span>
                    <span className="text-ink-3">
                      {" "}
                      · {d.n} closed · {d.open} open
                    </span>
                  </span>
                </div>
                <div className="relative h-3 bg-sand-200">
                  <div className="grow-right h-full" style={{ width: `${d.rate ?? 0}%`, background: deskMeta[d.desk].color, "--i": i } as CSSProperties} />
                  <span aria-hidden="true" className="absolute -top-1 -bottom-1 w-[2px] bg-ink" style={{ left: `${TARGET}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card index={3} title="Opened and closed, by week" subtitle="Closing more than you open keeps the queue shrinking.">
          <div className="flex h-44 items-end gap-3 border-b border-sand-300" role="img" aria-label={weeks.map((w) => `${w.label}: ${w.opened} opened, ${w.closed} closed`).join("; ")}>
            {weeks.map((w, i) => (
              <div key={w.label} className="flex h-full flex-1 items-end justify-center gap-1">
                <span className="grow-up w-1/2 bg-sand-400" style={{ height: `${(w.opened / peakWeek) * 100}%`, "--i": i * 2 } as CSSProperties} title={`${w.opened} opened`} />
                <span className="grow-up w-1/2 bg-forest-700" style={{ height: `${(w.closed / peakWeek) * 100}%`, "--i": i * 2 + 1 } as CSSProperties} title={`${w.closed} closed`} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3">
            {weeks.map((w) => (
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

        <Card index={4} title="Clients with open work" subtitle="Anything past its SLA first.">
          {clients.length === 0 && <p className="text-[13.5px] text-ink-3">No client has an open ticket.</p>}
          <ul className="space-y-3">
            {clients.map((c, i) => (
              <li key={c.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px] items-center gap-3 text-[13px]">
                <span className="truncate font-medium text-ink">{c.name}</span>
                <span className="h-2.5 bg-sand-200">
                  <span className={cn("grow-right block h-full", c.late ? "bg-breach" : "bg-forest-700")} style={{ width: `${(c.open / peakClient) * 100}%`, "--i": i } as CSSProperties} />
                </span>
                <span className="code-tag text-right text-[11px] text-ink-3">
                  {c.open} open{c.late ? ` · ${c.late} late` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card index={5} title="Team load" subtitle="Open tickets now, and closed this month.">
          <ul className="space-y-3">
            {load.map((l, i) => (
              <li key={l.p.id} className="grid grid-cols-[28px_84px_minmax(0,1fr)_150px] items-center gap-3 text-[13px]">
                <Avatar id={l.p.id} size={28} />
                <span className="truncate font-medium text-ink">{l.p.name.split(" ")[0]}</span>
                <span className="h-2.5 bg-sand-200">
                  <span className="grow-right block h-full bg-forest-700" style={{ width: `${(l.open / peakLoad) * 100}%`, "--i": i } as CSSProperties} />
                </span>
                <span className="code-tag text-right text-[11px] whitespace-nowrap text-ink-3">
                  {l.open} open · {l.closed} closed
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card index={6} title="Needs a decision" subtitle="Open tickets worth a look." className="xl:col-span-2">
          {decisions.length === 0 && <p className="text-[13.5px] text-ink-3">Nothing needs you right now.</p>}
          <ul className="grid gap-2.5 md:grid-cols-2">
            {decisions.map((d) => (
              <li key={d.text}>
                <Link href="/tickets" className="group flex items-center gap-3 border border-sand-300 p-3 transition hover:border-forest-700">
                  <span className={d.tone}>{d.icon}</span>
                  <span className="flex-1 text-[13.5px] text-ink">
                    {d.n} {d.n === 1 ? "ticket" : "tickets"} {d.text}
                  </span>
                  <IconArrowRight size={15} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-forest-700" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
