"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { deskMeta, isClosed, type Desk, type Ticket } from "@/lib/mock-data";
import { useLive } from "@/components/live/live-data";
import { IconFilter } from "@/components/icons";
import { TicketCard } from "@/components/ticket-card";
import { Card } from "./card";

type Filter = "you" | "all" | Desk;

export function Queue({ index = 0 }: { index?: number }) {
  const [filter, setFilter] = useState<Filter>("you");
  const { tickets } = useLive();

  const open = tickets.filter((t) => !isClosed(t.status));
  const tabs: { key: Filter; label: string; count: number; color?: string }[] = [
    { key: "you", label: "Needs you", count: open.filter((t) => t.needsYou).length },
    { key: "all", label: "All open", count: open.length },
    ...(["support", "field", "dev"] as Desk[]).map((d) => ({
      key: d,
      label: deskMeta[d].label,
      count: open.filter((t) => t.desk === d).length,
      color: deskMeta[d].color,
    })),
  ];

  const bySla = (a: Ticket, b: Ticket) =>
    (a.slaMinutesLeft ?? Infinity) - (b.slaMinutesLeft ?? Infinity) || a.priority - b.priority;
  const shown = (
    filter === "you" ? open.filter((t) => t.needsYou) : filter === "all" ? open : open.filter((t) => t.desk === filter)
  ).toSorted(bySla);

  return (
    <Card
      id="queue"
      title="Your tickets"
      subtitle="Sorted by SLA, then priority"
      index={index}
      action={
        <button
          type="button"
          className="hidden h-9 items-center gap-1.5 border border-sand-300 px-3 text-xs font-medium text-ink-2 transition hover:border-forest-700 hover:text-ink sm:flex"
        >
          <IconFilter size={15} />
          Filters
        </button>
      }
    >
      {/* Underline tabs: the active one gets a forest bar, never a pill */}
      <div role="group" aria-label="Show" className="no-scrollbar -mx-5 -mt-1 mb-5 flex overflow-x-auto border-b border-sand-300 px-5 sm:-mx-6 sm:px-6">
        {tabs.map((t) => {
          const active = filter === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              aria-pressed={active}
              className={cn(
                "relative flex h-10 shrink-0 items-center gap-2 px-3 text-[13px] font-medium transition-colors first:pl-0",
                active ? "text-ink" : "text-ink-3 hover:text-ink",
              )}
            >
              {t.color && <span className="size-2" style={{ background: t.color }} aria-hidden="true" />}
              {t.label}
              <span className={cn("code-tag text-[10px]", active ? "text-forest-700" : "text-ink-3")}>{t.count}</span>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-3 bottom-[-1px] left-3 h-[2px] origin-left bg-forest-700 transition-transform duration-300",
                  active ? "scale-x-100" : "scale-x-0",
                )}
                style={t.key === "you" ? { left: 0 } : undefined}
              />
            </button>
          );
        })}
      </div>

      {/* A list, not a grid: one ticket per row, most urgent first */}
      {shown.length === 0 && <p className="py-3 text-[14px] text-ink-3">{filter === "you" ? "Nothing needs you right now." : "No open tickets here."}</p>}
      <ol key={filter} className="flex flex-col gap-2.5">
        {shown.map((t, i) => (
          <li key={t.id}>
            <TicketCard ticket={t} layout="row" className="rise" style={{ "--i": i } as React.CSSProperties} />
          </li>
        ))}
      </ol>
    </Card>
  );
}
