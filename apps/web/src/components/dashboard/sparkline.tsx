"use client";

import { useId, useState } from "react";
import { GlassTip } from "./glass";

/**
 * A soft line in the tile's hue with a fading wash under it, today marked
 * with a dot. It draws in from the left. Hover or focus to read any point.
 */
export function Sparkline({
  values,
  labels,
  unit = "",
  ariaLabel,
  hue = "var(--color-forest-700)",
}: {
  values: number[];
  labels: string[];
  unit?: string;
  ariaLabel: string;
  hue?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const gid = useId();
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pad = 0.16;
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 100,
    y: (1 - pad - ((v - min) / span) * (1 - pad * 2)) * 100,
  }));
  // A smooth curve through the points (Catmull-Rom as cubic Béziers).
  const d = pts
    .map((p, i) => {
      if (i === 0) return `M${p.x} ${p.y}`;
      const p0 = pts[i - 2] ?? pts[i - 1]!;
      const p1 = pts[i - 1]!;
      const p3 = pts[i + 1] ?? p;
      return `C${p1.x + (p.x - p0.x) / 6} ${p1.y + (p.y - p0.y) / 6} ${p.x - (p3.x - p1.x) / 6} ${p.y - (p3.y - p1.y) / 6} ${p.x} ${p.y}`;
    })
    .join(" ");
  const last = pts.length - 1;
  const shown = active ?? last;

  function pick(clientX: number, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left) / r.width) * (values.length - 1));
    setActive(Math.max(0, Math.min(values.length - 1, i)));
  }

  return (
    <div
      className="relative h-12 w-full touch-none rounded-md outline-none"
      tabIndex={0}
      role="img"
      aria-label={ariaLabel}
      onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? last) - 1));
        if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? last) + 1));
      }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={hue} stopOpacity={0.28} />
            <stop offset="1" stopColor={hue} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={`${d} L100 100 L0 100 Z`} fill={`url(#${gid})`} className="[animation:fade-in_1s_ease_0.5s_both]" />
        <path d={d} pathLength={1} fill="none" stroke={hue} strokeWidth={2.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" className="draw [--dur:1.4s] [--d:0.3s]" />
        {active !== null && <line x1={pts[active].x} x2={pts[active].x} y1={0} y2={100} stroke={hue} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      <span
        aria-hidden="true"
        className="absolute size-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left,top] duration-150"
        style={{ left: `${pts[shown].x}%`, top: `${pts[shown].y}%`, background: hue, boxShadow: `0 0 0 2.5px var(--color-paper), 0 0 0 7px color-mix(in oklab, ${hue} 20%, transparent)` }}
      />
      {active !== null && (
        <GlassTip
          className="bottom-full mb-2 min-w-0 whitespace-nowrap"
          style={{
            left: `${pts[active].x}%`,
            transform: `translateX(${pts[active].x > 70 ? "-100%" : pts[active].x < 30 ? "0" : "-50%"})`,
          }}
        >
          <span className="font-semibold text-paper">
            {values[active].toLocaleString("en-GB")}
            {unit}
          </span>
          <span className="ml-2 text-on-dark-2">{labels[active]}</span>
        </GlassTip>
      )}
    </div>
  );
}
