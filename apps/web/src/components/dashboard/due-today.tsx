"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useLive } from "@/components/live/live-data";
import { localTime } from "@/lib/local-time";
import { openTickets } from "@/lib/ticket-stats";
import { IconArrowRight, IconCalendar } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import type { Ticket } from "@/lib/mock-data";
import { GlassCard, GlassIcon, HUE, deskHue } from "./glass";

const hm = (ms: number) => localTime(ms).slice(11, 16);
const SHOW = 7;

function Item({ t, late, index }: { t: Ticket; late?: boolean; index: number }) {
  return (
    <li className="rise" style={{ "--i": index } as CSSProperties}>
      <Link href={`/tickets?ticket=${t.code}`} className="group grid grid-cols-[44px_1fr_auto] items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-paper/70">
        <span className={cn("code-tag text-[12px] font-semibold", late ? "text-breach" : "text-ink")}>{hm(t.dueAtMs!)}</span>
        <span className="flex min-w-0 items-stretch gap-2.5">
          <span className="w-[3px] shrink-0 rounded-full" style={{ background: late ? "#b3261e" : deskHue[t.desk] }} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block truncate text-[13px] leading-snug font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{t.title}</span>
            <span className="block truncate text-[11.5px] text-ink-3">
              <span className="code-tag">{t.code}</span>
              {t.client ? ` · ${t.client}` : ""}
            </span>
          </span>
        </span>
        {t.assignee ? <Avatar id={t.assignee} size={24} /> : <span className="text-[11px] text-ink-3">No one</span>}
      </Link>
    </li>
  );
}

/** Today's SLA due times as an agenda: what's already over, a "now" line, then what's due later today. Paused clocks are left out. */
export function DueToday({ index = 0 }: { index?: number }) {
  const { tickets, nowMs } = useLive();
  const today = localTime(nowMs).slice(0, 10);
  const timed = openTickets(tickets)
    .filter((t) => t.dueAtMs !== undefined && t.pausedAtMs === undefined && t.status !== "third_party")
    .toSorted((a, b) => a.dueAtMs! - b.dueAtMs!);
  const late = timed.filter((t) => t.dueAtMs! < nowMs);
  const later = timed.filter((t) => t.dueAtMs! >= nowMs && localTime(t.dueAtMs!).slice(0, 10) === today);
  const lateShown = late.slice(-Math.min(late.length, 3));
  const laterShown = later.slice(0, Math.max(SHOW - lateShown.length, 3));

  return (
    <GlassCard
      id="due"
      title="Due today"
      subtitle={late.length || later.length ? `${later.length} still to come${late.length ? ` · ${late.length} over` : ""}` : "Nothing due today"}
      index={index}
      icon={
        <GlassIcon hue={HUE.claret} size={36}>
          <IconCalendar size={18} />
        </GlassIcon>
      }
    >
      {!late.length && !later.length && <p className="text-[13.5px] text-ink-3">No SLA falls due today. A calm one.</p>}

      {lateShown.length > 0 && (
        <>
          <p className="print-label mb-1 px-1.5 text-breach">{late.length > lateShown.length ? `Over · latest ${lateShown.length} of ${late.length}` : "Over"}</p>
          <ul>
            {lateShown.map((t, i) => (
              <Item key={t.id} t={t} late index={i} />
            ))}
          </ul>
        </>
      )}

      {(late.length > 0 || later.length > 0) && (
        <div className="my-2 flex items-center gap-2 px-1.5" aria-label={`Now, ${hm(nowMs)}`}>
          <span className="code-tag rounded-md bg-forest-700 px-1.5 py-0.5 text-[10.5px] font-semibold text-paper">{hm(nowMs)}</span>
          <span className="relative h-[2px] flex-1 rounded-full bg-forest-700/70">
            <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-forest-700" />
          </span>
        </div>
      )}

      {laterShown.length > 0 ? (
        <ul>
          {laterShown.map((t, i) => (
            <Item key={t.id} t={t} index={i + lateShown.length} />
          ))}
        </ul>
      ) : (
        late.length > 0 && <p className="px-1.5 text-[12.5px] text-ink-3">Nothing else falls due today.</p>
      )}

      {later.length > laterShown.length && (
        <Link href="/tickets" className="mt-2 inline-flex items-center gap-1 px-1.5 text-[12.5px] font-semibold text-forest-700 hover:underline">
          {later.length - laterShown.length} more today <IconArrowRight size={14} />
        </Link>
      )}
    </GlassCard>
  );
}
