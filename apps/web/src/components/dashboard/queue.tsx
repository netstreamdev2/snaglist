"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { deskMeta, isClosed, type Desk, type Ticket } from "@/lib/mock-data";
import { useLive } from "@/components/live/live-data";
import { IconArrowRight, IconRoute } from "@/components/icons";
import { Avatar, deskIcons, PriorityMark, SlaChip, StatusChip, Tag } from "@/components/ui/primitives";
import { GlassCard, GlassIcon, GlassSegmented, deskHue } from "./glass";
import { PrivateTag } from "@/components/tickets/private-picker";

type Filter = "you" | "all" | Desk;

/** One ticket as a glass row: desk icon, code · desk · client, title, then priority, status, SLA and the team. */
function Row({ ticket: t, index }: { ticket: Ticket; index: number }) {
  const Icon = deskIcons[t.desk];
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  return (
    <li className="rise" style={{ "--i": index } as CSSProperties}>
      <div className="glass-inset lift group relative flex flex-col gap-3 rounded-[18px] p-3.5 pr-4 @3xl/main:flex-row @3xl/main:items-center @3xl/main:gap-5">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <GlassIcon hue={deskHue[t.desk]} size={38}>
            <Icon size={19} />
          </GlassIcon>
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-2 text-xs">
              <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{t.code}</span>
              {t.private && <PrivateTag className="h-5 text-[10.5px]" />}
              <span className="shrink-0 font-medium" style={{ color: deskHue[t.desk] }}>
                {deskMeta[t.desk].label}
              </span>
              {t.client && <span className="truncate text-ink-3">· {t.client}</span>}
            </p>
            <h3 className="mt-0.5 truncate text-[14.5px] leading-snug font-semibold tracking-[-0.01em] text-ink">
              <Link href={`/tickets?ticket=${t.code}`} className="outline-none after:absolute after:inset-0 after:rounded-[18px] group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4 focus-visible:underline">
                {t.title}
              </Link>
            </h3>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 @3xl/main:shrink-0 @3xl/main:flex-nowrap">
          <span className="mr-1">
            <PriorityMark priority={t.priority} level={t.level} />
          </span>
          <StatusChip status={t.status} />
          {t.slaMinutesLeft !== undefined && t.slaTotal && <SlaChip left={t.slaMinutesLeft} total={t.slaTotal} />}
          {t.km !== undefined && (
            <Tag tone="ghost" icon={<IconRoute size={14} />}>
              {t.km.toFixed(1)} km
            </Tag>
          )}
          <span className="ml-auto flex items-center pl-2 @3xl/main:ml-2">
            {team.slice(0, 3).map((id, i) => (
              <span key={id} className="rounded-[30%] ring-2 ring-paper" style={{ marginLeft: i ? -8 : 0, zIndex: 3 - i }}>
                <Avatar id={id} size={26} />
              </span>
            ))}
            {team.length > 3 && <span className="code-tag ml-1.5 text-[10px] text-ink-3">+{team.length - 3}</span>}
          </span>
        </div>
      </div>
    </li>
  );
}

export function Queue({ index = 0 }: { index?: number }) {
  const [filter, setFilter] = useState<Filter>("you");
  const { tickets } = useLive();

  const open = tickets.filter((t) => !isClosed(t.status));
  const tabs = [
    { value: "you" as Filter, label: "Needs you", count: open.filter((t) => t.needsYou).length },
    { value: "all" as Filter, label: "All open", count: open.length },
    ...(["support", "field", "dev"] as Desk[]).map((d) => ({ value: d as Filter, label: deskMeta[d].label, count: open.filter((t) => t.desk === d).length, dot: deskHue[d] })),
  ];

  const bySla = (a: Ticket, b: Ticket) => (a.slaMinutesLeft ?? Infinity) - (b.slaMinutesLeft ?? Infinity) || a.priority - b.priority;
  const shown = (filter === "you" ? open.filter((t) => t.needsYou) : filter === "all" ? open : open.filter((t) => t.desk === filter)).toSorted(bySla);

  return (
    <GlassCard
      id="queue"
      title="Your tickets"
      subtitle="Sorted by SLA, then priority"
      index={index}
      className="scroll-mt-28"
      action={
        <Link href="/tickets" className="hidden items-center gap-1 text-[13px] font-semibold text-forest-700 hover:underline sm:inline-flex">
          All tickets <IconArrowRight size={15} />
        </Link>
      }
    >
      <GlassSegmented label="Show" value={filter} onChange={setFilter} options={tabs} className="mb-4" />

      {shown.length === 0 && <p className="py-3 text-[14px] text-ink-3">{filter === "you" ? "Nothing needs you right now." : "No open tickets here."}</p>}
      <ol key={filter} className="flex flex-col gap-2">
        {shown.slice(0, 12).map((t, i) => (
          <Row key={t.id} ticket={t} index={i} />
        ))}
      </ol>
      {shown.length > 12 && (
        <Link href="/tickets" className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-forest-700 hover:underline">
          {shown.length - 12} more in All tickets <IconArrowRight size={15} />
        </Link>
      )}
    </GlassCard>
  );
}
