"use client";

import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useLive } from "@/components/live/live-data";
import { deskMeta, type Desk } from "@/lib/mock-data";
import { kitFor } from "@/lib/kits";
import { DESKS, openTickets } from "@/lib/ticket-stats";
import { IconColumns, IconRoute, IconShield } from "@/components/icons";
import { Avatar, deskIcons } from "@/components/ui/primitives";
import { GlassCard, GlassIcon, GlassTip, HUE, deskHue } from "./glass";

/* ── Open tickets by desk: one rounded bar, then a glass tile per desk ── */

// Label ink inside each fill, chosen by the fill's luminance (checked for contrast)
const insideInk: Record<Desk, string> = { support: "text-paper", field: "text-ink", dev: "text-paper" };

export function DeskSplit({ index = 0 }: { index?: number }) {
  const [active, setActive] = useState<Desk | null>(null);
  const open = openTickets(useLive().tickets);
  const openByDesk = Object.fromEntries(DESKS.map((d) => [d, open.filter((t) => t.desk === d).length])) as Record<Desk, number>;
  const total = open.length;
  const share = (d: Desk) => Math.round((openByDesk[d] / Math.max(1, total)) * 100);

  return (
    <GlassCard
      id="desks"
      title="Open by desk"
      subtitle={total ? "Where the open tickets sit" : "Nothing open"}
      index={index}
      icon={
        <GlassIcon hue={HUE.plum} size={36}>
          <IconColumns size={18} />
        </GlassIcon>
      }
      action={<span className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">{total}</span>}
    >
      <div className="relative">
        <div className="flex h-8 gap-[3px] overflow-hidden rounded-xl bg-[rgb(16_36_31/0.06)]" role="list" aria-label="Open tickets by desk" onPointerLeave={() => setActive(null)}>
          {DESKS.filter((d) => openByDesk[d] > 0).map((d, i) => (
            <div
              key={d}
              role="listitem"
              tabIndex={0}
              aria-label={`${deskMeta[d].label}: ${openByDesk[d]} open, ${share(d)}%`}
              onPointerEnter={() => setActive(d)}
              onFocus={() => setActive(d)}
              onBlur={() => setActive(null)}
              className={cn(
                "grow-right print-label flex items-center rounded-[9px] pl-2.5 outline-none transition-[filter,opacity] focus-visible:ring-2 focus-visible:ring-forest-700 focus-visible:ring-offset-2",
                insideInk[d],
                active && active !== d && "opacity-45",
                active === d && "brightness-110",
              )}
              style={{ flexGrow: openByDesk[d], background: `linear-gradient(180deg, color-mix(in oklab, ${deskHue[d]} 82%, white), ${deskHue[d]})`, "--i": i } as CSSProperties}
            >
              <span aria-hidden="true">{share(d)}%</span>
            </div>
          ))}
        </div>
        {active && (
          <GlassTip className="top-full mt-2" style={{ left: `${(DESKS.slice(0, DESKS.indexOf(active)).reduce((s, d) => s + openByDesk[d], 0) / total) * 100}%` }}>
            <span className="font-semibold text-paper">{openByDesk[active]} open</span>
            <span className="ml-2 text-on-dark-2">
              {deskMeta[active].label} · {share(active)}%
            </span>
          </GlassTip>
        )}
      </div>

      <ul className="mt-4 grid grid-cols-3 gap-2">
        {DESKS.map((d) => {
          const Icon = deskIcons[d];
          return (
            <li key={d} className="glass-inset rounded-2xl p-3">
              <GlassIcon hue={deskHue[d]} size={30}>
                <Icon size={15} />
              </GlassIcon>
              <span className="mt-2.5 block text-[22px] leading-none font-semibold tracking-tight text-ink">{openByDesk[d]}</span>
              <span className="mt-1 block truncate text-[11.5px] font-medium" style={{ color: deskHue[d] }}>
                {deskMeta[d].label}
              </span>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}

/* ── Kilometres this month: one bar per person, in their own kit ── */

export type KmRow = { id: string; name: string; km: number; trips: number };

export function KmBars({ rows, index = 0 }: { rows: KmRow[]; index?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((t) => t.km));
  const total = Math.round(rows.reduce((s, t) => s + t.km, 0));

  return (
    <GlassCard
      id="km"
      title="Kilometres this month"
      subtitle={rows.length ? `${total.toLocaleString("en-GB")} km logged` : "No trips logged yet"}
      index={index}
      icon={
        <GlassIcon hue={HUE.olive} size={36}>
          <IconRoute size={18} />
        </GlassIcon>
      }
    >
      <ul className="space-y-1" onPointerLeave={() => setActive(null)}>
        {rows.map((t, i) => {
          const isActive = active === t.id;
          const kit = kitFor(t.id);
          return (
            <li
              key={t.id}
              tabIndex={0}
              onPointerEnter={() => setActive(t.id)}
              onFocus={() => setActive(t.id)}
              onBlur={() => setActive(null)}
              aria-label={`${t.name}: ${t.km} km, ${t.trips} trips`}
              className={cn("relative grid grid-cols-[92px_1fr] items-center gap-3 rounded-xl px-2 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-forest-700", isActive && "bg-paper/70")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Avatar id={t.id} size={24} />
                <span className="truncate text-[13px] font-medium text-ink">{t.name.split(" ")[0]}</span>
              </span>
              <span className="flex items-center gap-2.5">
                <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[rgb(16_36_31/0.06)]">
                  <span
                    className="grow-right absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${(t.km / max) * 100}%`, background: `linear-gradient(90deg, ${kit.away}, ${kit.bg})`, "--i": i } as CSSProperties}
                  />
                </span>
                <span className="code-tag w-[52px] shrink-0 text-right text-[11px] text-ink-2">{t.km} km</span>
              </span>
              {isActive && (
                <GlassTip className="right-2 bottom-full mb-1">
                  <span className="font-semibold text-paper">{(t.km / t.trips).toFixed(1)} km</span>
                  <span className="ml-1.5 text-on-dark-2">per trip</span>
                  <span className="mt-1 block text-on-dark-2">
                    {t.trips} {t.trips === 1 ? "trip" : "trips"}
                  </span>
                </GlassTip>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 flex items-start gap-2 border-t border-[rgb(16_36_31/0.07)] pt-4 text-xs leading-relaxed text-ink-3">
        <IconShield size={16} className="mt-px shrink-0 text-forest-700" />
        From logged trips. Snaglist never tracks where people drive.
      </p>
    </GlassCard>
  );
}
