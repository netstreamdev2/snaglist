"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useLive } from "@/components/live/live-data";
import { kitFor } from "@/lib/kits";
import { openTickets } from "@/lib/ticket-stats";
import { IconArrowRight, IconPeople } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { GlassCard, GlassIcon, HUE } from "./glass";

/**
 * Who's carrying what right now: each person in their own kit, with their
 * open tickets as a bar in that kit, what they're doing, and anything near
 * breaching. From tickets only: never where anyone is.
 */
export function TeamNow({ index = 0 }: { index?: number }) {
  const { tickets, people } = useLive();
  const open = openTickets(tickets);
  const rows = Object.values(people)
    .map((p) => {
      const on = open.filter((t) => (t.team?.length ? t.team : [t.assignee]).includes(p.id));
      const hot = on.filter((t) => t.pausedAtMs === undefined && t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft <= t.slaTotal / 4).length;
      const doing = on.some((t) => t.status === "on_site") ? "On site" : on.some((t) => t.status === "en_route") ? "On the way" : on.length ? null : "Free";
      return { p, n: on.length, hot, doing };
    })
    .toSorted((a, b) => b.n - a.n || a.p.name.localeCompare(b.p.name));
  const shown = rows.slice(0, 6);
  const max = Math.max(1, ...shown.map((r) => r.n));

  return (
    <GlassCard
      id="team"
      title="Team now"
      subtitle={`${rows.filter((r) => r.n > 0).length} of ${rows.length} on open tickets`}
      index={index}
      icon={
        <GlassIcon hue={HUE.violet} size={36}>
          <IconPeople size={18} />
        </GlassIcon>
      }
      action={
        <Link href="/people" className="inline-flex items-center gap-1 text-[13px] font-semibold text-forest-700 hover:underline">
          Everyone <IconArrowRight size={15} />
        </Link>
      }
    >
      {shown.length === 0 && <p className="text-[13.5px] text-ink-3">No one in the workspace yet.</p>}
      <ul className="space-y-2.5">
        {shown.map(({ p, n, hot, doing }, i) => {
          const kit = kitFor(p.id);
          return (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar id={p.id} size={34} />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold text-ink">{p.name}</span>
                  <span className="code-tag shrink-0 text-[11px] text-ink-2">
                    {n} open{hot ? <span className="ml-1.5 font-semibold text-breach">· {hot} hot</span> : null}
                  </span>
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[rgb(16_36_31/0.06)]">
                    {n > 0 && <span className="grow-right absolute inset-y-0 left-0 rounded-full" style={{ width: `${(n / max) * 100}%`, background: `linear-gradient(90deg, ${kit.away}, ${kit.bg})`, "--i": i } as CSSProperties} />}
                  </span>
                  <span className="w-[74px] shrink-0 truncate text-right text-[11px] text-ink-3">{doing ?? p.role ?? ""}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}
