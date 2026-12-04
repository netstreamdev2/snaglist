"use client";

import type { CSSProperties } from "react";
import { useLive } from "@/components/live/live-data";
import { TicketCard } from "@/components/ticket-card";
import { isClosed } from "@/lib/mock-data";
import type { Ticket } from "@/lib/mock-data";

const WEEK = 7 * 86_400_000;

/** The dev desk's real tickets by status. Open one to move it. GitHub links come with the GitHub integration. */
export function DevLive() {
  const { tickets, nowMs } = useLive();
  const dev = tickets.filter((t) => t.desk === "dev").toSorted((a, b) => (a.slaMinutesLeft ?? Infinity) - (b.slaMinutesLeft ?? Infinity));
  const columns: { label: string; items: Ticket[] }[] = [
    { label: "New", items: dev.filter((t) => t.status === "new") },
    { label: "In progress", items: dev.filter((t) => !isClosed(t.status) && !["new", "waiting", "third_party"].includes(t.status)) },
    { label: "Waiting", items: dev.filter((t) => t.status === "waiting" || t.status === "third_party") },
    { label: "Closed this week", items: dev.filter((t) => isClosed(t.status) && (t.closedAtMs ?? 0) > nowMs - WEEK) },
  ];
  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">Desks</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Dev <span className="display-italic text-forest-700">board.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">Every ticket on the dev desk. Open one to move it along.</p>
      </header>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((c, i) => (
          <section key={c.label} aria-label={c.label} className="rise min-w-0" style={{ "--i": i + 1 } as CSSProperties}>
            <h2 className="mb-3 flex items-baseline justify-between border-b-2 border-forest-700 pb-2 text-[14px] font-semibold text-ink">
              {c.label}
              <span className="code-tag text-[11px] text-ink-3">{c.items.length}</span>
            </h2>
            <div className="grid gap-2.5">
              {c.items.length === 0 && <p className="border border-dashed border-sand-400 px-3 py-5 text-center text-[13px] text-ink-3">Nothing here</p>}
              {c.items.map((t) => (
                <TicketCard key={t.id} ticket={t} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
