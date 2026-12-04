"use client";

import { useLive } from "@/components/live/live-data";
import { IconTimer } from "@/components/icons";
import { atRisk, longDay, openTickets } from "@/lib/ticket-stats";

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function TodayDate() {
  const { nowMs } = useLive();
  return <p className="eyebrow mb-3 text-ink-3">{longDay(nowMs)}</p>;
}

export function TodaySummary() {
  const { tickets } = useLive();
  const mine = openTickets(tickets).filter((t) => t.needsYou).length;
  const risk = atRisk(tickets).length;
  return (
    <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-2">
      <span className="font-semibold text-ink">{mine ? `${n(mine, "open ticket")} with you.` : "Nothing is with you right now."}</span> {risk ? `${n(risk, "SLA needs", "SLAs need")} attention.` : "No SLAs are at risk."}
    </p>
  );
}

/** Today's brief: plain facts counted from the tickets. A dark card with a hairline under its header. */
export function TodayBrief() {
  const { tickets } = useLive();
  const open = openTickets(tickets);
  const next = atRisk(tickets)[0];
  const unassigned = open.filter((t) => !t.team?.length).length;
  const waiting = open.filter((t) => t.status === "waiting" || t.status === "third_party").length;
  const facts = [
    next ? `${next.code}${next.client ? ` for ${next.client}` : ""} ${next.slaMinutesLeft! < 0 ? "has breached its SLA" : "is closest to breaching"}.` : "",
    unassigned ? `${n(unassigned, "ticket has", "tickets have")} no one on ${unassigned === 1 ? "it" : "them"} yet.` : "",
    waiting ? `${n(waiting, "ticket is", "tickets are")} waiting on someone else.` : "",
  ].filter(Boolean);
  return (
    <aside className="drop-shadow-[0_18px_28px_rgb(10_33_28/0.28)]" aria-labelledby="brief-title">
      <div className="grain-dark overflow-hidden bg-forest-900 text-on-dark">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(70%_120%_at_100%_0%,rgb(37_93_80/0.95),transparent_70%)]" />
        <div className="flex h-[52px] items-center gap-3 border-b border-on-dark/10 px-5">
          <IconTimer size={18} className="text-sand-400" />
          <p id="brief-title" className="flex-1 text-[13px] font-semibold text-paper">
            Today&rsquo;s brief
          </p>
          <span className="print-label text-on-dark-3">{open.length} open</span>
        </div>
        <p className="px-5 pt-4 pb-5 text-[14px] leading-relaxed text-on-dark">{facts.length ? facts.join(" ") : open.length ? "Everything open is assigned and on track." : "No open tickets. Log one when the first call comes in."}</p>
      </div>
    </aside>
  );
}
