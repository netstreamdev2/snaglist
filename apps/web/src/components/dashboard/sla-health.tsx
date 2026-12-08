"use client";

import type { CSSProperties } from "react";
import { useLive } from "@/components/live/live-data";
import { openTickets } from "@/lib/ticket-stats";
import { Odometer } from "@/components/ui/odometer";
import { HUE } from "./glass";

/* The ring: three quarters of a circle, opening at the bottom. */
const R = 78;
const C = 100;
const START = 135; // degrees, clockwise from 3 o'clock
const SWEEP = 270;
const at = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) };
};
const s = at(START);
const e = at(START + SWEEP);
const ARC = `M${s.x} ${s.y} A${R} ${R} 0 1 1 ${e.x} ${e.y}`;

/**
 * SLA health: of the open tickets whose clock is running, how many are on
 * track (not in the last quarter of their SLA, not breached). A big number in
 * a ring that sweeps in, with the counts underneath.
 */
export function SlaHealth({ index = 0 }: { index?: number }) {
  const { tickets } = useLive();
  const timed = openTickets(tickets).filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal);
  const paused = timed.filter((t) => t.pausedAtMs !== undefined || t.status === "third_party");
  const running = timed.filter((t) => !paused.includes(t));
  const breached = running.filter((t) => t.slaMinutesLeft! < 0).length;
  const risk = running.filter((t) => t.slaMinutesLeft! >= 0 && t.slaMinutesLeft! <= t.slaTotal! / 4).length;
  const ok = running.length - breached - risk;
  const score = running.length ? Math.round((ok / running.length) * 100) : null;
  const tone = score === null || score >= 80 ? ["#2f8f73", HUE.forest] : score >= 50 ? ["#d9a04a", HUE.ochre] : ["#d0643f", "#b3261e"];
  const knob = at(START + SWEEP * ((score ?? 0) / 100));

  const parts = [
    { label: "On track", value: ok, color: HUE.forest },
    { label: "At risk", value: risk, color: "#b45309" },
    { label: "Breached", value: breached, color: "#b3261e" },
    { label: "Paused", value: paused.length, color: "#5b6db5" },
  ];

  return (
    <section className="glass rise flex flex-col p-5 sm:p-6" style={{ "--i": index } as CSSProperties} aria-labelledby="health-title">
      <div className="flex items-baseline justify-between">
        <h2 id="health-title" className="font-display text-[19px] leading-tight font-[480] text-ink">
          SLA health
        </h2>
        <span className="code-tag text-[10.5px] text-ink-3">{running.length} running</span>
      </div>

      <div className="relative mx-auto mt-1 w-full max-w-[230px]">
        <svg viewBox="0 0 200 186" className="w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="health-arc" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={tone[0]} />
              <stop offset="1" stopColor={tone[1]} />
            </linearGradient>
          </defs>
          <path d={ARC} fill="none" stroke="rgb(16 36 31 / 0.08)" strokeWidth={14} strokeLinecap="round" />
          {score !== null && score > 0 && (
            <path
              d={ARC}
              pathLength={1}
              fill="none"
              stroke="url(#health-arc)"
              strokeWidth={14}
              strokeLinecap="round"
              strokeDasharray={`${score / 100} 2`}
              className="[animation:ring-sweep_1.6s_var(--ease-soft)_0.3s_both]"
            />
          )}
          {score !== null && (
            <circle cx={knob.x} cy={knob.y} r={9} fill="var(--color-paper)" stroke={tone[1]} strokeWidth={3} className="pop-in origin-center [transform-box:fill-box]" style={{ "--d": "1.4s" } as CSSProperties} />
          )}
        </svg>
        <div className="absolute inset-x-0 top-[30%] text-center">
          <p className="flex items-start justify-center font-display text-[64px] leading-none font-[400] tracking-[-0.04em] text-ink">
            {score === null ? "–" : <Odometer value={String(score)} />}
            {score !== null && <span className="mt-2 ml-0.5 text-[22px] text-ink-3">%</span>}
          </p>
          <p className="mt-1.5 text-[12.5px] font-medium text-ink-2">{score === null ? "No clocks running" : "on track"}</p>
        </div>
      </div>

      <ul className="mt-auto grid grid-cols-2 gap-1.5 pt-3">
        {parts.map((p) => (
          <li key={p.label} className="glass-inset flex items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] text-ink-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            <span className="flex-1 truncate">{p.label}</span>
            <span className="code-tag font-semibold text-ink">{p.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
