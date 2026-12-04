"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useLive } from "@/components/live/live-data";
import { Avatar, DeskSwatch, StatusChip } from "@/components/ui/primitives";
import { closedSince, monthStart, openTickets } from "@/lib/ticket-stats";

const TEAMS = {
  technicians: { title: "Techni", accent: "cians.", match: /technician|field/i, blurb: "Who's on which job, from their tickets. Never GPS.", none: "No technicians yet", hint: "People with a technician or field job title show up here." },
  developers: { title: "Devel", accent: "opers.", match: /develop|programmer|software/i, blurb: "What each person is working on, from their tickets.", none: "No developers yet", hint: "People with a developer or software job title show up here." },
};

/** The people whose job title fits, with their open tickets and what they've closed this month. */
export function TeamLive({ team }: { team: keyof typeof TEAMS }) {
  const { people, tickets, nowMs } = useLive();
  const t = TEAMS[team];
  const open = openTickets(tickets);
  const closed = closedSince(tickets, monthStart(nowMs));
  const members = Object.values(people)
    .filter((p) => t.match.test(p.role))
    .toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">People</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          {t.title}
          <span className="display-italic text-forest-700">{t.accent}</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">{t.blurb}</p>
      </header>
      {members.length === 0 && (
        <section className="paper-edge rise bg-paper p-8 [--i:1]">
          <p className="text-[16px] font-semibold text-ink">{t.none}</p>
          <p className="mt-1 text-[14px] text-ink-2">{t.hint} Admins set job titles in Administration.</p>
        </section>
      )}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {members.map((p, i) => {
          const mine = open.filter((x) => x.team?.includes(p.id)).toSorted((a, b) => (a.slaMinutesLeft ?? Infinity) - (b.slaMinutesLeft ?? Infinity));
          return (
            <li key={p.id} className="paper-edge rise bg-paper" style={{ "--i": i + 1 } as CSSProperties}>
              <header className="flex items-center gap-3 border-b border-sand-300/70 p-4">
                <Avatar id={p.id} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink">{p.name}</span>
                  <span className="block truncate text-[12.5px] text-ink-3">{p.role}</span>
                </span>
                <span className="code-tag text-right text-[11px] text-ink-3">
                  {mine.length} open
                  <br />
                  {closed.filter((x) => x.team?.includes(p.id)).length} closed this month
                </span>
              </header>
              <ul className="space-y-2.5 p-4">
                {mine.length === 0 && <li className="text-[13px] text-ink-3">Nothing open.</li>}
                {mine.slice(0, 4).map((x) => (
                  <li key={x.id} className="flex items-center gap-2 text-[13px]">
                    <DeskSwatch desk={x.desk} />
                    <Link href={`/tickets?ticket=${x.code}`} className="min-w-0 flex-1 truncate text-ink hover:underline">
                      {x.title}
                    </Link>
                    <StatusChip status={x.status} />
                  </li>
                ))}
                {mine.length > 4 && <li className="text-xs text-ink-3">and {mine.length - 4} more</li>}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
