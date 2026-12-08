"use client";

import Link from "next/link";
import { useLive } from "@/components/live/live-data";
import { IconArrowRight, IconHardHat } from "@/components/icons";
import { Avatar, StatusChip } from "@/components/ui/primitives";
import { openTickets } from "@/lib/ticket-stats";
import { GlassCard, GlassIcon, deskHue } from "./glass";

/** Open field jobs, the ones under way first. */
export function FieldToday({ index = 0 }: { index?: number }) {
  const { tickets, people } = useLive();
  const order = ["on_site", "en_route", "in_progress", "new", "waiting", "third_party"];
  const jobs = openTickets(tickets)
    .filter((t) => t.desk === "field")
    .toSorted((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (a.slaMinutesLeft ?? Infinity) - (b.slaMinutesLeft ?? Infinity));
  return (
    <GlassCard
      id="field"
      title="Field jobs"
      subtitle={`${jobs.length} open`}
      index={index}
      icon={
        <GlassIcon hue={deskHue.field} size={36}>
          <IconHardHat size={18} />
        </GlassIcon>
      }
      action={
        <Link href="/field" className="inline-flex items-center gap-1 text-[13px] font-semibold text-forest-700 hover:underline">
          Board <IconArrowRight size={15} />
        </Link>
      }
    >
      {jobs.length === 0 && <p className="text-[13.5px] text-ink-3">No field jobs open.</p>}
      <ul className="space-y-2">
        {jobs.slice(0, 5).map((t) => (
          <li key={t.id}>
            <Link href={`/tickets?ticket=${t.code}`} className="glass-inset group block rounded-2xl p-3">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-[13.5px] leading-snug font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{t.title}</span>
                <StatusChip status={t.status} />
              </span>
              <span className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-3">
                {t.assignee && <Avatar id={t.assignee} size={20} />}
                <span className="truncate">{[people[t.assignee]?.name.split(" ")[0] ?? "No one yet", t.client, t.site].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}
