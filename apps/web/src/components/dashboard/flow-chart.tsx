"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { useLive } from "@/components/live/live-data";
import { deskMeta } from "@/lib/mock-data";
import { byDay, DESKS } from "@/lib/ticket-stats";
import { IconColumns, IconReports, IconTable } from "@/components/icons";
import { GlassCard, GlassIcon, GlassSegmented, GlassTip, HUE } from "./glass";

const PLOT = 210; // px
const GAP = 2; // px surface gap between stacked segments

export function FlowChart({ index = 0 }: { index?: number }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [active, setActive] = useState<number | null>(null);

  const { tickets, nowMs } = useLive();
  const flow = byDay(tickets, nowMs).map((d) => ({ ...d, ...d.opened }));
  const most = Math.max(...flow.map((d) => d.support + d.field + d.dev));
  const STEP = Math.max(1, Math.ceil(most / 5));
  const MAX = STEP * 5;
  const TICKS = [0, 1, 2, 3, 4, 5].map((t) => t * STEP);

  const totals = DESKS.map((d) => flow.reduce((s, day) => s + day[d], 0));
  const last = flow.length - 1;

  const toggle = (
    <GlassSegmented
      label="View as"
      value={view}
      onChange={setView}
      options={[
        { value: "chart", label: "Chart", icon: <IconColumns size={15} /> },
        { value: "table", label: "Table", icon: <IconTable size={15} /> },
      ]}
    />
  );

  return (
    <GlassCard
      id="flow"
      title="Ticket flow"
      subtitle="Opened each day, by desk · last 14 days"
      action={toggle}
      index={index}
      icon={
        <GlassIcon hue={HUE.harbour} size={36}>
          <IconReports size={18} />
        </GlassIcon>
      }
    >
      {/* Legend: always present for 2+ series */}
      <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
        {DESKS.map((d, i) => (
          <li key={d} className="inline-flex items-center gap-2 text-ink-2">
            <span className="size-2.5 rounded-full" style={{ background: deskMeta[d].color }} aria-hidden="true" />
            {deskMeta[d].label}
            <span className="font-semibold text-ink">{totals[i]}</span>
          </li>
        ))}
      </ul>

      {view === "chart" ? (
        <div className="relative" style={{ height: PLOT + 30 }}>
          {/* Grid + y ticks */}
          {TICKS.map((t) => (
            <div key={t} className="absolute right-0 left-0 flex translate-y-1/2 items-center" style={{ bottom: 30 + (t / MAX) * PLOT }}>
              <span className="code-tag w-7 -translate-y-px text-right text-[10px] text-ink-3">{t}</span>
              <span className={cn("ml-2 h-px flex-1", t === 0 ? "bg-[rgb(16_36_31/0.18)]" : "border-t border-dashed border-[rgb(16_36_31/0.08)] bg-transparent")} />
            </div>
          ))}

          {/* Columns */}
          <div className="absolute top-0 right-0 left-9 flex" style={{ bottom: 30 }} onPointerLeave={() => setActive(null)}>
            {flow.map((day, i) => {
              const total = DESKS.reduce((s, d) => s + day[d], 0);
              const segments = DESKS.filter((d) => day[d] > 0);
              const dim = active !== null && active !== i;
              return (
                <div
                  key={day.date}
                  tabIndex={0}
                  role="img"
                  aria-label={`${day.day} ${day.date}: ${total} tickets. ${DESKS.map((d) => `${deskMeta[d].label} ${day[d]}`).join(", ")}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className={cn("group relative flex flex-1 flex-col items-center justify-end rounded-t-lg outline-none", day.weekend && "bg-[rgb(16_36_31/0.03)]")}
                >
                  {i === last && (
                    <span className="code-tag mb-1.5 text-[11px] font-semibold text-ink" aria-hidden="true">
                      {total}
                    </span>
                  )}
                  <div className={cn("flex w-[min(22px,56%)] flex-col-reverse overflow-hidden rounded-t-[7px] rounded-b-[3px] transition-opacity duration-200", dim && "opacity-40")}>
                    {segments.map((d, k) => {
                      const gap = k > 0 ? GAP : 0;
                      const h = Math.max(1, (day[d] / MAX) * PLOT - gap);
                      return (
                        <span
                          key={d}
                          className="grow-up block w-full"
                          style={{ height: h, marginTop: gap, background: deskMeta[d].color, "--i": i } as React.CSSProperties}
                        />
                      );
                    })}
                  </div>
                  <span className="pointer-events-none absolute inset-x-1 -bottom-[3px] h-[3px] rounded-full bg-forest-700 opacity-0 transition group-focus-visible:opacity-100" />
                </div>
              );
            })}

            {active !== null && (
              <GlassTip
                className="top-0"
                style={
                  // Sit beside the hovered column, on whichever side has room
                  active < flow.length / 2
                    ? { left: `${((active + 1) / flow.length) * 100}%`, transform: "translateX(6px)" }
                    : { left: `${(active / flow.length) * 100}%`, transform: "translateX(calc(-100% - 6px))" }
                }
              >
                <p className="mb-1.5 flex items-baseline justify-between gap-4">
                  <span className="text-[15px] font-semibold text-paper">
                    {DESKS.reduce((s, d) => s + flow[active][d], 0)} <span className="text-[12px] font-normal text-on-dark-2">tickets</span>
                  </span>
                  <span className="code-tag text-[10px] whitespace-nowrap text-on-dark-3">
                    {flow[active].day} {flow[active].date}
                  </span>
                </p>
                <ul className="space-y-1">
                  {[...DESKS].reverse().map((d) => (
                    <li key={d} className="flex items-center gap-2">
                      <span className="h-[3px] w-3 rounded-full" style={{ background: deskMeta[d].color }} />
                      <span className="w-5 font-semibold text-paper tabular-nums">{flow[active][d]}</span>
                      <span className="text-on-dark-2">{deskMeta[d].label}</span>
                    </li>
                  ))}
                </ul>
              </GlassTip>
            )}
          </div>

          {/* X axis */}
          <div className="absolute right-0 bottom-0 left-9 flex h-[26px] items-end">
            {flow.map((day, i) => (
              <span
                key={day.date}
                className={cn(
                  "flex-1 text-center text-[10.5px] leading-tight",
                  i === last ? "font-semibold text-ink" : "text-ink-3",
                  i % 2 === 1 && i !== last && "max-sm:invisible",
                )}
              >
                {i === last ? "Today" : day.day.slice(0, 1)}
                <span className="code-tag block text-[9px] font-normal text-ink-3">{day.date.split(" ")[0]}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass-inset max-h-[260px] overflow-auto rounded-2xl">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Tickets opened per day by desk, last 14 days</caption>
            <thead className="sticky top-0 bg-paper/95 text-xs text-ink-2 backdrop-blur">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Day
                </th>
                {DESKS.map((d) => (
                  <th key={d} scope="col" className="px-3 py-2 text-right font-semibold">
                    {deskMeta[d].label}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...flow].reverse().map((day) => (
                <tr key={day.date} className="border-t border-[rgb(16_36_31/0.06)]">
                  <th scope="row" className="px-3 py-2 font-medium text-ink">
                    {day.day} {day.date}
                  </th>
                  {DESKS.map((d) => (
                    <td key={d} className="px-3 py-2 text-right text-ink-2">
                      {day[d]}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold text-ink">{DESKS.reduce((s, d) => s + day[d], 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GlassCard>
  );
}
