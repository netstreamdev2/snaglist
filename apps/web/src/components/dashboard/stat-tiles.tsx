"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useLive } from "@/components/live/live-data";
import { formatDuration } from "@/lib/datetime";
import { atRisk, byDay, closedSince, openTickets, slaRate } from "@/lib/ticket-stats";
import { IconAlert, IconCheck, IconHardHat, IconTicket, IconTimer } from "@/components/icons";
import { Sparkline } from "./sparkline";

/** A stat tile: label above a hairline, the number below. */
function Tile({
  label,
  icon,
  value,
  unit,
  children,
  tone = "default",
  index,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  children: ReactNode;
  tone?: "default" | "risk";
  index: number;
}) {
  return (
    <article className="paper-edge rise" style={{ "--i": index } as React.CSSProperties}>
      <div
        className={cn("flex h-full flex-col", tone === "risk" ? "bg-[linear-gradient(170deg,#fdf3e8_0%,var(--color-paper)_60%)]" : "bg-paper")}
      >
        <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-sand-300/60 px-4 sm:px-5">
          <h3 className="eyebrow leading-snug text-ink-2">{label}</h3>
          <span className={cn("grid size-7 shrink-0 place-items-center", tone === "risk" ? "text-risk" : "text-forest-700")}>{icon}</span>
        </div>
        <div className="flex flex-1 flex-col px-4 pt-4 pb-4 sm:px-5 sm:pb-5">
          <p className="flex items-baseline gap-1.5 text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-[36px]">
            {value}
            {unit && <span className="text-base font-medium tracking-normal text-ink-3">{unit}</span>}
          </p>
          <div className="mt-auto pt-4">{children}</div>
        </div>
      </div>
    </article>
  );
}

export function StatTiles() {
  const { tickets, nowMs } = useLive();
  const days = byDay(tickets, nowMs);
  const labels = days.map((d) => `${d.day} ${d.date}`);
  const opened = days.map((d) => d.opened.support + d.opened.field + d.opened.dev);
  const closed = days.map((d) => d.closed);
  const week = (v: number[]) => v.slice(-7).reduce((s, x) => s + x, 0);
  const open = openTickets(tickets);
  const risk = atRisk(tickets);
  const next = risk[0];
  const jobs = open.filter((t) => t.desk === "field");
  const out = jobs.filter((t) => t.status === "en_route" || t.status === "on_site").length;
  const waiting = jobs.filter((t) => t.status === "waiting" || t.status === "third_party").length;
  const fieldParts = [
    { label: "out now", value: out, color: "var(--color-forest-700)" },
    { label: "waiting", value: waiting, color: "var(--color-forest-400)" },
    { label: "to do", value: jobs.length - out - waiting, color: "var(--color-sand-400)" },
  ];
  const met = slaRate(closedSince(tickets, nowMs - 7 * 86_400_000));

  return (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Tile label="Open tickets" icon={<IconTicket size={19} />} value={String(open.length)} index={1}>
        <Sparkline values={opened} labels={labels} unit=" opened" ariaLabel="Tickets opened each day over the last 14 days" />
        <p className="mt-2 text-xs text-ink-3">{week(opened)} opened in the last 7 days</p>
      </Tile>

      <Tile label="SLAs at risk" icon={<IconTimer size={19} />} value={String(risk.length)} tone={risk.length ? "risk" : "default"} index={2}>
        {next ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-[#8a3f06]">
              <IconAlert size={15} />
              {next.slaMinutesLeft! < 0 ? "Breached" : "Next breach in"} <span className="code-tag text-[11px]">{formatDuration(Math.abs(next.slaMinutesLeft!))}</span>
            </p>
            <p className="line-clamp-2 text-xs leading-relaxed text-ink-3">{[next.code, next.client].filter(Boolean).join(" · ")}</p>
          </div>
        ) : (
          <p className="text-xs text-ink-3">Every open ticket is on track.</p>
        )}
      </Tile>

      <Tile label="Open field jobs" icon={<IconHardHat size={19} />} value={String(jobs.length)} index={3}>
        <div className="flex h-2 w-full gap-[2px] bg-sand-200" role="img" aria-label={fieldParts.map((p) => `${p.value} ${p.label}`).join(", ")}>
          {fieldParts.map((p, i) => p.value > 0 && <span key={p.label} className="grow-right h-full" style={{ flexGrow: p.value, background: p.color, "--i": i } as React.CSSProperties} />)}
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
          {fieldParts.map((p) => (
            <li key={p.label} className="inline-flex items-center gap-1.5">
              <span className="size-2" style={{ background: p.color }} aria-hidden="true" />
              <span className="font-semibold text-ink-2">{p.value}</span> {p.label}
            </li>
          ))}
        </ul>
      </Tile>

      <Tile label="Closed, last 7 days" icon={<IconCheck size={19} />} value={String(week(closed))} index={4}>
        <Sparkline values={closed} labels={labels} unit=" closed" ariaLabel="Tickets closed each day over the last 14 days" />
        <p className="mt-2 text-xs text-ink-3">{met === null ? "No SLA results yet" : `${met}% met their SLA`}</p>
      </Tile>
    </section>
  );
}
