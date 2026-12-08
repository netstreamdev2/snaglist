"use client";

import type { CSSProperties, ReactNode } from "react";
import { useLive } from "@/components/live/live-data";
import { formatDuration } from "@/lib/datetime";
import { atRisk, byDay, closedSince, openTickets, slaRate } from "@/lib/ticket-stats";
import { IconAlert, IconCheck, IconHardHat, IconTicket, IconTimer } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { GlassIcon, HUE } from "./glass";
import { Sparkline } from "./sparkline";

/** A headline figure on glass, in its own hue: glass icon, label, a rolling number, and its detail. */
function Tile({ label, icon, hue, value, children, alert, index }: { label: string; icon: ReactNode; hue: string; value: number; children: ReactNode; alert?: boolean; index: number }) {
  return (
    <article className="glass rise flex flex-col overflow-hidden p-4 sm:p-5" style={{ "--i": index } as CSSProperties}>
      {/* The tile's hue, as a faint light in its corner */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 -z-10 size-44 rounded-full opacity-60" style={{ background: `radial-gradient(closest-side, color-mix(in oklab, ${hue} 26%, transparent), transparent)` }} />
      <div className="flex items-start justify-between gap-3">
        <GlassIcon hue={hue} size={40}>
          {icon}
        </GlassIcon>
        {alert && (
          <span className="relative mt-1 flex size-2.5" aria-hidden="true">
            <span className="absolute inset-0 animate-ping rounded-full" style={{ background: hue, opacity: 0.45 }} />
            <span className="relative size-2.5 rounded-full" style={{ background: hue }} />
          </span>
        )}
      </div>
      <h3 className="mt-4 text-[12.5px] font-medium text-ink-2">{label}</h3>
      <p className="mt-1 text-[34px] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-[38px]">
        <Odometer value={String(value)} />
      </p>
      <div className="mt-auto pt-4">{children}</div>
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
    { label: "out now", value: out, color: HUE.ochre },
    { label: "waiting", value: waiting, color: "#dcb26b" },
    { label: "to do", value: jobs.length - out - waiting, color: "rgb(16 36 31 / 0.18)" },
  ];
  const met = slaRate(closedSince(tickets, nowMs - 7 * 86_400_000));

  return (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 @4xl/main:grid-cols-4">
      <Tile label="Open tickets" icon={<IconTicket size={20} />} hue={HUE.harbour} value={open.length} index={2}>
        <Sparkline values={opened} labels={labels} unit=" opened" hue={HUE.harbour} ariaLabel="Tickets opened each day over the last 14 days" />
        <p className="mt-2 text-xs text-ink-3">{week(opened)} opened in the last 7 days</p>
      </Tile>

      <Tile label="SLAs at risk" icon={<IconTimer size={20} />} hue={HUE.brick} value={risk.length} alert={risk.length > 0} index={3}>
        {next ? (
          <div className="space-y-1.5">
            <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#8a3f06]">
              <IconAlert size={15} />
              {next.slaMinutesLeft! < 0 ? "Breached" : "Next breach in"} <span className="code-tag rounded-md bg-[#fbe9df] px-1.5 py-0.5 text-[11px]">{formatDuration(Math.abs(next.slaMinutesLeft!))}</span>
            </p>
            <p className="line-clamp-2 text-xs leading-relaxed text-ink-3">{[next.code, next.client].filter(Boolean).join(" · ")}</p>
          </div>
        ) : (
          <p className="text-xs text-ink-3">Every open ticket is on track.</p>
        )}
      </Tile>

      <Tile label="Open field jobs" icon={<IconHardHat size={20} />} hue={HUE.ochre} value={jobs.length} index={4}>
        <div className="flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full bg-[rgb(16_36_31/0.06)]" role="img" aria-label={fieldParts.map((p) => `${p.value} ${p.label}`).join(", ")}>
          {fieldParts.map((p, i) => p.value > 0 && <span key={p.label} className="grow-right h-full rounded-full" style={{ flexGrow: p.value, background: p.color, "--i": i } as CSSProperties} />)}
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
          {fieldParts.map((p) => (
            <li key={p.label} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
              <span className="font-semibold text-ink-2">{p.value}</span> {p.label}
            </li>
          ))}
        </ul>
      </Tile>

      <Tile label="Closed, last 7 days" icon={<IconCheck size={20} />} hue={HUE.teal} value={week(closed)} index={5}>
        <Sparkline values={closed} labels={labels} unit=" closed" hue={HUE.teal} ariaLabel="Tickets closed each day over the last 14 days" />
        <p className="mt-2 text-xs text-ink-3">{met === null ? "No SLA results yet" : `${met}% met their SLA`}</p>
      </Tile>
    </section>
  );
}
