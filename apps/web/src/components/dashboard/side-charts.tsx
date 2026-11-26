"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { deskMeta, kmByTech, openByDesk, people, type Desk } from "@/lib/mock-data";
import { IconShield } from "@/components/icons";
import { Avatar, deskIcons } from "@/components/ui/primitives";
import { Card, TipBox } from "./card";

/* ── Open tickets by desk: the tall segmented bar ──────────── */

const DESKS: Desk[] = ["support", "field", "dev"];
// Label ink inside each fill, chosen by the fill's luminance (checked for contrast)
const insideInk: Record<Desk, string> = { support: "text-paper", field: "text-ink", dev: "text-paper" };

export function DeskSplit({ index = 0 }: { index?: number }) {
  const [active, setActive] = useState<Desk | null>(null);
  const total = DESKS.reduce((s, d) => s + openByDesk[d], 0);
  const share = (d: Desk) => Math.round((openByDesk[d] / total) * 100);

  return (
    <Card
      id="desks"
      title="Open by desk"
      subtitle="Where today’s 48 open tickets sit"
      index={index}
      action={<span className="text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink">{total}</span>}
    >
      <div className="relative">
        <div className="flex h-7 gap-[2px]" role="list" aria-label="Open tickets by desk" onPointerLeave={() => setActive(null)}>
          {DESKS.map((d, i) => (
            <div
              key={d}
              role="listitem"
              tabIndex={0}
              aria-label={`${deskMeta[d].label}: ${openByDesk[d]} open, ${share(d)}%`}
              onPointerEnter={() => setActive(d)}
              onFocus={() => setActive(d)}
              onBlur={() => setActive(null)}
              className={cn(
                "grow-right print-label flex items-center pl-2 outline-none transition-[filter] focus-visible:ring-2 focus-visible:ring-forest-700 focus-visible:ring-offset-2",
                insideInk[d],
                active && active !== d && "opacity-45",
                active === d && "brightness-110",
              )}
              style={{ flexGrow: openByDesk[d], background: deskMeta[d].color, "--i": i } as React.CSSProperties}
            >
              <span aria-hidden="true">{share(d)}%</span>
            </div>
          ))}
        </div>
        {active && (
          <TipBox className="top-full mt-2" style={{ left: `${(DESKS.slice(0, DESKS.indexOf(active)).reduce((s, d) => s + openByDesk[d], 0) / total) * 100}%` }}>
            <span className="font-semibold text-paper">{openByDesk[active]} open</span>
            <span className="ml-2 text-on-dark-2">
              {deskMeta[active].label} · {share(active)}%
            </span>
          </TipBox>
        )}
      </div>

      <ul className="mt-5 grid grid-cols-3 gap-2">
        {DESKS.map((d) => {
          const Icon = deskIcons[d];
          return (
            <li key={d} className="border border-sand-300 bg-sand-50 p-3" style={{ boxShadow: `inset 0 2px 0 ${deskMeta[d].color}` }}>
              <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
                <span className="size-2" style={{ background: deskMeta[d].color }} aria-hidden="true" />
                {deskMeta[d].label}
              </span>
              <span className="mt-2 flex items-end justify-between">
                <span className="text-[22px] leading-none font-semibold tracking-tight text-ink">{openByDesk[d]}</span>
                <Icon size={18} className="text-ink-3" />
              </span>
              <span className="mt-1 block text-[11px] text-ink-3">{deskMeta[d].noun}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/* ── Kilometres by technician: single-series bars ──────────── */

export function KmBars({ index = 0 }: { index?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(...kmByTech.map((t) => t.km));
  const total = kmByTech.reduce((s, t) => s + t.km, 0);

  return (
    <Card
      id="km"
      title="Kilometres this month"
      subtitle={`${total.toLocaleString("en-GB")} km of road distance across ${kmByTech.length} technicians`}
      index={index}
    >
      <ul className="space-y-1" onPointerLeave={() => setActive(null)}>
        {kmByTech.map((t, i) => {
          const p = people[t.id];
          const isActive = active === t.id;
          return (
            <li
              key={t.id}
              tabIndex={0}
              onPointerEnter={() => setActive(t.id)}
              onFocus={() => setActive(t.id)}
              onBlur={() => setActive(null)}
              aria-label={`${p.name}: ${t.km} km, ${t.trips} trips, ${t.sites} sites`}
              className={cn(
                "relative grid grid-cols-[88px_1fr] items-center gap-3 px-2 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-forest-700",
                isActive && "bg-sand-100",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Avatar id={t.id} size={24} />
                <span className="truncate text-[13px] font-medium text-ink">{p.name.split(" ")[0]}</span>
              </span>
              <span className="flex items-center gap-2.5">
                <span
                  className="grow-right block h-2.5 bg-forest-700"
                  style={{ width: `calc((100% - 58px) * ${t.km / max})`, "--i": i } as React.CSSProperties}
                />
                <span className="code-tag shrink-0 text-[11px] text-ink-2">{t.km} km</span>
              </span>
              {isActive && (
                <TipBox className="right-2 bottom-full mb-1">
                  <span className="font-semibold text-paper">{(t.km / t.trips).toFixed(1)} km</span>
                  <span className="ml-1.5 text-on-dark-2">per trip</span>
                  <span className="mt-1 block text-on-dark-2">
                    {t.trips} trips · {t.sites} sites visited
                  </span>
                </TipBox>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 flex items-start gap-2 border-t border-sand-300/60 pt-4 text-xs leading-relaxed text-ink-3">
        <IconShield size={16} className="mt-px shrink-0 text-forest-700" />
        Distance is the calculated road route for each trip. Snaglist never tracks where technicians drive.
      </p>
    </Card>
  );
}
