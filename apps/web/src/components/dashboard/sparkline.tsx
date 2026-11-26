"use client";

import { useState } from "react";
import { TipBox } from "./card";

/**
 * 2px line in the de-emphasis hue, current period marked in the accent
 * with a 2px surface ring. Hover or focus to read any point.
 */
export function Sparkline({
  values,
  labels,
  unit = "",
  ariaLabel,
}: {
  values: number[];
  labels: string[];
  unit?: string;
  ariaLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pad = 0.14;
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 100,
    y: (1 - pad - ((v - min) / span) * (1 - pad * 2)) * 100,
  }));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  const last = pts.length - 1;
  const shown = active ?? last;

  function pick(clientX: number, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left) / r.width) * (values.length - 1));
    setActive(Math.max(0, Math.min(values.length - 1, i)));
  }

  return (
    <div
      className="relative h-11 w-full touch-none outline-none"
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
        <path d={`${d} L100 100 L0 100 Z`} fill="var(--color-sand-500)" opacity={0.1} />
        <path d={d} fill="none" stroke="var(--color-sand-500)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="miter" strokeLinecap="square" />
        {active !== null && (
          <line x1={pts[active].x} x2={pts[active].x} y1={0} y2={100} stroke="var(--color-sand-400)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <span
        aria-hidden="true"
        className="absolute size-[9px] -translate-x-1/2 -translate-y-1/2 bg-forest-700 ring-2 ring-paper transition-[left,top] duration-150"
        style={{ left: `${pts[shown].x}%`, top: `${pts[shown].y}%` }}
      />
      {active !== null && (
        <TipBox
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
        </TipBox>
      )}
    </div>
  );
}
